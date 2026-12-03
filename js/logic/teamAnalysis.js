/* =====================================================================
   TEAM ANALYSIS  (js/logic/teamAnalysis.js)
   ---------------------------------------------------------------------
   Looks at a team's picked heroes and describes:
     - damage balance (physical vs magic)
     - crowd control, frontline, engage, sustain, peel, push totals
     - power spike curve (early / mid / late)
     - main strategy (Teamfight / Pickoff / Splitpush)
     - a 0-100 "composition rating", strengths and weaknesses
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const rules = MLBB.rules;

  // Weighting of playstyles: a hero's FIRST playstyle counts fully, others half.
  function styleWeights(heroes) {
    const weights = { Teamfight: 0, Pickoff: 0, Splitpush: 0 };
    heroes.forEach(function (h) {
      h.playstyles.forEach(function (style, index) {
        weights[style] += index === 0 ? 1 : 0.5;
      });
    });
    return weights;
  }

  function mainStyleOf(weights) {
    let best = null;
    Object.keys(weights).forEach(function (style) {
      if (weights[style] > 0 && (best === null || weights[style] > weights[best])) best = style;
    });
    return best;
  }

  function spikeLabel(avg) {
    if (avg === null) return "—";
    if (avg < 1.6) return "Early";
    if (avg > 2.4) return "Late";
    return "Mid";
  }

  /* heroIds: array of hero ids (the team's picks)                        */
  function analyzeTeam(heroIds) {
    const heroes = heroIds.map(function (id) { return MLBB.heroById[id]; }).filter(Boolean);
    const count = heroes.length;

    // ---- totals and maximums of every rating ----
    const total = {}, max = {};
    MLBB.STAT_NAMES.forEach(function (s) { total[s] = 0; max[s] = 0; });
    heroes.forEach(function (h) {
      MLBB.STAT_NAMES.forEach(function (s) {
        total[s] += h.stats[s];
        max[s] = Math.max(max[s], h.stats[s]);
      });
    });

    // ---- damage split (Mixed counts half each) ----
    const damage = { physical: 0, magic: 0 };
    heroes.forEach(function (h) {
      if (h.damage === "Physical") damage.physical += 1;
      else if (h.damage === "Magic") damage.magic += 1;
      else { damage.physical += 0.5; damage.magic += 0.5; }
    });

    // ---- power spike ----
    const spikeCounts = { Early: 0, Mid: 0, Late: 0 };
    let spikeSum = 0;
    heroes.forEach(function (h) { spikeCounts[h.spike]++; spikeSum += rules.SPIKE_VALUE[h.spike]; });
    const spikeAvg = count ? spikeSum / count : null;

    // ---- strategy ----
    const styles = styleWeights(heroes);
    const mainStyle = mainStyleOf(styles);

    // ---- composition rating (0-100) ----
    const minorityDamage = Math.min(damage.physical, damage.magic);
    const rating = {
      damageMix: minorityDamage >= 1 ? 25 : minorityDamage >= 0.5 ? 12 : 0,
      frontline: max.tank >= 3 ? 20 : max.tank >= 2 ? 12 : 0,
      crowdControl: Math.round(Math.min(total.cc / 8, 1) * 20),
      engage: max.engage >= 3 ? 15 : max.engage >= 2 ? 9 : 0,
      sustain: Math.round(Math.min(total.sustain / 3, 1) * 10),
      protection: Math.round(Math.min(total.peel / 3, 1) * 10)
    };
    let ratingTotal = 0;
    Object.keys(rating).forEach(function (k) { ratingTotal += rating[k]; });

    // ---- strengths & weaknesses (written for the player) ----
    const strengths = [], weaknesses = [];
    if (count >= 3 && damage.magic === 0) weaknesses.push("No magic damage — enemy can stack physical defence items.");
    if (count >= 3 && damage.physical === 0) weaknesses.push("No physical damage — enemy can stack magic defence items.");
    if (count >= 3 && max.tank < 2) weaknesses.push("No frontline — nobody can absorb damage in fights.");
    if (count >= 4 && total.cc < 5) weaknesses.push("Low crowd control — hard to lock down enemies.");
    if (count >= 4 && max.engage < 3) weaknesses.push("No strong initiator — the team struggles to start fights.");
    if (count >= 4 && total.sustain === 0) weaknesses.push("No sustain — poke and long fights will wear the team down.");
    if (count >= 4 && total.peel < 2 && heroes.some(function (h) { return h.spike === "Late" && h.stats.tank === 0; })) {
      weaknesses.push("Weak protection for the late-game carry — divers can reach the backline.");
    }
    if (count >= 3 && spikeAvg !== null && spikeAvg < 1.6) weaknesses.push("Early-game draft — must snowball; weaker if the game goes long.");
    if (count >= 3 && spikeAvg !== null && spikeAvg > 2.4) weaknesses.push("Late-game draft — must survive the early game.");
    if (count === 5 && total.push < 5) weaknesses.push("Slow tower pushing — hard to end the game.");

    if (total.cc >= 9) strengths.push("Lots of crowd control.");
    if (max.tank >= 3) strengths.push("Solid frontline.");
    if (max.engage >= 3) strengths.push("Has a reliable initiator.");
    if (minorityDamage >= 1.5) strengths.push("Good physical / magic damage mix.");
    if (total.burst >= 10) strengths.push("High burst damage.");
    if (total.sustain >= 5) strengths.push("Strong sustain.");
    if (total.mobility >= 11) strengths.push("Very mobile team — great for rotations.");
    if (total.push >= 10) strengths.push("Strong tower pushing.");

    return {
      count: count,
      heroes: heroes,
      total: total,
      max: max,
      damage: damage,
      spikeCounts: spikeCounts,
      spikeAvg: spikeAvg,
      spikeLabel: spikeLabel(spikeAvg),
      styles: styles,
      mainStyle: mainStyle,
      rating: rating,
      ratingTotal: ratingTotal,
      strengths: strengths,
      weaknesses: weaknesses
    };
  }

  /* Compare two teams' strategies using the triangle.
     Returns a sentence, or "" if not enough information.              */
  function compareStrategies(blue, red) {
    if (!blue.mainStyle || !red.mainStyle) return "";
    const counters = rules.STRATEGY_COUNTERS;
    if (blue.mainStyle === red.mainStyle) {
      return "Both teams play " + blue.mainStyle + " — the better-executed draft wins.";
    }
    if (counters[blue.mainStyle] === red.mainStyle) {
      return "Blue's " + blue.mainStyle + " counters Red's " + red.mainStyle + ".";
    }
    return "Red's " + red.mainStyle + " counters Blue's " + blue.mainStyle + ".";
  }

  MLBB.teamAnalysis = {
    analyzeTeam: analyzeTeam,
    compareStrategies: compareStrategies,
    styleWeights: styleWeights,
    mainStyleOf: mainStyleOf
  };
})();
