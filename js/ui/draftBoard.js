/* =====================================================================
   DRAFT BOARD UI  (js/ui/draftBoard.js)
   Draws: mode options, the turn banner, both team panels, draft history.
   These functions only DRAW. Clicks are handled in app.js.
   ===================================================================== */

(function () {
  const E = MLBB.draftEngine;
  const ui = MLBB.ui;
  const TEAM_NAME = { blue: "BLUE TEAM", red: "RED TEAM" };

  /* ---------- Mode options (rank tier / custom settings) ---------- */
  function renderModeOptions(container, mode, options) {
    if (mode === "tournament") {
      container.innerHTML = '<span class="mode-note">MPL format · 10 bans · 2 ban phases</span>';
      return;
    }
    if (mode === "rank") {
      const tiers = MLBB.draftModes.RANK_TIERS;
      container.innerHTML =
        '<label>Tier <select id="tierSelect">' +
        Object.keys(tiers).map(function (k) {
          return '<option value="' + k + '"' + (options.tier === k ? " selected" : "") + ">" +
            tiers[k].label + " (" + tiers[k].bansPerTeam + " bans)</option>";
        }).join("") +
        "</select></label>";
      return;
    }
    // custom
    let bansOptions = "";
    for (let i = 0; i <= 5; i++) {
      bansOptions += '<option value="' + i + '"' + (Number(options.bansPerTeam) === i ? " selected" : "") + ">" + i + "</option>";
    }
    container.innerHTML =
      '<label>Bans/team <select id="bansSelect">' + bansOptions + "</select></label>" +
      '<label>First <select id="firstSelect">' +
      '<option value="blue"' + (options.firstTeam !== "red" ? " selected" : "") + ">Blue</option>" +
      '<option value="red"' + (options.firstTeam === "red" ? " selected" : "") + ">Red</option></select></label>" +
      '<label>Bans <select id="banStyleSelect">' +
      '<option value="allFirst"' + (options.banStyle !== "twoPhase" ? " selected" : "") + ">All first</option>" +
      '<option value="twoPhase"' + (options.banStyle === "twoPhase" ? " selected" : "") + ">Two phases</option></select></label>";
  }

  /* ---------- Start screen: choose mode (and tier / rules) first ---------- */
  const MODE_INFO = {
    tournament: { icon: "🏆", title: "Tournament", text: "MPL / M-Series format: 10 bans in 2 ban phases" },
    rank:       { icon: "⭐", title: "Rank",       text: "Ranked draft: bans depend on your tier, then picks 1-2-2-2-2-1" },
    custom:     { icon: "⚙", title: "Custom",     text: "Your own rules: number of bans, who picks first" }
  };

  /* setup = { step: 1 | 2, use: "solo" | "team", team: saved team or null }
     Step 1: Solo/public or Team training.  Step 2: game mode (+ tier / rules). */
  function renderSetup(container, mode, options, setup) {
    if (setup.step === 1) { renderUseStep(container, setup); return; }

    const playing = setup.use === "team" && setup.team
      ? "👥 Team training · " + ui.escapeHtml(setup.team.name)
      : "🎮 Solo / public";
    const cards = Object.keys(MODE_INFO).map(function (m) {
      const info = MODE_INFO[m];
      return '<button class="mode-card' + (m === mode ? " active" : "") + '" data-setup-mode="' + m + '">' +
        '<span class="mc-icon">' + info.icon + "</span><b>" + info.title + "</b><small>" + info.text + "</small></button>";
    }).join("");

    let step2 = "";
    if (mode === "rank") {
      const tiers = MLBB.draftModes.RANK_TIERS;
      step2 = '<h3 class="setup-step">2 · Choose your tier</h3><div class="tier-choices">' +
        Object.keys(tiers).map(function (k) {
          return '<button class="tier-choice' + (options.tier === k ? " active" : "") + '" data-tier="' + k + '"><b>' + tiers[k].label +
            "</b><small>" + tiers[k].bansPerTeam + " bans per team</small></button>";
        }).join("") +
        '</div><p class="muted small">Below Epic there is no draft pick.</p>';
    } else if (mode === "custom") {
      let bansOptions = "";
      for (let i = 0; i <= 5; i++) {
        bansOptions += '<option value="' + i + '"' + (Number(options.bansPerTeam) === i ? " selected" : "") + ">" + i + "</option>";
      }
      step2 = '<h3 class="setup-step">2 · Choose your rules</h3><div class="custom-rules">' +
        '<label>Bans per team<select id="bansSelect">' + bansOptions + "</select></label>" +
        '<label>First pick<select id="firstSelect">' +
          '<option value="blue"' + (options.firstTeam !== "red" ? " selected" : "") + ">Blue team</option>" +
          '<option value="red"' + (options.firstTeam === "red" ? " selected" : "") + ">Red team</option></select></label>" +
        '<label>Bans<select id="banStyleSelect">' +
          '<option value="allFirst"' + (options.banStyle !== "twoPhase" ? " selected" : "") + ">All bans first</option>" +
          '<option value="twoPhase"' + (options.banStyle === "twoPhase" ? " selected" : "") + ">Two ban phases</option></select></label>" +
        '</div><p class="muted small">Tip: to log an old match quickly, use 0 bans.</p>';
    } else {
      step2 = '<h3 class="setup-step">2 · Format</h3><p class="muted">Ban 3 each → pick 3 each → ban 2 each → pick 2 each. Blue starts.</p>';
    }

    container.innerHTML =
      '<div class="setup-box">' +
        '<div class="setup-top"><button class="btn btn-small" id="setupBackBtn">← Back</button>' +
          '<span class="setup-progress">Step 2 of 2</span></div>' +
        '<h2>CHOOSE A MODE</h2>' +
        '<p class="setup-playing">Playing as: <b>' + playing + "</b></p>" +
        '<h3 class="setup-step">1 · Game mode</h3><div class="mode-cards">' + cards + "</div>" +
        step2 +
        '<button class="btn btn-primary start-btn" id="startDraftBtn">START DRAFT ▶</button>' +
      "</div>";
  }

  // Step 1: play solo (public data) or as a team (private training data)
  function renderUseStep(container, setup) {
    const t = setup.team;
    let teamPart = "";
    if (setup.use === "team") {
      teamPart = t
        ? '<div class="use-team-box"><span class="small muted">Your team on this device</span>' +
            "<b>👥 " + ui.escapeHtml(t.name) + '</b><code>' + t.code + "</code>" +
            ui.teamDataChoice("teamDataUse", t.usePro !== false, "Should suggestions also use pro player data? <span class=\"muted\">(One answer for the whole team)</span>") +
            '<button class="btn btn-small btn-danger remove-team" id="setupRemoveTeam">✕ Wrong team / created by mistake</button></div>'
        : '<div class="use-team-box">' +
            ui.teamDataChoice("newTeamData", true, "New team: should suggestions also use pro player data? <span class=\"muted\">(Joining a team? You follow your team's answer.)</span>") +
            '<div class="team-actions">' +
              '<div class="team-box"><b>Create a team</b><input type="text" id="setupTeamName" maxlength="30" placeholder="Team name">' +
                '<button class="btn" id="setupCreateTeam">Create</button></div>' +
              '<div class="team-box"><b>Join a team</b><input type="text" id="setupTeamCode" maxlength="20" placeholder="TM-XXXX-XXXX-XX" autocomplete="off">' +
                '<button class="btn" id="setupJoinTeam">Join</button></div>' +
              '<div class="team-box"><b>Team file</b><span class="small muted">Got a file from your captain?</span>' +
                '<label class="btn">⬆ Import<input type="file" id="setupImportTeam" accept=".json,application/json" hidden></label></div>' +
            "</div></div>";
    }
    container.innerHTML =
      '<div class="setup-box">' +
        '<div class="setup-top"><span></span><span class="setup-progress">Step 1 of 2</span></div>' +
        "<h2>HOW ARE YOU PLAYING?</h2>" +
        '<div class="mode-cards use-cards">' +
          '<button class="mode-card' + (setup.use === "solo" ? " active" : "") + '" data-use="solo"><span class="mc-icon">🎮</span><b>Solo / Public</b>' +
            "<small>Rank or casual games. Suggestions use pro data + public matches.</small></button>" +
          '<button class="mode-card' + (setup.use === "team" ? " active" : "") + '" data-use="team"><span class="mc-icon">👥</span><b>Team training</b>' +
            "<small>Scrims with your squad. Uses your team's private training matches, with or without pro data (you choose).</small></button>" +
        "</div>" +
        teamPart +
        '<button class="btn btn-primary start-btn" id="setupNextBtn">NEXT ▶</button>' +
        (setup.resume
          ? '<button class="btn resume-btn" id="resumeDraftBtn">↩ Continue last draft <span class="small muted">(' +
              MODE_INFO[setup.resume.mode].title + ", step " + setup.resume.step + " of " + setup.resume.of + ")</span></button>"
          : "") +
      "</div>";
  }

  // Short label for the header while drafting, e.g. "Rank · Mythic & above"
  function modeLabel(mode, options) {
    if (mode === "rank") return "Rank · " + MLBB.draftModes.RANK_TIERS[options.tier].label;
    if (mode === "custom") return "Custom · " + options.bansPerTeam + " bans each";
    return "Tournament";
  }

  /* ---------- Turn banner ---------- */
  function renderBanner(container, draft) {
    const step = E.currentStep(draft);
    const pills = draft.sequence.map(function (s, i) {
      const state = i < draft.actions.length ? "done" : i === draft.actions.length ? "now" : "";
      return '<span class="pill pill-' + s.team + " pill-" + s.type + " " + state + '" title="' +
        s.team + " " + s.type + '"></span>';
    }).join("");

    let title;
    if (!step) {
      title = '<span class="turn-text">DRAFT COMPLETE</span><span class="turn-sub">Check the analysis, then log the result after your match.</span>';
      container.className = "turn-banner turn-done";
    } else {
      const n = E.stepNumber(draft, draft.actions.length);
      title = '<span class="turn-text">' + TEAM_NAME[step.team] + " · " + step.type.toUpperCase() + " " + n + "</span>" +
        '<span class="turn-sub">Step ' + (draft.actions.length + 1) + " of " + draft.sequence.length + "</span>";
      container.className = "turn-banner turn-" + step.team + " turn-" + step.type;
    }
    container.innerHTML = '<div class="turn-title">' + title + '</div><div class="pills">' + pills + "</div>";
  }

  /* ---------- One team panel ---------- */
  function renderTeamPanel(container, draft, team) {
    const data = E.getTeam(draft, team);
    const step = E.currentStep(draft);
    const banSlots = draft.sequence.filter(function (s) { return s.team === team && s.type === "ban"; }).length;
    const analysis = MLBB.teamAnalysis.analyzeTeam(data.picks.map(function (p) { return p.heroId; }));

    // Bans
    let bansHtml = "";
    // This team's bans in order, skipped ones included (shown as "–")
    const teamBans = draft.actions.filter(function (a) { return a.team === team && a.type === "ban"; });
    for (let i = 0; i < banSlots; i++) {
      const a = teamBans[i];
      const active = !a && step && step.team === team && step.type === "ban" && i === teamBans.length;
      bansHtml += a && a.skipped
        ? '<div class="ban-slot skipped" title="Ban skipped">–</div>'
        : '<div class="ban-slot' + (active ? " active" : "") + '">' +
          (a ? ui.avatar(MLBB.heroById[a.heroId], "sm") + '<span class="ban-x">✕</span>' : "") + "</div>";
    }
    if (!banSlots) bansHtml = '<span class="muted">No bans in this mode</span>';

    // Picks
    let picksHtml = "";
    for (let i = 0; i < 5; i++) {
      const pick = data.picks[i];
      const active = !pick && step && step.team === team && step.type === "pick" && i === data.picks.length;
      if (pick) {
        const h = MLBB.heroById[pick.heroId];
        const offRole = h.lanes.indexOf(pick.lane) === -1;
        picksHtml +=
          '<div class="pick-slot filled" data-hero="' + h.id + '">' +
            ui.avatar(h, "lg") +
            '<div class="pick-info">' +
              '<strong>' + h.name + "</strong>" +
              '<span class="muted">' + h.roles.join(" / ") + " · " + h.damage + "</span>" +
              '<select class="lane-select' + (offRole ? " off-role" : "") + '" data-team="' + team + '" data-hero="' + h.id + '" title="Change lane">' +
                MLBB.LANES.map(function (l) {
                  return '<option' + (l === pick.lane ? " selected" : "") + ">" + l + "</option>";
                }).join("") +
              "</select>" +
              (offRole ? '<span class="warn-text">off-role</span>' : "") +
            "</div>" +
          "</div>";
      } else {
        picksHtml += '<div class="pick-slot' + (active ? " active" : "") + '">' + ui.avatar(null, "lg") +
          '<div class="pick-info"><span class="muted">' + (active ? "Picking…" : "Pick " + (i + 1)) + "</span></div></div>";
      }
    }

    container.innerHTML =
      '<div class="team-head">' +
        "<h2>" + TEAM_NAME[team] + "</h2>" +
        '<div class="team-rating" title="Composition rating (0-100)">' +
          '<span class="muted">Comp</span> <b>' + (analysis.count ? analysis.ratingTotal : "–") + "</b>" +
        "</div>" +
      "</div>" +
      '<div class="section-label">Bans</div><div class="bans">' + bansHtml + "</div>" +
      '<div class="section-label">Picks</div><div class="picks">' + picksHtml + "</div>" +
      (analysis.mainStyle ? '<div class="team-tags"><span class="tag">' + analysis.mainStyle + '</span><span class="tag">' +
        analysis.spikeLabel + ' game</span><span class="tag">P ' + analysis.damage.physical + " / M " + analysis.damage.magic + "</span></div>" : "");
  }

  /* ---------- Draft history ---------- */
  function renderHistory(container, draft) {
    if (!draft.actions.length) {
      container.innerHTML = '<p class="muted">No actions yet. The draft history will appear here.</p>';
      return;
    }
    container.innerHTML = '<ol class="history">' + draft.actions.map(function (a, i) {
      if (a.skipped) {
        return '<li class="hist-' + a.team + '"><span class="hist-step">' + (i + 1) + "</span>" +
          '<span class="hist-team">' + a.team.toUpperCase() + "</span>" +
          '<span class="hist-type hist-ban">BAN</span><span class="muted">skipped (no ban)</span></li>';
      }
      const h = MLBB.heroById[a.heroId];
      return '<li class="hist-' + a.team + '">' +
        '<span class="hist-step">' + (i + 1) + "</span>" +
        '<span class="hist-team">' + a.team.toUpperCase() + "</span>" +
        '<span class="hist-type hist-' + a.type + '">' + a.type.toUpperCase() + "</span>" +
        ui.avatar(h, "sm") + "<b>" + h.name + "</b>" +
        (a.lane ? '<span class="muted">→ ' + a.lane + "</span>" : "") +
        "</li>";
    }).join("") + "</ol>";
  }

  MLBB.draftBoard = {
    renderSetup: renderSetup,
    modeLabel: modeLabel,
    renderModeOptions: renderModeOptions,
    renderBanner: renderBanner,
    renderTeamPanel: renderTeamPanel,
    renderHistory: renderHistory
  };
})();
