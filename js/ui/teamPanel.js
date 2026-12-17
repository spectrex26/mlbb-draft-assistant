/* =====================================================================
   TEAM TAB UI  (js/ui/teamPanel.js)
   Create / join / leave a team, share the team file, and Team Stats.
   ===================================================================== */

(function () {
  const ui = MLBB.ui;
  function pct(v) { return Math.round(v * 100) + "%"; }

  function heroName(id) { return MLBB.heroById[id] ? MLBB.heroById[id].name : "?"; }

  function pairRow(p) {
    return '<li class="combo-row">' + p.heroes.map(function (id) {
      return '<span class="combo-hero">' + ui.avatar(MLBB.heroById[id], "sm") + heroName(id) + "</span>";
    }).join('<span class="muted">+</span>') +
      '<b class="combo-rate">' + pct(p.wins / p.games) + '</b><span class="muted small">' + p.wins + "/" + p.games + "</span></li>";
  }

  // "Last synced 12:34" / "Offline" line
  function cloudLine() {
    const s = MLBB.cloud ? MLBB.cloud.status : null;
    if (!s || s.online === null) return '<span class="muted">Connecting…</span>';
    if (!s.online) return '<span class="c-nerf">Offline right now — using the copy on this device.</span>';
    return '<span class="c-buff">Synced ' + (s.lastSync ? s.lastSync.toTimeString().slice(0, 5) : "") + ".</span>";
  }

  function renderTeamTab(container) {
    const team = MLBB.team.current();

    // ---------- Playing solo, but a team is saved on this device ----------
    const savedTeam = MLBB.team.saved();
    if (!team && savedTeam) {
      container.innerHTML =
        '<div class="notice">You are playing <b>Solo / public</b> right now. Your team <b>👥 ' + ui.escapeHtml(savedTeam.name) +
          "</b> (<code>" + savedTeam.code + "</code>) is saved on this device but not used.</div>" +
        '<div class="data-actions">' +
          '<button class="btn btn-primary" id="activateTeamBtn">Use 👥 ' + ui.escapeHtml(savedTeam.name) + " now</button>" +
          '<button class="btn btn-danger" id="leaveTeamBtn">✕ Leave / delete this team</button>' +
        "</div>";
      return;
    }

    // ---------- Not in a team ----------
    if (!team) {
      container.innerHTML =
        '<div class="team-intro">' +
          "<h4>TEAM MODE</h4>" +
          '<p class="small">For a squad that trains together. Suggestions use <b>your team\'s own training matches</b>, either together with ' +
          "<b>pro player data</b> (each team match counts like " + MLBB.proAnalysis.SETTINGS.TEAM_GAME_WEIGHT + " pro games) or on their own. " +
          "Your team's data stays private to your team, and public matches are not mixed in.</p>" +
        "</div>" +
        ui.teamDataChoice("newTeamData", true, "New team: should suggestions also use pro player data? <span class=\"muted\">(Joining a team? You follow your team's answer.)</span>") +
        '<div class="team-actions">' +
          '<div class="team-box"><b>Create a team</b><span class="small muted">You get a team code to give your teammates.</span>' +
            '<input type="text" id="teamNameInput" maxlength="30" placeholder="Team name, e.g. Spectre Squad">' +
            '<button class="btn btn-primary" id="createTeamBtn">Create team</button></div>' +
          '<div class="team-box"><b>Join a team</b><span class="small muted">Ask your captain for the code.</span>' +
            '<input type="text" id="teamCodeInput" maxlength="20" placeholder="TM-XXXX-XXXX-XX" autocomplete="off">' +
            '<input type="text" id="joinNameInput" maxlength="30" placeholder="Team name (optional)">' +
            '<button class="btn" id="joinTeamBtn">Join team</button></div>' +
          '<div class="team-box"><b>Got a team file?</b><span class="small muted">Import it to join and get the team\'s matches.</span>' +
            '<label class="btn">⬆ Import team file<input type="file" id="teamImportInput" accept=".json,application/json" hidden></label></div>' +
        "</div>";
      return;
    }

    // ---------- In a team ----------
    const s = MLBB.team.stats();
    const heroRows = s.heroes.slice(0, 15).map(function (h) {
      return "<tr><td>" + ui.avatar(MLBB.heroById[h.heroId], "sm") + " " + heroName(h.heroId) + "</td><td>" + h.games + "</td><td>" + h.wins +
        "</td><td>" + pct(h.wins / h.games) + "</td></tr>";
    }).join("");

    container.innerHTML =
      '<div class="team-head-box">' +
        '<div><span class="small muted">Your team</span><h4>👥 ' + ui.escapeHtml(team.name) + "</h4></div>" +
        '<div class="team-code"><span class="small muted">Team code (share only with teammates — it works like a password)</span>' +
          '<div><code id="teamCodeText">' + team.code + '</code> <button class="btn btn-small" id="copyCodeBtn">Copy</button></div></div>' +
      "</div>" +
      '<div class="notice small">☁ Your team\'s matches are <b>shared online</b>: teammates who join with this code get the same data on their phones. ' +
        "Matches you save are uploaded straight away (or as soon as you're online). " + cloudLine() +
        "<br>The team file is an optional backup.</div>" +
      ui.teamDataChoice("teamDataUse", MLBB.team.usesPro(team), "Should suggestions also use pro player data? <span class=\"muted\">(One answer for the whole team)</span>") +
      (MLBB.team.usesPro(team) ? "" : '<p class="small muted">🔒 Pro player data is OFF: the META tier list, combos and recorded matchups come only from ' +
        "your team's matches. Until you have saved some matches, those parts stay neutral.</p>") +
      '<div class="data-actions">' +
        '<button class="btn" id="teamExportBtn">⬇ Export team file</button>' +
        '<label class="btn">⬆ Import team file<input type="file" id="teamImportInput" accept=".json,application/json" hidden></label>' +
        '<button class="btn btn-danger" id="leaveTeamBtn">✕ Leave / delete team</button>' +
      "</div>" +

      "<h4>TEAM STATS</h4>" +
      (s.counted
        ? '<div class="stat-cards">' +
            "<div><b>" + s.counted + "</b><span>training matches</span></div>" +
            "<div><b>" + s.wins + "–" + (s.counted - s.wins) + "</b><span>wins – losses</span></div>" +
            "<div><b>" + pct(s.winRate) + "</b><span>win rate</span></div>" +
          "</div>" +
          '<table class="data-table"><thead><tr><th>Your hero</th><th>Games</th><th>Wins</th><th>Win rate</th></tr></thead><tbody>' + heroRows + "</tbody></table>" +
          (s.bestPairs.length
            ? '<div class="combo-cols"><div><b class="small">Your best combos</b><ul class="combo-list">' + s.bestPairs.map(pairRow).join("") + "</ul></div>" +
              '<div><b class="small">Your worst combos</b><ul class="combo-list">' + s.worstPairs.map(pairRow).join("") + "</ul></div></div>"
            : '<p class="small muted">Combos appear after a pair of heroes has been played together at least 2 times.</p>')
        : '<p class="muted">No training matches yet. Draft your scrim here, then save the result after the match — it is stored as a ' +
          "<b>" + ui.escapeHtml(team.name) + "</b> match and starts shaping your team's suggestions.</p>") +
      '<p class="small muted">Only matches from the latest ' + MLBB.proAnalysis.SETTINGS.LATEST_PATCHES + " patches are counted.</p>";
  }

  MLBB.teamPanel = { renderTeamTab: renderTeamTab };
})();
