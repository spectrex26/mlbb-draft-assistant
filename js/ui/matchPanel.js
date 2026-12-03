/* =====================================================================
   MATCH LOG & LEARNING UI  (js/ui/matchPanel.js)
   Draws the "Log Match Result", "Learning Data" and "How Scoring
   Works" tabs.
   ===================================================================== */

(function () {
  const ui = MLBB.ui;
  const E = MLBB.draftEngine;

  function pct(v) { return Math.round(v * 100) + "%"; }

  function heroNames(picks) {
    return picks.map(function (p) { return MLBB.heroById[p.heroId] ? MLBB.heroById[p.heroId].name : "?"; }).join(", ");
  }

  /* ---------- Log Match Result tab ---------- */
  function renderLogTab(container, draft, matches, team) {
    let formHtml;
    if (!E.isComplete(draft)) {
      formHtml =
        '<div class="notice">Finish the draft first — the picks and bans are saved together with the result.<br>' +
        "<b>Logging an old match?</b> Choose <b>Custom</b> mode with <b>0 bans</b> (or the real number of bans), enter both teams' heroes, then come back here.</div>";
    } else if (draft.practice) {
      // Marked "just testing": nothing is saved, so the statistics stay clean
      formHtml =
        '<div class="notice">🧪 This draft is marked as <b>practice</b>, so it will <b>not</b> be saved or used for learning.<br>' +
        'Did you actually play it? <button class="btn btn-small" id="unmarkPracticeBtn">It was a real match — log the result</button></div>';
    } else {
      const picked = E.getTeam(draft, "blue").picks.concat(E.getTeam(draft, "red").picks);
      formHtml =
        '<form id="matchForm" class="match-form">' +
          (team
            ? '<div class="notice wide team-notice">👥 Saving as a <b>' + ui.escapeHtml(team.name) + '</b> training match — private to your team.</div>' +
              '<fieldset class="winner-field"><legend>Your team played as</legend>' +
                '<label class="win-blue"><input type="radio" name="ourSide" value="blue" required> Blue side</label>' +
                '<label class="win-red"><input type="radio" name="ourSide" value="red"> Red side</label>' +
              "</fieldset>"
            : "") +
          '<fieldset class="winner-field"><legend>Who won?</legend>' +
            '<label class="win-blue"><input type="radio" name="winner" value="blue" required> Blue team</label>' +
            '<label class="win-red"><input type="radio" name="winner" value="red"> Red team</label>' +
          "</fieldset>" +
          '<label>Duration (minutes)<input type="number" name="durationMin" min="1" max="60" step="0.5" placeholder="e.g. 14"></label>' +
          '<label>Blue kills<input type="number" name="blueKills" min="0" max="150" placeholder="0"></label>' +
          '<label>Red kills<input type="number" name="redKills" min="0" max="150" placeholder="0"></label>' +
          '<label>MVP<select name="mvpHeroId"><option value="">— optional —</option>' +
            picked.map(function (p) { const h = MLBB.heroById[p.heroId]; return '<option value="' + h.id + '">' + h.name + "</option>"; }).join("") +
          "</select></label>" +
          '<label>Patch / season<input type="text" name="patch" maxlength="20" placeholder="optional"></label>' +
          '<label class="wide">Notes<textarea name="notes" maxlength="300" rows="2" placeholder="optional — e.g. lost Lord at 12 min"></textarea></label>' +
          // Required tick box so test drafts are never saved by accident
          '<label class="wide real-check"><span><input type="checkbox" name="realMatch" required> ' +
            "I really played this match (it's not a test). Saved matches teach the suggestions.</span></label>" +
          '<button class="btn btn-primary" type="submit">Save match result</button>' +
        "</form>";
    }

    const list = matches.slice().reverse().slice(0, 30).map(function (m) {
      return '<li class="match-row">' +
        '<span class="win-badge win-' + m.winner + '">' + m.winner.toUpperCase() + " WON</span>" +
        '<span class="small"><b class="c-blue">' + heroNames(m.blue.picks) + '</b><br><b class="c-red">' + heroNames(m.red.picks) + "</b></span>" +
        '<span class="small muted">' + ui.escapeHtml(m.date || "") + "<br>" + (m.mode || "") +
        (m.durationMin ? " · " + m.durationMin + " min" : "") +
        (m.blueKills != null && m.redKills != null ? " · " + m.blueKills + "–" + m.redKills : "") + "</span>" +
        '<button class="btn btn-small" data-delete="' + ui.escapeHtml(m.id) + '" title="Delete this match">✕</button>' +
        "</li>";
    }).join("");

    container.innerHTML = formHtml +
      "<h4>Saved matches (" + matches.length + ")</h4>" +
      (list ? '<ul class="match-list">' + list + "</ul>" : '<p class="muted">No matches logged yet.</p>');
  }

  /* ---------- Learning Data tab ---------- */
  function renderDataTab(container, matches, learned) {
    const n = matches.length;
    let summary = '<p class="muted">No data yet. Log match results and the assistant will start learning which heroes, pairs and matchups win.</p>';
    if (n) {
      const blueWins = matches.filter(function (m) { return m.winner === "blue"; }).length;
      const durations = matches.filter(function (m) { return m.durationMin; }).map(function (m) { return Number(m.durationMin); });
      const avgDur = durations.length ? (durations.reduce(function (a, b) { return a + b; }, 0) / durations.length).toFixed(1) : "–";
      summary = '<div class="stat-cards">' +
        "<div><b>" + n + "</b><span>matches</span></div>" +
        "<div><b>" + pct(blueWins / n) + "</b><span>blue side wins</span></div>" +
        "<div><b>" + avgDur + "</b><span>avg minutes</span></div>" +
        "</div>";
    }

    const rows = n ? learned.heroTable().slice(0, 40).map(function (s) {
      const h = MLBB.heroById[s.heroId];
      return "<tr><td>" + ui.avatar(h, "sm") + " " + h.name + "</td><td>" + s.games + "</td><td>" + s.wins + "</td><td>" +
        pct(s.rawRate) + "</td><td>" + pct(s.rate) + "</td><td>" + (s.enough ? "✔" : '<span class="muted">needs ' + MLBB.rules.LEARNING.MIN_GAMES + "</span>") + "</td></tr>";
    }).join("") : "";

    container.innerHTML = summary +
      '<div class="data-actions">' +
        '<button class="btn" id="exportBtn">⬇ Export data (.json)</button>' +
        '<label class="btn">⬆ Import data<input type="file" id="importInput" accept=".json,application/json" hidden></label>' +
        '<button class="btn btn-danger" id="clearDataBtn">Delete all match data</button>' +
      "</div>" +
      '<p class="small muted">Every logged match is added to the recorded games behind META, combos and matchups (counts like 2 pro games). Data is stored only in this browser. To combine data with friends, export your file and they import it (duplicates are skipped). ' +
      "A shared online database for all users can be added later.</p>" +
      (rows ? '<table class="data-table"><thead><tr><th>Hero</th><th>Games</th><th>Wins</th><th>Win rate</th><th>Smoothed*</th><th>3+ games</th></tr></thead><tbody>' +
        rows + "</tbody></table>" +
        '<p class="small muted">*Smoothed win rate adds ' + MLBB.rules.LEARNING.PRIOR_GAMES + " imaginary games at 50%, so one lucky win doesn't make a hero look perfect.</p>" : "");
  }

  /* ---------- How Scoring Works tab ---------- */
  function renderHelpTab(container) {
    const W = MLBB.rules.WEIGHTS, T = MLBB.rules.THRESHOLDS, B = MLBB.rules.BONUS, PS = MLBB.proAnalysis.SETTINGS;
    const games = MLBB.proData ? MLBB.proData.games.length : 0;
    container.innerHTML =
      '<div class="help">' +
      "<p>Every available hero gets a score out of <b>100</b> for the team you are advising:</p>" +
      '<table class="data-table"><thead><tr><th>Part</th><th>Max</th><th>How it is calculated</th></tr></thead><tbody>' +
      "<tr><td>Counter</td><td>" + W.counter + "</td><td>Each enemy pick gets a matchup value from −1 to +1 (counter rules such as anti-dash vs mobile heroes, plus the strategy triangle). The lane opponent counts double. Score = " + W.counter / 2 + " + " + W.counter / 2 + " × average. <i>Before the enemy picks</i>, it measures blind-pick safety: the average matchup against every hero still available.</td></tr>" +
      "<tr><td>Synergy</td><td>" + W.synergy + "</td><td>Each ally pair starts at 0.4 and gains points for combos (initiator + burst, peel + late carry, CC chains…). Score = " + W.synergy + " × average pair value. <i>Before you have allies</i>, it uses the average combo value with every available hero.</td></tr>" +
      "<tr><td>Lane fit</td><td>" + W.lane + "</td><td>Full points if the hero's main lane is open, 70% if another of its lanes is open, 0 if all its lanes are taken.</td></tr>" +
      "<tr><td>Composition</td><td>" + W.composition + "</td><td>Damage mix, frontline, crowd control, engage and sustain (in that order of importance). Full points when the hero fixes a gap the team has.</td></tr>" +
      "<tr><td>Power spike</td><td>" + W.powerSpike + "</td><td>70% for matching the team's early/mid/late timing + 30% for spiking earlier than the enemy.</td></tr>" +
      "<tr><td>Strategy</td><td>" + W.strategy + "</td><td>Triangle: <b>Teamfight beats Splitpush, Pickoff beats Teamfight, Splitpush beats Pickoff</b>. Full points if the hero's main style counters the enemy's main style, 70% via a secondary style, 50% neutral, 10% if countered.</td></tr>" +
      "<tr><td>META</td><td>" + W.meta + "</td><td>The hero's META score (0–100) from <b>all recorded games combined</b>: " + games +
        " pro games (every MPL region, MTC Türkiye, M7, MSC) plus the matches you log. Mostly how often the hero is picked or banned, then win rate, trend and " +
        "the latest patch (buff/nerf). Recent games count more. See the <b>META Tier List</b> tab.</td></tr>" +
      "<tr><td>Recorded matchups</td><td>" + W.statsMatchup + "</td><td>How often this hero won against the heroes the enemy already picked, in recorded games " +
        "(e.g. answers to Hirara). 40% → 0, 60% → full points. Neutral until the enemy picks.</td></tr>" +
      "</tbody></table>" +
      "<p><b>Bonuses</b> on top (the total is still capped at 0–100):</p>" +
      '<table class="data-table"><thead><tr><th>Bonus</th><th>Points</th><th>When</th></tr></thead><tbody>' +
      "<tr><td>Combo</td><td>−" + B.combo / 2 + " to +" + B.combo + "</td><td>The hero is part of a recorded winning pair/trio with heroes <b>your team</b> already picked " +
        "(e.g. you have Estes → Fredrinn and Kimmy). 70%+ win rate = full bonus, 50% = 0.</td></tr>" +
      "<tr><td>Steal pick</td><td>0 to +" + B.steal + "</td><td>The hero completes a winning combo for the <b>enemy</b> — pick it so they can't.</td></tr>" +
      "<tr><td>Ban priority</td><td>0 to +" + B.banPriority + "</td><td>Ban suggestions only: how often the hero is banned in recorded games.</td></tr>" +
      "<tr><td>My tier list</td><td>" + B.myTier.D + " to +" + B.myTier.S + "</td><td>Your own tiers in the META Tier List tab: S +" + B.myTier.S + ", A +" + B.myTier.A +
        ", B +" + B.myTier.B + ", C 0, D " + B.myTier.D + ".</td></tr>" +
      "<tr><td>Comfort hero</td><td>+" + B.comfort[1] + " to +" + B.comfort[3] + "</td><td>Heroes you play well (★ +" + B.comfort[1] + ", ★★ +" + B.comfort[2] +
        ", ★★★ +" + B.comfort[3] + ") — added to <b>your</b> team's picks only. In your ban suggestions they go down by the same amount. " +
        "Set them with the stars in Hero Details or in the META Tier List tab.</td></tr>" +
      "</tbody></table>" +
      '<p class="small muted">Combos need at least ' + PS.MIN_PAIR_GAMES + " games (pairs) or " + PS.MIN_TRIO_GAMES + " games (trios). Win rates are smoothed with " +
        PS.PRIOR_GAMES + " imaginary games at 50%. One logged match counts like " + PS.USER_GAME_WEIGHT + " pro games.</p>" +
      '<p><span class="score score-green">' + T.green + '+</span> Strong &nbsp; <span class="score score-yellow">' + T.yellow + "–" + (T.green - 1) +
      '</span> Situational &nbsp; <span class="score score-red">&lt;' + T.yellow + "</span> Weak</p>" +
      "<p><b>Ban suggestions</b> show the heroes that would score highest for the <i>other</i> team — including the other team's own combos — plus ban priority.</p>" +
      '<p class="muted small">All numbers live in <code>js/data/rules.js</code> — you can tune them there.</p>' +
      "</div>";
  }

  MLBB.matchPanel = {
    renderLogTab: renderLogTab,
    renderDataTab: renderDataTab,
    renderHelpTab: renderHelpTab
  };
})();
