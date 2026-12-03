/* =====================================================================
   APP  (js/app.js)
   ---------------------------------------------------------------------
   Connects everything:
     1. keeps the app "state" (current draft, selected hero, filters…)
     2. listens for clicks / typing
     3. calls render() to redraw the screen after every change
   ===================================================================== */

(function () {
  const E = MLBB.draftEngine;
  const REC = MLBB.recommender;
  const HIST = MLBB.matchHistory;
  const SAVE_KEY = "mlbbDraft.current.v1";

  /* ---------------- 1. STATE ---------------- */
  const state = {
    mode: "tournament",
    options: { tier: "mythic", bansPerTeam: 3, firstTeam: "blue", banStyle: "allFirst" },
    draft: null,
    selectedHeroId: null,
    filters: { search: "", lane: "", role: "", damage: "", style: "" },
    sortBy: "name",
    advise: "auto",       // "auto" | "blue" | "red"
    tab: "history",
    learned: null,
    tierFilter: "",       // My Tier List editor: role filter
    metaGroup: "role"     // META tier list grouped by "role" or "lane"
  };

  // Restore the last draft after a page refresh
  function loadSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (saved && saved.draft && Array.isArray(saved.draft.actions)) {
        state.mode = saved.mode;
        state.options = Object.assign(state.options, saved.options);
        state.advise = saved.advise || "auto";
        state.draft = saved.draft;
        // Rebuild the sequence in case draftModes.js was changed
        state.draft.sequence = MLBB.draftModes.buildSequence(state.mode, state.options);
        state.draft.actions = state.draft.actions.slice(0, state.draft.sequence.length)
          .filter(function (a) { return MLBB.heroById[a.heroId]; });
        return;
      }
    } catch (e) { /* ignore broken save */ }
    state.draft = E.createDraft(state.mode, state.options);
  }

  function save() {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      mode: state.mode, options: state.options, advise: state.advise, draft: state.draft
    }));
  }

  function refreshLearned() {
    state.learned = HIST.buildLearned(HIST.loadMatches());
    MLBB.proAnalysis.reset(); // logged matches feed the pattern engine too
  }

  /* ---------------- 2. HELPERS ---------------- */
  function $(id) { return document.getElementById(id); }

  let toastTimer = null;
  function toast(message, isError) {
    const t = $("toast");
    t.textContent = message;
    t.className = "toast show" + (isError ? " toast-error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "toast"; }, 2600);
  }

  // Which team are we advising, and is it a ban or pick?
  function adviceTarget() {
    const step = E.currentStep(state.draft);
    if (!step) return { team: state.advise === "red" ? "red" : "blue", kind: "done" };
    if (state.advise === "auto") return { team: step.team, kind: step.type };
    // Fixed team: if it's that team's turn use its action, otherwise show picks for it
    return { team: state.advise, kind: step.team === state.advise ? step.type : "pick" };
  }

  // Start a new draft with the current mode/options
  function newDraft() {
    state.draft = E.createDraft(state.mode, state.options);
    state.selectedHeroId = null;
    save();
    render();
  }

  // Ban or pick a hero for the team whose turn it is
  function lockIn(heroId) {
    const result = E.applyAction(state.draft, heroId);
    if (!result.ok) { toast(result.error, true); return; }
    const h = MLBB.heroById[heroId];
    toast(result.action.team.toUpperCase() + (result.action.type === "ban" ? " banned " : " picked ") + h.name +
      (result.action.lane ? " → " + result.action.lane : ""));
    state.selectedHeroId = null;
    if (E.isComplete(state.draft)) state.tab = "log";
    save();
    render();
  }

  function undo() {
    const removed = E.undo(state.draft);
    if (!removed) { toast("Nothing to undo.", true); return; }
    toast("Undid " + removed.type + " of " + MLBB.heroById[removed.heroId].name);
    save();
    render();
  }

  /* ---------------- 3. RENDER (redraw everything) ---------------- */
  function render() {
    const draft = state.draft;
    const step = E.currentStep(draft);

    // Mode tabs
    document.querySelectorAll("#modeTabs button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.mode === state.mode);
    });
    MLBB.draftBoard.renderModeOptions($("modeOptions"), state.mode, state.options);
    MLBB.draftBoard.renderBanner($("turnBanner"), draft);
    MLBB.draftBoard.renderTeamPanel($("bluePanel"), draft, "blue");
    MLBB.draftBoard.renderTeamPanel($("redPanel"), draft, "red");

    // Scores for the advised team (used by grid badges, recommendations, details)
    const target = adviceTarget();
    let results = [];
    if (target.kind === "ban") results = REC.recommendBans(draft, target.team);
    else if (target.kind === "pick") results = REC.recommendPicks(draft, target.team);
    const scoreMap = {};
    results.forEach(function (r) { scoreMap[r.heroId] = r; });

    MLBB.heroGrid.renderGrid($("heroGrid"), draft, state.filters, state.selectedHeroId, scoreMap, state.sortBy);

    MLBB.insights.renderRecommendations($("recommendCard"), {
      draft: draft, team: target.team, kind: target.kind, results: results,
      adviseSetting: state.advise,
      stepTeam: step ? step.team : null, stepType: step ? step.type : null
    });

    // Hero lists in the details card only show heroes that are still available
    // AND fit an open lane of the advised team (no banned/picked heroes, no filled roles)
    const listLanes = E.openLanes(draft, target.team);
    function usable(heroId) {
      if (!E.isHeroAvailable(draft, heroId)) return false;
      if (!listLanes.length) return true;
      return MLBB.heroById[heroId].lanes.some(function (l) { return listLanes.indexOf(l) !== -1; });
    }

    // Selected hero: score it even if it's not available (for information)
    const selected = state.selectedHeroId ? MLBB.heroById[state.selectedHeroId] : null;
    let selectedResult = selected ? scoreMap[selected.id] : null;
    if (selected && !selectedResult && target.kind !== "done") {
      const forTeam = target.kind === "ban" ? (target.team === "blue" ? "red" : "blue") : target.team;
      const ctx = REC.buildContext(draft, forTeam, target.kind === "ban");
      if (ctx.openLanes.length) selectedResult = REC.scoreHero(selected.id, ctx);
    }
    MLBB.insights.renderSelected($("selectedCard"), {
      hero: selected,
      result: selectedResult,
      kind: target.kind,
      team: target.team,
      available: selected ? E.isHeroAvailable(draft, selected.id) : false,
      draftDone: !step,
      stepTeam: step ? step.team : null,
      stepType: step ? step.type : null,
      proStats: selected && MLBB.proAnalysis.hasData() ? MLBB.proAnalysis.compute().heroes[selected.id] : null,
      proTier: selected && MLBB.proAnalysis.hasData() ? MLBB.proAnalysis.heroTier(selected.id) : null,
      usable: usable,
      listTeam: target.team
    });

    MLBB.insights.renderActionBar($("actionBar"), {
      hero: selected,
      result: selectedResult,
      available: selected ? E.isHeroAvailable(draft, selected.id) : false,
      draftDone: !step,
      stepTeam: step ? step.team : null,
      stepType: step ? step.type : null
    });

    MLBB.insights.renderAnalysis($("analysisCard"), draft, state.learned);
    renderTab();

    $("undoBtn").disabled = draft.actions.length === 0;
  }

  function renderTab() {
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.tab === state.tab);
    });
    const body = $("tabBody");
    if (state.tab === "history") MLBB.draftBoard.renderHistory(body, state.draft);
    else if (state.tab === "log") MLBB.matchPanel.renderLogTab(body, state.draft, HIST.loadMatches());
    else if (state.tab === "data") MLBB.matchPanel.renderDataTab(body, HIST.loadMatches(), state.learned);
    else if (state.tab === "meta") MLBB.metaPanel.renderMetaTab(body, state.metaGroup, state.tierFilter);
    else MLBB.matchPanel.renderHelpTab(body);
  }

  /* ---------------- 4. EVENTS ---------------- */
  function bindEvents() {
    // Mode tabs
    $("modeTabs").addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-mode]");
      if (!btn || btn.dataset.mode === state.mode) return;
      if (state.draft.actions.length && !confirm("Changing mode starts a new draft. Continue?")) return;
      state.mode = btn.dataset.mode;
      newDraft();
    });

    // Rank tier / custom options (these elements are re-created, so listen on the parent)
    $("modeOptions").addEventListener("change", function (e) {
      const id = e.target.id;
      if (id === "tierSelect") state.options.tier = e.target.value;
      if (id === "bansSelect") state.options.bansPerTeam = Number(e.target.value);
      if (id === "firstSelect") state.options.firstTeam = e.target.value;
      if (id === "banStyleSelect") state.options.banStyle = e.target.value;
      if (state.draft.actions.length && !confirm("Changing settings starts a new draft. Continue?")) { render(); return; }
      newDraft();
    });

    $("undoBtn").addEventListener("click", undo);
    $("resetBtn").addEventListener("click", function () {
      if (state.draft.actions.length && !confirm("Reset the whole draft?")) return;
      newDraft();
      toast("Draft reset.");
    });
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
        e.preventDefault();
        undo();
      }
    });

    // Filters
    $("searchInput").addEventListener("input", function (e) { state.filters.search = e.target.value.trim(); render(); });
    [["laneFilter", "lane"], ["roleFilter", "role"], ["damageFilter", "damage"], ["styleFilter", "style"]].forEach(function (pair) {
      $(pair[0]).addEventListener("change", function (e) { state.filters[pair[1]] = e.target.value; render(); });
    });
    $("sortSelect").addEventListener("change", function (e) { state.sortBy = e.target.value; render(); });

    // Hero grid: click = select, double-click = lock in
    $("heroGrid").addEventListener("click", function (e) {
      const tile = e.target.closest("[data-hero]");
      if (!tile) return;
      state.selectedHeroId = Number(tile.dataset.hero);
      render();
    });
    $("heroGrid").addEventListener("dblclick", function (e) {
      const tile = e.target.closest("[data-hero]");
      if (tile) lockIn(Number(tile.dataset.hero));
    });

    // Recommendations: click = select; advise selector
    // Suggestions: the small Ban/Pick button locks in at once; tapping the card selects it
    $("recommendCard").addEventListener("click", function (e) {
      const quick = e.target.closest("[data-lock]");
      if (quick) { lockIn(Number(quick.dataset.lock)); return; }
      const item = e.target.closest("[data-hero]");
      if (!item) return;
      state.selectedHeroId = Number(item.dataset.hero);
      render();
    });
    $("recommendCard").addEventListener("dblclick", function (e) {
      const item = e.target.closest(".sug-card[data-hero]");
      if (item && !e.target.closest("[data-lock]")) lockIn(Number(item.dataset.hero));
    });

    // Action bar at the bottom: lock in, or clear the selection
    $("actionBar").addEventListener("click", function (e) {
      if (e.target.id === "lockBtn") { lockIn(Number(e.target.dataset.hero)); return; }
      if (e.target.id === "clearSelBtn") { state.selectedHeroId = null; render(); }
    });
    $("recommendCard").addEventListener("change", function (e) {
      if (e.target.id === "adviseSelect") { state.advise = e.target.value; save(); render(); }
    });

    // Hero chips in the details card open that hero
    $("selectedCard").addEventListener("click", function (e) {
      const chip = e.target.closest(".pattern-chip[data-hero]");
      if (chip) { state.selectedHeroId = Number(chip.dataset.hero); render(); }
    });

    // Lane change in team panels
    ["bluePanel", "redPanel"].forEach(function (panelId) {
      $(panelId).addEventListener("change", function (e) {
        if (!e.target.classList.contains("lane-select")) return;
        E.setLane(state.draft, e.target.dataset.team, Number(e.target.dataset.hero), e.target.value);
        save();
        render();
      });
      $(panelId).addEventListener("click", function (e) {
        const slot = e.target.closest(".pick-slot[data-hero]");
        if (slot && e.target.tagName !== "SELECT") { state.selectedHeroId = Number(slot.dataset.hero); render(); }
      });
    });

    // Tabs
    $("tabs").addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-tab]");
      if (!btn) return;
      state.tab = btn.dataset.tab;
      renderTab();
    });

    // Tab body: match form, delete, export / import / clear
    $("tabBody").addEventListener("submit", function (e) {
      if (e.target.id !== "matchForm") return;
      e.preventDefault();
      saveMatchFromForm(e.target);
    });
    $("tabBody").addEventListener("click", function (e) {
      // META tier list: group switch and hero click
      const groupBtn = e.target.closest("[data-group]");
      if (groupBtn) { state.metaGroup = groupBtn.dataset.group; renderTab(); return; }
      // My Tier List buttons
      if (e.target.id === "copyTiersBtn") {
        if (MLBB.myTiers.count() && !confirm("Replace your tier list with the tiers calculated from recorded games?")) return;
        MLBB.myTiers.copyFromData(); render(); toast("Copied " + MLBB.myTiers.count() + " hero tiers. Edit any you disagree with.");
        return;
      }
      if (e.target.id === "clearTiersBtn") {
        if (!confirm("Clear your whole tier list?")) return;
        MLBB.myTiers.clear(); render(); toast("Your tier list is cleared.");
        return;
      }
      const metaHero = e.target.closest(".meta-hero[data-hero], .meta-hero-link[data-hero]");
      if (metaHero) {
        state.selectedHeroId = Number(metaHero.dataset.hero);
        render();
        $("selectedCard").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const del = e.target.closest("[data-delete]");
      if (del) {
        if (!confirm("Delete this match? This cannot be undone.")) return;
        HIST.deleteMatch(del.dataset.delete);
        refreshLearned(); render(); toast("Match deleted.");
      }
      if (e.target.id === "exportBtn") exportData();
      if (e.target.id === "clearDataBtn") {
        if (!confirm("Delete ALL logged matches? Export a backup first if you want to keep them. This cannot be undone.")) return;
        HIST.clearAll(); refreshLearned(); render(); toast("All match data deleted.");
      }
    });
    $("tabBody").addEventListener("change", function (e) {
      // My Tier List: one hero's tier, or the role filter
      if (e.target.classList.contains("my-tier-select")) {
        MLBB.myTiers.set(Number(e.target.dataset.hero), e.target.value);
        render();
        return;
      }
      if (e.target.id === "tierFilterSelect") { state.tierFilter = e.target.value; renderTab(); return; }
      if (e.target.id !== "importInput" || !e.target.files[0]) return;
      const reader = new FileReader();
      reader.onload = function () {
        const r = HIST.importJSON(reader.result);
        if (!r.ok) { toast(r.error, true); return; }
        refreshLearned(); render();
        toast("Imported " + r.added + " matches" + (r.skipped ? " (" + r.skipped + " skipped)" : "") + ".");
      };
      reader.readAsText(e.target.files[0]);
    });
  }

  function numberOrNull(v) { return v === "" || v == null ? null : Number(v); }

  function saveMatchFromForm(form) {
    const f = new FormData(form);
    const blue = E.getTeam(state.draft, "blue"), red = E.getTeam(state.draft, "red");
    const match = {
      date: new Date().toISOString().slice(0, 10),
      mode: state.mode,
      tier: state.mode === "rank" ? state.options.tier : null,
      blue: blue, red: red,
      winner: f.get("winner"),
      durationMin: numberOrNull(f.get("durationMin")),
      blueKills: numberOrNull(f.get("blueKills")),
      redKills: numberOrNull(f.get("redKills")),
      mvpHeroId: numberOrNull(f.get("mvpHeroId")),
      patch: String(f.get("patch") || "").trim(),
      notes: String(f.get("notes") || "").trim()
    };
    const r = HIST.addMatch(match);
    if (!r.ok) { toast(r.error, true); return; }
    refreshLearned();
    toast("Match saved! The assistant has learned from " + state.learned.totalMatches + " matches.");
    newDraft();
    state.tab = "data";
    render();
  }

  function exportData() {
    const blob = new Blob([HIST.exportJSON()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mlbb-matches-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ---------------- 5. START ---------------- */
  MLBB.heroGrid.initFilters();
  loadSaved();
  refreshLearned();
  bindEvents();
  render();

  // Exposed for testing in the browser console
  MLBB.app = { state: state, lockIn: lockIn, undo: undo, newDraft: newDraft, render: render };
})();
