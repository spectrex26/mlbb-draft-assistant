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
    sortBy: "score",      // hero pool is always sorted by suggestion score (best first)
    advise: "auto",       // "auto" | "blue" | "red"
    tab: "history",
    learned: null,
    tierFilter: "",       // My Tier List editor: role filter
    metaGroup: "role",    // META tier list grouped by "role" or "lane"
    started: false,       // false = start screens, true = drafting
    setupStep: 1,         // start screens: 1 = Solo or Team, 2 = game mode (+ tier / rules)
    use: "solo",          // "solo" (public data) or "team" (team training data)
    showDone: false       // "Draft complete" dialog is open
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
        // Older saves have no "started": treat a draft with moves as started
        state.started = saved.started !== undefined ? !!saved.started : saved.draft.actions.length > 0;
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
      mode: state.mode, options: state.options, advise: state.advise, draft: state.draft, started: state.started
    }));
  }

  // Matches for the current mode: Team Mode = this team's matches only; normal = personal/public only
  function visibleMatches() {
    const team = MLBB.team.current();
    if (team) return MLBB.team.teamMatches(team.code);   // includes teammates' matches from the cloud
    return HIST.loadMatches().filter(function (m) { return !m.team; });
  }

  function refreshLearned() {
    state.learned = HIST.buildLearned(visibleMatches());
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
    state.showDone = false;
    save();
    render();
  }

  // Open the "Log Match Result" form and bring it into view
  function openSaveForm() {
    state.showDone = false;
    state.tab = "log";
    render();
    document.querySelector(".tabs-card").scrollIntoView({ behavior: "smooth", block: "start" });
    const first = document.querySelector('#matchForm input[name="winner"]');
    if (first) first.focus({ preventScroll: true });
  }

  // Draft complete dialog: "save" / "later" / "practice" (just testing, never saved)
  function answerDoneDialog(choice) {
    state.showDone = false;
    if (choice === "save") { openSaveForm(); return; }
    if (choice === "practice") {
      state.draft.practice = true;
      toast("Practice draft — it won't be saved or used for learning.");
    } else {
      toast("OK! Tap “📝 Save result” at the bottom after your match.");
    }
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
    // Last ban/pick done: ask clearly whether to save the result (new users may miss the tab)
    if (E.isComplete(state.draft)) { state.tab = "log"; state.showDone = true; }
    save();
    render();
  }

  function undo() {
    const removed = E.undo(state.draft);
    if (!removed) { toast("Nothing to undo.", true); return; }
    state.showDone = false;
    toast("Undid " + removed.type + " of " + MLBB.heroById[removed.heroId].name);
    save();
    render();
  }

  /* ---------------- 3. RENDER (redraw everything) ---------------- */
  function render() {
    const draft = state.draft;
    const step = E.currentStep(draft);

    // Start screen first (choose mode + tier); the draft screen only after "Start"
    document.body.classList.toggle("is-setup", !state.started);
    if (!state.started) {
      MLBB.insights.renderDoneDialog($("doneDialog"), false);
      MLBB.draftBoard.renderSetup($("setupScreen"), state.mode, state.options,
        { step: state.setupStep, use: state.use, team: MLBB.team.saved() });
      return;
    }
    $("modeLabel").textContent = MLBB.draftBoard.modeLabel(state.mode, state.options);
    const team = MLBB.team.current();
    $("teamBadge").hidden = !team;
    $("teamBadge").textContent = team ? "👥 " + team.name : "";
    MLBB.draftBoard.renderBanner($("turnBanner"), draft);
    MLBB.draftBoard.renderTeamPanel($("bluePanel"), draft, "blue");
    MLBB.draftBoard.renderTeamPanel($("redPanel"), draft, "red");

    // Scores for the advised team (used by grid badges, recommendations, details)
    const target = adviceTarget();
    let results = [];
    if (target.kind === "ban") results = REC.recommendBans(draft, target.team, { advise: state.advise });
    else if (target.kind === "pick") results = REC.recommendPicks(draft, target.team, { advise: state.advise });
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
      const ctx = REC.buildContext(draft, forTeam, target.kind === "ban", { advise: state.advise });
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
      practice: !!draft.practice,
      stepTeam: step ? step.team : null,
      stepType: step ? step.type : null
    });
    MLBB.insights.renderDoneDialog($("doneDialog"), state.showDone && !step && !draft.practice);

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
    else if (state.tab === "log") MLBB.matchPanel.renderLogTab(body, state.draft, visibleMatches(), MLBB.team.current());
    else if (state.tab === "data") MLBB.matchPanel.renderDataTab(body, visibleMatches(), state.learned);
    else if (state.tab === "meta") MLBB.metaPanel.renderMetaTab(body, state.metaGroup, state.tierFilter);
    else if (state.tab === "team") MLBB.teamPanel.renderTeamTab(body);
    else MLBB.matchPanel.renderHelpTab(body);
  }

  /* ---------------- 4. EVENTS ---------------- */
  function bindEvents() {
    // Start screen: choose mode, tier / rules, then Start
    $("setupScreen").addEventListener("click", function (e) {
      // ---- Step 1: Solo or Team ----
      const useBtn = e.target.closest("[data-use]");
      if (useBtn) { state.use = useBtn.dataset.use; render(); return; }
      if (e.target.id === "setupRemoveTeam") { removeTeam(false); return; }
      if (e.target.id === "setupCreateTeam") { createTeam($("setupTeamName").value, false); return; }
      if (e.target.id === "setupJoinTeam") { joinTeam($("setupTeamCode").value, false); return; }
      if (e.target.id === "setupNextBtn") {
        if (state.use === "team") {
          if (!MLBB.team.saved()) { toast("Create or join a team first.", true); return; }
          MLBB.team.setActive(true);
        } else if (MLBB.team.saved()) {
          MLBB.team.setActive(false);   // keep the team saved, just not used for this draft
        }
        refreshLearned();
        state.setupStep = 2;
        render();
        window.scrollTo(0, 0);
        syncNow();   // download the data for the chosen way of playing
        return;
      }
      // ---- Step 2: game mode ----
      if (e.target.id === "setupBackBtn") { state.setupStep = 1; render(); window.scrollTo(0, 0); return; }
      const modeBtn = e.target.closest("[data-setup-mode]");
      if (modeBtn) { state.mode = modeBtn.dataset.setupMode; render(); return; }
      const tierBtn = e.target.closest("[data-tier]");
      if (tierBtn) { state.options.tier = tierBtn.dataset.tier; render(); return; }
      if (e.target.id === "startDraftBtn") {
        state.started = true;
        state.tab = "history";
        newDraft();
        window.scrollTo(0, 0);
      }
    });
    $("setupScreen").addEventListener("change", function (e) {
      const id = e.target.id;
      if (id === "setupImportTeam" && e.target.files[0]) {
        const reader = new FileReader();
        reader.onload = function () {
          const r = MLBB.team.importFile(reader.result);
          if (!r.ok) { toast(r.error, true); return; }
          refreshLearned(); render();
          toast("Team “" + r.team.name + "”: " + r.added + " matches imported.");
        };
        reader.readAsText(e.target.files[0]);
        return;
      }
      if (id === "bansSelect") state.options.bansPerTeam = Number(e.target.value);
      if (id === "firstSelect") state.options.firstTeam = e.target.value;
      if (id === "banStyleSelect") state.options.banStyle = e.target.value;
    });

    // While drafting: go back to the start screen
    $("changeModeBtn").addEventListener("click", function () {
      if (state.draft.actions.length && !E.isComplete(state.draft) &&
          !confirm("Leave this draft and choose another mode? The current draft will be lost.")) return;
      state.started = false;
      state.setupStep = 2;          // back to the mode screen; its Back button goes to Solo/Team
      save();
      render();
      window.scrollTo(0, 0);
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
    [["laneFilter", "lane"], ["roleFilter", "role"]].forEach(function (pair) {
      $(pair[0]).addEventListener("change", function (e) { state.filters[pair[1]] = e.target.value; render(); });
    });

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
      if (e.target.id === "clearSelBtn") { state.selectedHeroId = null; render(); return; }
      if (e.target.id === "openSaveBtn") { openSaveForm(); return; }
      if (e.target.id === "newDraftBtn") {
        if (!state.draft.practice && !confirm("Start a new draft? This draft's result has not been saved.")) return;
        newDraft();
        window.scrollTo(0, 0);
      }
    });

    // "Draft complete" dialog buttons (Esc = save later)
    $("doneDialog").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-done]");
      if (btn) answerDoneDialog(btn.dataset.done);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.showDone) answerDoneDialog("later");
    });
    $("recommendCard").addEventListener("change", function (e) {
      if (e.target.id === "adviseSelect") { state.advise = e.target.value; save(); render(); }
    });

    // Hero chips in the details card open that hero
    $("selectedCard").addEventListener("click", function (e) {
      // Comfort stars (0 = remove)
      const star = e.target.closest("[data-comfort]");
      if (star && state.selectedHeroId) {
        const n = Number(star.dataset.comfort);
        MLBB.myComfort.set(state.selectedHeroId, n === MLBB.myComfort.get(state.selectedHeroId) ? 0 : n);
        render();
        return;
      }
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
      // ---- Team Mode buttons ----
      if (e.target.id === "createTeamBtn") { createTeam($("teamNameInput").value, true); return; }
      if (e.target.id === "joinTeamBtn") { joinTeam($("teamCodeInput").value, true); return; }
      if (e.target.id === "activateTeamBtn") {
        MLBB.team.setActive(true);
        state.use = "team";
        teamChanged("Team Mode on: suggestions now use your team's training data.");
        return;
      }
      if (e.target.id === "copyCodeBtn") {
        const code = MLBB.team.current().code;
        (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject())
          .then(function () { toast("Team code copied."); }, function () { toast("Code: " + code); });
        return;
      }
      if (e.target.id === "teamExportBtn") {
        const t = MLBB.team.current();
        downloadFile("team-" + t.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-" + new Date().toISOString().slice(0, 10) + ".json",
          MLBB.team.exportFile());
        return;
      }
      if (e.target.id === "leaveTeamBtn") { removeTeam(true); return; }
      if (e.target.id === "unmarkPracticeBtn") { state.draft.practice = false; save(); renderTab(); render(); return; }
      if (e.target.id === "exportBtn") exportData();
      if (e.target.id === "clearDataBtn") {
        if (!confirm("Delete ALL logged matches? Export a backup first if you want to keep them. This cannot be undone.")) return;
        HIST.clearAll(); refreshLearned(); render(); toast("All match data deleted.");
      }
    });
    $("tabBody").addEventListener("change", function (e) {
      // My Tier List: one hero's tier, or the role filter
      if (e.target.classList.contains("my-comfort-select")) {
        MLBB.myComfort.set(Number(e.target.dataset.hero), Number(e.target.value));
        render();
        return;
      }
      if (e.target.classList.contains("my-tier-select")) {
        MLBB.myTiers.set(Number(e.target.dataset.hero), e.target.value);
        render();
        return;
      }
      if (e.target.id === "tierFilterSelect") { state.tierFilter = e.target.value; renderTab(); return; }
      if (e.target.id === "teamImportInput" && e.target.files[0]) {
        const reader = new FileReader();
        reader.onload = function () {
          const r = MLBB.team.importFile(reader.result);
          if (!r.ok) { toast(r.error, true); return; }
          teamChanged("Team “" + r.team.name + "”: " + r.added + " matches imported" + (r.skipped ? " (" + r.skipped + " already here)" : "") + ".");
        };
        reader.readAsText(e.target.files[0]);
        return;
      }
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
    // Team Mode: tag the match with the team code and which side the team played
    const team = MLBB.team.current();
    if (team) { match.team = team.code; match.ourSide = f.get("ourSide"); }
    const r = HIST.addMatch(match);
    if (!r.ok) { toast(r.error, true); return; }
    refreshLearned();
    newDraft();
    state.tab = team ? "team" : "data";
    render();
    toast("Match saved. Uploading…");
    // Upload straight away (if offline it waits and is uploaded next time the app opens)
    syncNow(function (res) {
      return res.offline
        ? "Saved on this device. It will be uploaded when you are online."
        : "Match saved and shared " + (team ? "with your team" : "with the community") + "!";
    });
  }

  /* ---------------- CLOUD (Supabase) ---------------- */
  // Upload waiting matches + download the current mode's matches, then redraw
  function syncNow(messageFor) {
    return MLBB.cloud.sync().then(function (res) {
      refreshLearned();
      render();
      if (messageFor) toast(messageFor(res), !!res.offline);
      return res;
    });
  }

  // Create a team: on this device first, then register it online
  function createTeam(name, fromTeamTab) {
    const t = MLBB.team.create(name);
    if (!fromTeamTab) state.use = "team";
    refreshLearned(); render();
    MLBB.cloud.createTeam(t.code, t.name).then(function () {
      MLBB.team.markRegistered();
      if (fromTeamTab) teamChanged("Team “" + t.name + "” created. Share code " + t.code + " with your teammates.");
      else toast("Team “" + t.name + "” created. Code: " + t.code);
    }, function () {
      toast("Team “" + t.name + "” created on this device. It will go online when you are connected.", true);
    });
  }

  /* Wrong team / created by mistake / leaving:
     - team with NO matches  -> deleted everywhere (this device + online)
     - team WITH matches      -> removed from this device only; teammates keep it  */
  function removeTeam(fromTeamTab) {
    const t = MLBB.team.saved();
    if (!t) return;
    const matches = MLBB.team.teamMatches(t.code).length;
    const waiting = MLBB.team.unsyncedCount(t.code);

    function done(message) {
      MLBB.team.forget(t.code);
      state.use = fromTeamTab ? "solo" : "team";   // from step 1: stay on Team so you can Join straight away
      refreshLearned();
      render();
      toast(message);
      if (fromTeamTab) syncNow();
    }

    if (matches > 0) {
      if (!confirm("“" + t.name + "” has " + matches + " training match(es) shared with your teammates.\n\n" +
          "Remove it from THIS device only? Your teammates keep all the data." +
          (waiting ? "\n\n⚠ " + waiting + " match(es) saved here are not uploaded yet and will be lost." : ""))) return;
      done("Removed “" + t.name + "” from this device. Teammates still have it.");
      return;
    }

    if (!confirm("Delete team “" + t.name + "” (" + t.code + ")?\n\nIt has no matches yet, so it will be deleted completely.")) return;
    if (!t.registered) { done("Team “" + t.name + "” deleted."); return; }
    MLBB.cloud.deleteTeam(t.code).then(function (res) {
      if (res === "has_matches") done("Removed from this device. A teammate already added matches, so the team stays online for them.");
      else done("Team “" + t.name + "” deleted.");
    }, function () {
      done("Removed from this device. (Couldn't reach the online database — the empty team stays there, which is harmless.)");
    });
  }

  // Join with a code: the code is checked online and the team's matches are downloaded
  function joinTeam(code, fromTeamTab) {
    if (!MLBB.team.isValidCode(code)) { toast("That doesn't look like a team code (example: TM-AB12-CD34-EF).", true); return; }
    code = MLBB.team.normaliseCode(code);
    toast("Checking the team code…");
    MLBB.cloud.teamInfo(code).then(function (name) {
      if (!name) { toast("No team found with this code. Check it with your captain.", true); return; }
      MLBB.team.join(code, name);
      MLBB.team.markRegistered();
      if (!fromTeamTab) state.use = "team";
      syncNow(function (res) {
        return "Joined “" + name + "”" + (res.offline ? "." : " — " + res.downloaded + " team matches downloaded.");
      }).then(function () { if (fromTeamTab) { state.tab = "team"; render(); } });
    }, function () {
      toast("Can't reach the online database right now. Check your internet and try again.", true);
    });
  }

  // Learning Data export: only the matches of the current mode, so team
  // (private) matches never end up in a public/personal export file
  function exportData() {
    downloadFile("mlbb-matches-" + new Date().toISOString().slice(0, 10) + ".json",
      JSON.stringify({ app: "mlbb-draft-assistant", version: 1, matches: visibleMatches() }, null, 2));
  }

  function downloadFile(name, text) {
    const blob = new Blob([text], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // After creating / joining / leaving a team: recalculate everything
  function teamChanged(message) {
    refreshLearned();
    state.tab = "team";
    render();
    toast(message);
    syncNow();   // download the data of the mode we just switched to
  }

  /* ---------------- 5. START ---------------- */
  MLBB.heroGrid.initFilters();
  loadSaved();
  // Not drafting yet: always start at step 1 (Solo or Team), pre-selected from last time
  state.setupStep = 1;
  state.use = MLBB.team.current() ? "team" : "solo";
  refreshLearned();
  bindEvents();
  render();
  setupInstallableApp();
  syncNow();   // quietly: upload anything waiting, download the latest public / team matches

  /* ---------------- 6. INSTALLABLE APP (PWA) ----------------
     sw.js lets the site be installed and open offline.
     Chrome / Edge / Android fire "beforeinstallprompt" when the site can be
     installed: we then show the "Install app" button.
     iPhone (Safari) has no such event: use Share → "Add to Home Screen".  */
  function setupInstallableApp() {
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("sw.js").catch(function () { /* app still works as a website */ });
    }
    let installEvent = null;
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();             // show our own button instead of the browser's mini bar
      installEvent = e;
      $("installBtn").hidden = false;
    });
    $("installBtn").addEventListener("click", function () {
      if (!installEvent) return;
      installEvent.prompt();
      installEvent.userChoice.then(function (choice) {
        if (choice.outcome === "accepted") toast("Installed! Open it from your home screen or app list.");
        installEvent = null;
        $("installBtn").hidden = true;
      });
    });
    window.addEventListener("appinstalled", function () { $("installBtn").hidden = true; });
  }

  // Exposed for testing in the browser console
  MLBB.app = { state: state, lockIn: lockIn, undo: undo, newDraft: newDraft, render: render };
})();
