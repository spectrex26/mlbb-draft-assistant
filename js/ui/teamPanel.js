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
          '<button class="btn btn-danger" id="leaveTeamBtn">Leave this team</button>' +
        "</div>";
      return;
    }

    // ---------- Not in a team ----------
    if (!team) {
      container.innerHTML =
        '<div class="team-intro">' +
          "<h4>TEAM MODE</h4>" +
          '<p class="small">For a squad that trains together. Suggestions use <b>pro player data + your team\'s own training matches</b> ' +
          "(each counts like " + MLBB.proAnalysis.SETTINGS.TEAM_GAME_WEIGHT + " pro games). Your team's data stays private to your team, " +
          "and public matches are not mixed in.</p>" +
        "</div>" +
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
      '<div class="notice small">For now your team data is saved <b>on this device</b>. To share it, press <b>Export team file</b> and send the file to your ' +
        "teammates (WhatsApp, Telegram…); they press <b>Import team file</b>. Online sync between phones comes in the next update.</div>" +
      '<div class="data-actions">' +
        '<button class="btn" id="teamExportBtn">⬇ Export team file</button>' +
        '<label class="btn">⬆ Import team file<input type="file" id="teamImportInput" accept=".json,application/json" hidden></label>' +
        '<button class="btn btn-danger" id="leaveTeamBtn">Leave team</button>' +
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
