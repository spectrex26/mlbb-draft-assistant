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
    for (let i = 0; i < banSlots; i++) {
      const heroId = data.bans[i];
      const active = !heroId && step && step.team === team && step.type === "ban" && i === data.bans.length;
      bansHtml += '<div class="ban-slot' + (active ? " active" : "") + '">' +
        (heroId ? ui.avatar(MLBB.heroById[heroId], "sm") + '<span class="ban-x">✕</span>' : "") + "</div>";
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
    renderModeOptions: renderModeOptions,
    renderBanner: renderBanner,
    renderTeamPanel: renderTeamPanel,
    renderHistory: renderHistory
  };
})();
