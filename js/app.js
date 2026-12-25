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
    tierFilter: "",       // My Heroes: comfort heroes role filter
    tierLane: "Jungle",   // My Heroes: which lane's tier list is shown
    tierShowAll: false,   // My Heroes: tier list also shows heroes from other lanes
    metaGroup: "role",    // META tier list grouped by "role" or "lane"
    started: false,       // false = start screens, true = drafting
    setupStep: 1,         // start screens: 1 = Solo or Team, 2 = game mode (+ tier / rules)
    use: "solo",          // "solo" (public data) or "team" (team training data)
    resume: null,         // unfinished draft from the last visit: { mode, step, of }
    showDone: false,      // pop-up after the draft: false | "ask" (real match?) | "save" (who won?)
    voice: null,          // last voice result shown under the search box (see voiceResult)
    pairFirst: null       // double pick: the first hero of the player's own pair (tap "＋ Pair")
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
        // Every visit opens on the first screen (Solo / Team). An unfinished
        // draft is kept and can be continued with "Continue last draft".
        state.started = false;
        state.setupStep = 1;
        // Rebuild the sequence in case draftModes.js was changed
        state.draft.sequence = MLBB.draftModes.buildSequence(state.mode, state.options);
        state.draft.actions = state.draft.actions.slice(0, state.draft.sequence.length)
          .filter(function (a) { return a.skipped || MLBB.heroById[a.heroId]; });
        state.resume = state.draft.actions.length > 0 && !E.isComplete(state.draft)
          ? { mode: state.mode, options: JSON.parse(JSON.stringify(state.options)), step: state.draft.actions.length + 1, of: state.draft.sequence.length } : null;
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

  // Matches for the current mode: Team Mode = this team's matches only; normal = personal/public only.
  // Rank mode: ONLY matches of the chosen rank tier (Epic draft -> Epic matches), never all ranks mixed.
  function visibleMatches() {
    const team = MLBB.team.current();
    const list = team ? MLBB.team.teamMatches(team.code)   // includes teammates' matches from the cloud
      : HIST.loadMatches().filter(function (m) { return !m.team; });
    return list.filter(function (m) { return MLBB.proAnalysis.inScope(m); });
  }

  // "rank:epic", "rank:legend", ... or "all" (tournament / custom)
  function scopeKey() { return state.mode === "rank" ? "rank:" + state.options.tier : "all"; }

  function refreshLearned() {
    state.learnedScope = scopeKey();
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
    state.pairFirst = null;
    state.voice = null;
    state.showDone = false;
    save();
    render();
  }

  // Open the "Who won?" pop-up
  function openSaveForm() {
    state.draft.practice = false;
    state.showDone = "save";
    save();
    render();
  }

  // Draft complete pop-up: "save" / "later" / "practice" (just testing, never saved)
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
    if (!result.ok) { toast(result.error, true); return false; }
    const h = MLBB.heroById[heroId];
    toast(result.action.team.toUpperCase() + (result.action.type === "ban" ? " banned " : " picked ") + h.name +
      (result.action.lane ? " → " + result.action.lane : ""));
    state.selectedHeroId = null;
    state.voice = null;
    if (state.pairFirst === heroId || !E.isHeroAvailable(state.draft, state.pairFirst)) state.pairFirst = null;
    // Last ban/pick done: ask clearly whether to save the result (new users may miss the tab)
    if (E.isComplete(state.draft)) state.showDone = "ask";
    save();
    render();
    return true;
  }
  // Double pick: both heroes of a pair, one after the other
  function lockPair(a, b) { if (lockIn(a)) lockIn(b); }

  // The team on turn doesn't ban this time (no hero is used)
  function skipBan() {
    const r = E.skipBan(state.draft);
    if (!r.ok) { toast(r.error, true); return; }
    toast(r.action.team.toUpperCase() + " skipped a ban");
    state.voice = null;
    state.selectedHeroId = null;
    if (E.isComplete(state.draft)) state.showDone = "ask";
    save();
    render();
  }

  function undo() {
    const removed = E.undo(state.draft);
    if (!removed) { toast("Nothing to undo.", true); return; }
    state.showDone = false;
    state.pairFirst = null;
    state.voice = null;
    toast(removed.skipped ? "Undid skipped ban" : "Undid " + removed.type + " of " + MLBB.heroById[removed.heroId].name);
    save();
    render();
  }

  /* ---------- Voice: "Lancelot" selects, "Ban Lancelot" / "Pick Lancelot" locks in ----------
     v = the answer of voiceSearch.understand(). Afterwards a small box under the search shows
     what was heard, with other possible heroes; tapping one corrects it and is remembered.   */
  function setSearch(text) {
    state.filters.search = text;
    $("searchInput").value = text;
  }

  function voiceResult(v) {
    state.voice = null;
    const step = E.currentStep(state.draft);
    const h = v.heroId ? MLBB.heroById[v.heroId] : null;
    // Only one thing can happen in a turn, and the mic mixes up "ban" and "pick" ("big", "Bane"):
    // either word + a hero does what this turn is for.
    const action = v.action && step ? step.type : null;
    const shown = { heard: v.heard, action: action, heroId: v.heroId, others: v.others, locked: null, note: "" };

    if (h && action && v.sure && E.canUse(state.draft, h.id)) {
      setSearch("");                                     // show the whole hero pool again for the next turn
      if (lockIn(h.id)) shown.locked = state.draft.actions[state.draft.actions.length - 1];
    } else if (h) {
      setSearch(h.name);
      state.selectedHeroId = h.id;
      if (!step) shown.note = "The draft is already complete.";
      else if (!E.canUse(state.draft, h.id)) shown.note = h.name + " is already used.";
      else if (action) shown.note = "Not sure, so nothing was " + (action === "ban" ? "banned" : "picked") + " yet.";
      toast("🎤 " + (shown.note || h.name), !!shown.note);
    } else {
      setSearch("");                                     // so the right hero can be tapped in the list
      toast("🎤 Heard “" + v.heard + "”. Which hero is it?", true);
    }
    state.voice = shown;
    render();
  }

  // The player tapped the right hero: remember the word, and fix a wrong ban / pick
  function correctVoice(heroId) {
    const v = state.voice;
    const actions = state.draft.actions;
    MLBB.voiceSearch.learn(v.heard, heroId);
    const redo = v.locked && actions[actions.length - 1] === v.locked;
    if (redo) { E.undo(state.draft); state.showDone = false; }
    const step = E.currentStep(state.draft);
    if (v.action && step && step.type === v.action && E.canUse(state.draft, heroId)) {
      setSearch("");
      lockIn(heroId);
      return;
    }
    if (redo) actions.push(v.locked);                    // the other hero can't be used: keep things as they were
    state.voice = null;
    state.selectedHeroId = heroId;
    setSearch(MLBB.heroById[heroId].name);
    render();
  }

  function renderVoice() {
    const box = $("voiceBox"), v = state.voice, esc = MLBB.ui.escapeHtml;
    box.hidden = !v;
    if (!v) { box.innerHTML = ""; return; }
    const h = v.heroId ? MLBB.heroById[v.heroId] : null;
    // Not locked yet but a command was given: the best guess can be confirmed with one tap too
    const step = E.currentStep(state.draft);
    const confirmTop = h && v.action && !v.locked && step && step.type === v.action && E.canUse(state.draft, h.id);
    const ids = (confirmTop ? [h.id] : []).concat(v.others);
    box.innerHTML = '<span>🎤 Heard “' + esc(v.heard) + '”' +
      (h ? " → <b>" + (v.locked ? (v.locked.type === "ban" ? "Banned " : "Picked ") : "") + esc(h.name) + "</b>. " : ". ") + esc(v.note) +
      " " + (h && !ids.length ? (v.locked ? "Wrong? Press Undo." : "") : h && !confirmTop ? "Wrong? Tap the right hero:" : "Tap the hero you said" + (h ? ":" : " here or in the list below, and I'll remember it:")) + "</span>" +
      ids.map(function (id) { return '<button type="button" class="btn btn-small" data-voice-hero="' + id + '">' + esc(MLBB.heroById[id].name) + "</button>"; }).join("") +
      '<button type="button" class="btn btn-small voice-close" data-voice-close aria-label="Close">✕</button>';
  }

  /* ---------------- 3. RENDER (redraw everything) ---------------- */
  function render() {
    if (state.learnedScope !== scopeKey()) refreshLearned();   // rank tier changed -> that tier's data only
    const draft = state.draft;
    const step = E.currentStep(draft);

    // Start screen first (choose mode + tier); the draft screen only after "Start"
    document.body.classList.toggle("is-setup", !state.started);
    if (!state.started) {
      MLBB.insights.renderDoneDialog($("doneDialog"), false);
      MLBB.draftBoard.renderSetup($("setupScreen"), state.mode, state.options,
        { step: state.setupStep, use: state.use, team: MLBB.team.saved(), resume: state.resume });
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

    renderVoice();
    MLBB.heroGrid.renderGrid($("heroGrid"), draft, state.filters, state.selectedHeroId, scoreMap, state.sortBy);

    // DOUBLE PICK (the team picks 2 heroes in a row, sharing one timer):
    // best pairs, best partners for the player's first hero, and the player's own pair
    let pairs = null;
    const double = target.kind === "pick" && REC.isDoublePick(draft, target.team);
    if (!double) state.pairFirst = null;
    if (double) {
      const opts = { advise: state.advise };
      pairs = { best: REC.recommendPairs(draft, target.team, opts, null, 3), first: null, partners: [], mine: null };
      if (state.pairFirst && E.isHeroAvailable(draft, state.pairFirst)) {
        pairs.first = MLBB.heroById[state.pairFirst];
        pairs.partners = REC.recommendPairs(draft, target.team, opts, state.pairFirst, 2);
        if (state.selectedHeroId && state.selectedHeroId !== state.pairFirst && E.isHeroAvailable(draft, state.selectedHeroId)) {
          pairs.mine = REC.scorePair(draft, target.team, opts, state.pairFirst, state.selectedHeroId);
          if (!pairs.mine) pairs.mineError = MLBB.heroById[state.selectedHeroId].name + " can't play a lane left after " + pairs.first.name;
        }
      }
    }

    MLBB.insights.renderRecommendations($("recommendCard"), {
      pairs: pairs,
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
      available: selected ? E.canUse(draft, selected.id) : false,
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
      available: selected ? E.canUse(draft, selected.id) : false,
      draftDone: !step,
      practice: !!draft.practice,
      stepTeam: step ? step.team : null,
      stepType: step ? step.type : null,
      pairable: double && step && step.team === target.team && selected && state.pairFirst !== selected.id && E.isHeroAvailable(draft, selected.id),
      pairFirst: double ? state.pairFirst : null
    });
    MLBB.insights.renderDoneDialog($("doneDialog"), !step && !draft.practice ? state.showDone : false, MLBB.team.current());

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
    else if (state.tab === "mine") MLBB.metaPanel.renderMyHeroesTab(body, { role: state.tierFilter, lane: state.tierLane, showAll: state.tierShowAll });
    else if (state.tab === "meta") MLBB.metaPanel.renderMetaTab(body, state.metaGroup);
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
      if (e.target.id === "setupCreateTeam") { createTeam($("setupTeamName").value, false, chosenUsePro()); return; }
      if (e.target.id === "setupJoinTeam") { joinTeam($("setupTeamCode").value, false); return; }
      if (e.target.id === "resumeDraftBtn") {
        state.mode = state.resume.mode;     // in case another mode / tier was tapped on step 2
        state.options = state.resume.options;
        state.started = true;
        state.resume = null;
        save();
        render();
        window.scrollTo(0, 0);
        return;
      }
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
        state.resume = null;
        state.tab = "history";
        newDraft();
        window.scrollTo(0, 0);
      }
    });
    $("setupScreen").addEventListener("change", function (e) {
      const id = e.target.id;
      if (e.target.name === "teamDataUse") { changeTeamData(e.target.value !== "team"); return; }
      if (e.target.name === "newTeamData") { highlightChoice(e.target); return; }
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
    // 🎤 Voice: "Lancelot" selects the hero, "Ban Lancelot" / "Pick Lancelot" does it at once
    MLBB.voiceSearch.attach($("searchInput"), voiceResult, function (reason) {
      if (reason === "__blocked") toast("Microphone is blocked. Allow it in the browser settings to use voice search.", true);
      else if (reason === "__nomic") toast("🎤 No microphone found. Check that it is connected.", true);
      else if (reason === "__network") toast("🎤 Voice search needs internet. Check your connection.", true);
      else toast("🎤 Didn't hear anything. Tap 🎤 and say “Ban Lancelot” or “Pick Lancelot”.", true);
    }, function (text) {
      toast("🎤 " + text + "…");
    });
    $("voiceBox").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-voice-hero]");
      if (btn) { correctVoice(Number(btn.dataset.voiceHero)); return; }
      if (e.target.closest("[data-voice-close]")) { state.voice = null; render(); }
    });
    [["laneFilter", "lane"], ["roleFilter", "role"]].forEach(function (pair) {
      $(pair[0]).addEventListener("change", function (e) { state.filters[pair[1]] = e.target.value; render(); });
    });

    // Hero grid: click = select, double-click = lock in
    $("heroGrid").addEventListener("click", function (e) {
      const tile = e.target.closest("[data-hero]");
      if (!tile) return;
      state.selectedHeroId = Number(tile.dataset.hero);
      // Voice didn't know the word: the hero tapped now is the one that was said (only selected, not locked)
      if (state.voice && !state.voice.heroId) {
        if (MLBB.voiceSearch.learn(state.voice.heard, state.selectedHeroId)) {
          toast("Got it: “" + state.voice.heard + "” = " + MLBB.heroById[state.selectedHeroId].name);
        }
        state.voice = null;
      }
      render();
    });
    $("heroGrid").addEventListener("dblclick", function (e) {
      const tile = e.target.closest("[data-hero]");
      if (tile) lockIn(Number(tile.dataset.hero));
    });

    // Recommendations: click = select; advise selector
    // Suggestions: the small Ban/Pick button locks in at once; tapping the card selects it
    $("recommendCard").addEventListener("click", function (e) {
      // Double pick: lock both heroes of a pair, or clear the player's first hero
      const both = e.target.closest("[data-lock-pair]");
      if (both) { const ids = both.dataset.lockPair.split(",").map(Number); lockPair(ids[0], ids[1]); return; }
      const unpair = e.target.closest("[data-unpair]");
      if (unpair) { state.pairFirst = null; render(); return; }
      const pairWith = e.target.closest("[data-pair-first]");
      if (pairWith) { state.pairFirst = Number(pairWith.dataset.pairFirst); state.selectedHeroId = null; render(); return; }
      const quick = e.target.closest("[data-lock]");
      if (quick) { lockIn(Number(quick.dataset.lock)); return; }
      const item = e.target.closest("[data-hero]");
      if (!item) return;
      state.selectedHeroId = Number(item.dataset.hero);
      render();
    });
    $("recommendCard").addEventListener("dblclick", function (e) {
      const item = e.target.closest(".sug-card[data-hero], .sug-row[data-hero]");
      if (item && !e.target.closest("[data-lock]")) lockIn(Number(item.dataset.hero));
    });

    // Action bar at the bottom: lock in, or clear the selection
    $("actionBar").addEventListener("click", function (e) {
      if (e.target.id === "lockBtn") { lockIn(Number(e.target.dataset.hero)); return; }
      if (e.target.id === "skipBanBtn") { skipBan(); return; }
      if (e.target.id === "clearSelBtn") { state.selectedHeroId = null; render(); return; }
      if (e.target.id === "pickBothBtn") { const ids = e.target.dataset.pair.split(",").map(Number); lockPair(ids[0], ids[1]); return; }
      if (e.target.id === "pairBtn") { state.pairFirst = state.selectedHeroId; state.selectedHeroId = null; render(); toast("Now tap the 2nd hero to check the pair"); return; }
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
      if (btn) { answerDoneDialog(btn.dataset.done); return; }
      const win = e.target.closest("[data-winner]");
      if (win) {
        const side = document.querySelector('#doneDialog input[name="ourSide"]:checked');
        saveMatch(win.dataset.winner, side ? side.value : null);
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.showDone) answerDoneDialog("later");   // close without saving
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

    // Tab body: META, My Heroes and Team buttons
    $("tabBody").addEventListener("click", function (e) {
      // META tier list: group switch and hero click
      const groupBtn = e.target.closest("[data-group]");
      if (groupBtn) { state.metaGroup = groupBtn.dataset.group; renderTab(); return; }
      // My Tier List: lane switch and buttons (they work on the chosen lane only)
      const laneBtn = e.target.closest("[data-tier-lane]");
      if (laneBtn) { state.tierLane = laneBtn.dataset.tierLane; renderTab(); return; }
      if (e.target.id === "copyTiersBtn") {
        const lane = state.tierLane;
        if (MLBB.myTiers.count(lane) && !confirm("Replace your " + lane + " tier list with the " + lane + " tiers from recorded games?")) return;
        MLBB.myTiers.copyFromData(lane); render();
        toast("Copied " + MLBB.myTiers.count(lane) + " " + lane + " tiers. Drag any you disagree with.");
        return;
      }
      if (e.target.id === "clearTiersBtn") {
        const lane = state.tierLane;
        if (!confirm("Clear your " + lane + " tier list?")) return;
        MLBB.myTiers.clear(lane); render(); toast("Your " + lane + " tier list is cleared.");
        return;
      }
      const metaHero = e.target.closest(".meta-hero[data-hero], .meta-hero-link[data-hero]");
      if (metaHero) {
        state.selectedHeroId = Number(metaHero.dataset.hero);
        render();
        $("selectedCard").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      // ---- Team Mode buttons ----
      if (e.target.id === "createTeamBtn") { createTeam($("teamNameInput").value, true, chosenUsePro()); return; }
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
    });
    // My Tier List: heroes are dragged between tiers (js/ui/tierDrag.js)
    MLBB.tierDrag.attach($("tabBody"), function (heroId, tier) {
      MLBB.myTiers.set(heroId, tier, state.tierLane);
      render();
    });
    $("tabBody").addEventListener("change", function (e) {
      // My Heroes: comfort stars, or the role filter
      if (e.target.classList.contains("my-comfort-select")) {
        MLBB.myComfort.set(Number(e.target.dataset.hero), Number(e.target.value));
        render();
        return;
      }
      if (e.target.id === "tierFilterSelect") { state.tierFilter = e.target.value; renderTab(); return; }
      if (e.target.id === "tierShowAll") { state.tierShowAll = e.target.checked; renderTab(); return; }
      if (e.target.name === "teamDataUse") { changeTeamData(e.target.value !== "team"); return; }
      if (e.target.name === "newTeamData") { highlightChoice(e.target); return; }
      if (e.target.id === "teamImportInput" && e.target.files[0]) {
        const reader = new FileReader();
        reader.onload = function () {
          const r = MLBB.team.importFile(reader.result);
          if (!r.ok) { toast(r.error, true); return; }
          teamChanged("Team “" + r.team.name + "”: " + r.added + " matches imported" + (r.skipped ? " (" + r.skipped + " already here)" : "") + ".");
        };
        reader.readAsText(e.target.files[0]);
      }
    });
  }

  // Save the finished draft with its winner (from the "Who won?" pop-up).
  // ourSide = the side the team played (Team Mode only).
  function saveMatch(winner, ourSide) {
    const team = MLBB.team.current();
    if (team && !ourSide) { toast("Choose which side your team played first.", true); return; }
    const match = {
      date: new Date().toISOString().slice(0, 10),
      mode: state.mode,
      tier: state.mode === "rank" ? state.options.tier : null,
      blue: E.getTeam(state.draft, "blue"), red: E.getTeam(state.draft, "red"),
      winner: winner,
      durationMin: null, blueKills: null, redKills: null, mvpHeroId: null, patch: "", notes: ""
    };
    // Team Mode: tag the match with the team code and which side the team played
    if (team) { match.team = team.code; match.ourSide = ourSide; }
    const r = HIST.addMatch(match);
    if (!r.ok) { toast(r.error, true); return; }
    refreshLearned();
    newDraft();
    state.tab = team ? "team" : "history";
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
  // "Should suggestions also use pro player data?" answer on the Create / Join screen
  function chosenUsePro() {
    const r = document.querySelector('input[name="newTeamData"]:checked');
    return !r || r.value !== "team";
  }

  // Changing the data choice of the team you are in (step 1 or the Team tab)
  function changeTeamData(usePro) {
    MLBB.team.setUsePro(usePro);
    refreshLearned();
    render();
    toast(usePro ? "Whole team: suggestions now use pro player data + your team's matches."
                 : "Whole team: suggestions now use ONLY your team's own matches (no pro player data).");
    MLBB.cloud.sync().then(function () { refreshLearned(); render(); });   // share the answer with teammates
  }

  // Radio picked before creating / joining: just move the highlight (no redraw, typed text stays)
  function highlightChoice(input) {
    document.querySelectorAll('input[name="' + input.name + '"]').forEach(function (r) {
      r.closest(".data-choice-opt").classList.toggle("active", r.checked);
    });
  }

  function createTeam(name, fromTeamTab, usePro) {
    const t = MLBB.team.create(name, usePro);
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
  // Joining: the new member follows the team's shared answer (downloaded by sync)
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
  MLBB.proAnalysis.setScope(function () { return { mode: state.mode, tier: state.options.tier }; });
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
    // iPhone / iPad: Apple doesn't let websites show an install pop-up, so the
    // button opens short steps instead (Share → Add to Home Screen).
    const ua = navigator.userAgent || "";
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const installed = window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    if (isIOS && !installed) $("installBtn").hidden = false;
    $("iosInstall").addEventListener("click", function (e) {
      if (e.target === $("iosInstall") || e.target.closest("[data-close]")) $("iosInstall").hidden = true;
    });

    $("installBtn").addEventListener("click", function () {
      if (isIOS && !installEvent) {
        const safari = !/CriOS|FxiOS|EdgiOS|GSA|Instagram|FBAN|FBAV|Line\//.test(ua);
        $("iosInstallBody").innerHTML = safari
          ? "<ol><li>Tap the <b>Share</b> button <span class=\"ios-share\">⬆︎</span> (bottom of the screen, or top on iPad).</li>" +
            "<li>Scroll down and tap <b>Add to Home Screen</b> ➕.</li>" +
            "<li>Tap <b>Add</b>. The app icon appears on your home screen.</li></ol>"
          : "<p>On iPhone, apps can only be added from <b>Safari</b>.</p><ol><li>Copy this page's link.</li>" +
            "<li>Open it in <b>Safari</b>.</li><li>Tap <b>Share</b> ⬆︎ → <b>Add to Home Screen</b> → <b>Add</b>.</li></ol>";
        $("iosInstall").hidden = false;
        return;
      }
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
