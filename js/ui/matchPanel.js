/* =====================================================================
   HELP TAB UI  (js/ui/matchPanel.js)
   Draws the "How Scoring Works" tab. (Results are saved with the
   "Who won?" pop-up after a draft - see insights.js / app.js.)
   ===================================================================== */

(function () {

  /* ---------- How Scoring Works tab ---------- */
  function renderHelpTab(container) {
    const W = MLBB.rules.WEIGHTS, T = MLBB.rules.THRESHOLDS, B = MLBB.rules.BONUS, PS = MLBB.proAnalysis.SETTINGS;
    const games = MLBB.proData ? MLBB.proData.games.length : 0;
    container.innerHTML =
      '<div class="help">' +
      "<p>Every available hero gets a score out of <b>100</b> for the team you are advising:</p>" +
      '<table class="data-table"><thead><tr><th>Part</th><th>Max</th><th>How it is calculated</th></tr></thead><tbody>' +
      "<tr><td>Counter</td><td>" + W.counter + "</td><td>Each enemy pick gets a matchup value from −1 to +1 (counter rules such as anti-dash vs mobile heroes, plus the strategy triangle). The lane opponent counts double. <b>Coverage</b> matters most: a hero that counters 3 of 3 enemy picks beats one that hard-counters only 1 (a matchup of +0.25, or a recorded 57%+ win rate, counts as covered; each enemy that counters the hero takes some back). <i>Before the enemy picks</i>, it measures blind-pick safety: the average matchup against every hero still available.</td></tr>" +
      "<tr><td>Synergy</td><td>" + W.synergy + "</td><td>Each ally pair starts at 0.4 and gains points for combos (initiator + burst, peel + late carry, CC chains…). Score = " + W.synergy + " × average pair value. <i>Before you have allies</i>, it uses the average combo value with every available hero.</td></tr>" +
      "<tr><td>Lane fit</td><td>" + W.lane + "</td><td>Full points if the hero's main lane is open, 70% if another of its lanes is open, 0 if all its lanes are taken.</td></tr>" +
      "<tr><td>Composition</td><td>" + W.composition + "</td><td>Damage mix, frontline, crowd control, engage and sustain (in that order of importance). Full points when the hero fixes a gap the team has.</td></tr>" +
      "<tr><td>Power spike</td><td>" + W.powerSpike + "</td><td>70% for matching the team's early/mid/late timing + 30% for spiking earlier than the enemy.</td></tr>" +
      "<tr><td>Strategy</td><td>" + W.strategy + "</td><td>Triangle: <b>Teamfight beats Splitpush, Pickoff beats Teamfight, Splitpush beats Pickoff</b>. Full points if the hero's main style counters the enemy's main style, 70% via a secondary style, 50% neutral, 10% if countered.</td></tr>" +
      "<tr><td>META</td><td>" + W.meta + "</td><td>The hero's META score (0–100) from <b>all recorded games combined</b>: " + games +
        " pro games (every MPL region, MTC Türkiye, " + ((MLBB.proData && MLBB.proData.regions && MLBB.proData.regions.INTL) || "the latest international event") + ") plus the match results saved after drafts. Mostly how often the hero is picked or banned, then win rate, trend and " +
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
      "<tr><td>My tier list</td><td>" + B.myTier.F + " to +" + B.myTier.S + "</td><td>Your own tiers <b>per lane</b> in the <b>My Heroes</b> tab (best tier among your open lanes): S +" + B.myTier.S + ", A +" + B.myTier.A +
        ", B +" + B.myTier.B + ", C 0, D " + B.myTier.D + ", E " + B.myTier.E + ", F " + B.myTier.F + ".</td></tr>" +
      "<tr><td>Likely enemy pick</td><td>0 to +" + B.predicted + "</td><td>Ban suggestions only: the enemy's most likely next pick (see below).</td></tr>" +
      "<tr><td>Pre-counter</td><td>0 to +" + B.preCounter + "</td><td>The hero counters one of the enemy's likely next picks.</td></tr>" +
      "<tr><td>Pick timing</td><td>−" + B.timing + "</td><td>An early pick of a hero players usually pick last (from saved matches) — it is easy to counter if shown early.</td></tr>" +
      "<tr><td>Comfort hero</td><td>+" + B.comfort[1] + " to +" + B.comfort[3] + "</td><td>Heroes you play well (★ +" + B.comfort[1] + ", ★★ +" + B.comfort[2] +
        ", ★★★ +" + B.comfort[3] + ") — added to <b>your</b> team's picks only. In your ban suggestions they go down by the same amount. " +
        "Set them with the stars in Hero Details or in the <b>My Heroes</b> tab.</td></tr>" +
      "</tbody></table>" +
      '<p class="small muted">Combos need at least ' + PS.MIN_PAIR_GAMES + " games (pairs) or " + PS.MIN_TRIO_GAMES + " games (trios). Win rates are smoothed with " +
        PS.PRIOR_GAMES + " imaginary games at 50%. One logged match counts like " + PS.USER_GAME_WEIGHT + " pro games.</p>" +
      '<p><span class="score score-green">' + T.green + '+</span> Strong &nbsp; <span class="score score-yellow">' + T.yellow + "–" + (T.green - 1) +
      '</span> Situational &nbsp; <span class="score score-red">&lt;' + T.yellow + "</span> Weak</p>" +
      "<p><b>Draft phase:</b> the weights above are for a middle pick. On your <b>first 2 picks</b> META counts more and counters less (safe, strong blind picks); on your <b>last picks</b> counters and recorded matchups count more. The parts are re-scaled so they still add up to 100.</p>" +
      "<p><b>Enemy likely next (👁):</b> read from the enemy's <b>bans</b> (teams often ban what counters their plan — in pro games, teams that ban Khufra pick Fanny about 4× more often), their winning combos with the heroes they already picked, the lanes they still need and META. Pick suggestions get a pre-counter bonus; ban suggestions target those heroes.</p>" +
      "<p><b>👥 Pick 2 together:</b> when your team picks 2 heroes in a row (one shared timer), the best <b>pairs</b> are shown with why they work and a <b>Pick both</b> button. Pair score = average of both heroes; the 2nd hero is scored as if the 1st is already picked (so their combo, lanes and damage mix count). Check your own pair: tap a hero → <b>＋ Pair</b> → tap the 2nd hero.</p>" +
      "<p><b>The suggestion boxes:</b> ⭐ <b>Best now</b> = highest total score. 🛡 <b>Counter enemy</b> = answers the most enemy picks. 🤝 <b>Fits your team</b> = synergy, combos, damage mix (not all magic / all physical), frontline, CC, power-spike timing and strategy; the coloured line shows what your team still needs.</p>" +
      "<p><b>Ban suggestions</b> show the heroes that would score highest for the <i>other</i> team — including the other team's own combos — plus ban priority.</p>" +
      '<p class="muted small">All numbers live in <code>js/data/rules.js</code> — you can tune them there.</p>' +
      "</div>";
  }

  MLBB.matchPanel = {
    renderHelpTab: renderHelpTab
  };
})();
