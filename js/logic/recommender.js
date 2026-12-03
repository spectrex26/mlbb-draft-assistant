/* =====================================================================
   RECOMMENDATION ENGINE  (js/logic/recommender.js)
   ---------------------------------------------------------------------
   Gives every available hero a score from 0 to 100 for one team.

   SCORE = Counter (22) + Synergy (17) + Lane fit (18) + Composition (13)
         + Power spike (8) + Strategy (8) + Pro meta (14)
         + Match data bonus (-5 to +5, only when enough matches are logged)
   (weights live in js/data/rules.js)

   Colour:  70+ GREEN (strong)   50-69 YELLOW (situational)   <50 RED (weak)

   Every part returns { points, max, reasons[] } so the app can explain
   exactly WHY a hero got its score.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const R = MLBB.rules;
  const W = R.WEIGHTS;
  const E = MLBB.draftEngine;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function fill(text, a, b, extra) {
    return text.replace("{a}", a.name).replace("{b}", b.name).replace("{style}", extra || "");
  }
  function pct(v) { return Math.round(v * 100) + "%"; }

  /* ---------------- matchup: hero A vs enemy hero B (-1 to +1) ---------- */
  function matchup(a, b, learned) {
    let value = 0;
    const reasons = [];

    R.COUNTER_RULES.forEach(function (rule) {
      if (rule.test(a, b)) { value += rule.value; reasons.push({ v: rule.value, text: fill(rule.text, a, b) }); }
      if (rule.test(b, a)) { value -= rule.value; reasons.push({ v: -rule.value, text: fill(rule.text, b, a) }); }
    });

    // Strategy triangle, head to head (main playstyles)
    const sa = a.playstyles[0], sb = b.playstyles[0];
    if (R.STRATEGY_COUNTERS[sa] === sb) {
      value += R.TRIANGLE_MATCHUP_VALUE;
      reasons.push({ v: R.TRIANGLE_MATCHUP_VALUE, text: a.name + "'s " + sa + " style beats " + b.name + "'s " + sb });
    } else if (R.STRATEGY_COUNTERS[sb] === sa) {
      value -= R.TRIANGLE_MATCHUP_VALUE;
      reasons.push({ v: -R.TRIANGLE_MATCHUP_VALUE, text: b.name + "'s " + sb + " style beats " + a.name + "'s " + sa });
    }

    // Learned from logged matches
    if (learned) {
      const s = learned.vs(a.id, b.id);
      if (s.enough) {
        const lv = (s.rate - 0.5) * 2 * s.confidence * R.LEARNING.MATCHUP_WEIGHT;
        value += lv;
        reasons.push({ v: lv, text: "Match data: " + a.name + " won " + s.wins + "/" + s.games + " games vs " + b.name });
      }
    }
    return { value: clamp(value, -1, 1), reasons: reasons };
  }

  /* ---------------- pair synergy: ally A with ally B (0 to 1) ----------- */
  function pairSynergy(a, b, learned) {
    let value = R.SYNERGY_BASE;
    const reasons = [];
    R.SYNERGY_RULES.forEach(function (rule) {
      [[a, b], [b, a]].forEach(function (pair) {
        if (rule.test(pair[0], pair[1])) {
          value += rule.value;
          reasons.push({ v: rule.value, text: fill(rule.text, pair[0], pair[1], pair[0].playstyles[0]) });
        }
      });
    });
    if (learned) {
      const s = learned.pair(a.id, b.id);
      if (s.enough) {
        const lv = (s.rate - 0.5) * 2 * s.confidence * R.LEARNING.PAIR_WEIGHT;
        value += lv;
        reasons.push({ v: lv, text: "Match data: " + a.name + " + " + b.name + " won " + s.wins + "/" + s.games + " together" });
      }
    }
    return { value: clamp(value, 0, 1), reasons: reasons };
  }

  // Keep the most important reasons (largest effect first)
  function topReasons(list, n) {
    return list.slice().sort(function (x, y) { return Math.abs(y.v) - Math.abs(x.v); })
      .slice(0, n).map(function (r) { return (r.v >= 0 ? "+ " : "– ") + r.text; });
  }

  /* ================= THE SIX SCORING PARTS ================= */

  /* Rule-only matchups never change, so we calculate each pair once and remember it. */
  const staticMatchupCache = {};
  function staticMatchup(a, b) {
    const key = a.id + ">" + b.id;
    if (!(key in staticMatchupCache)) staticMatchupCache[key] = matchup(a, b, null).value;
    return staticMatchupCache[key];
  }

  /* BLIND PICK (no enemy picks yet): how safe is this hero against every
     hero the enemy could still pick?  avg = average matchup vs the pool.  */
  function blindPickSafety(hero, ctx) {
    const max = W.counter;
    let sum = 0, countered = 0, counters = 0, n = 0;
    ctx.pool.forEach(function (other) {
      if (other.id === hero.id) return; // don't compare a hero with itself
      n++;
      const v = staticMatchup(hero, other);
      sum += v;
      if (v <= -0.3) countered++;
      if (v >= 0.3) counters++;
    });
    const avg = n ? sum / n : 0;
    const points = clamp(max / 2 + (max / 2) * avg * 2, 0, max); // ×2 because pool averages are small
    return {
      points: points, max: max,
      reasons: ["Blind pick: hard-countered by " + countered + " available heroes, counters " + counters]
    };
  }

  /* NO ALLIES YET: how many heroes does this hero combo with? */
  function synergyPotential(hero, ctx) {
    const max = W.synergy;
    let sum = 0, n = 0;
    ctx.pool.forEach(function (other) {
      if (other.id === hero.id) return;
      n++;
      sum += pairSynergy(hero, other, null).value;
    });
    const avg = n ? sum / n : R.SYNERGY_BASE;
    return { points: max * avg, max: max, reasons: ["No allies yet — average combo potential with available heroes: " + pct(avg)] };
  }

  // 1. COUNTER (25)
  function scoreCounter(hero, ctx) {
    const max = W.counter;
    if (!ctx.enemies.length) return blindPickSafety(hero, ctx);

    let sum = 0, weightSum = 0, all = [];
    ctx.enemies.forEach(function (enemy) {
      const m = matchup(hero, enemy.hero, ctx.learned);
      const sameLane = enemy.lane && enemy.lane === ctx.lane;
      const w = sameLane ? R.LANE_OPPONENT_MULTIPLIER : 1;
      sum += m.value * w;
      weightSum += w;
      m.reasons.forEach(function (r) {
        all.push({ v: r.v * w, text: r.text + (sameLane ? " (lane opponent)" : "") });
      });
    });
    const avg = sum / weightSum;
    const points = max / 2 + (max / 2) * avg;
    const reasons = topReasons(all, 4);
    if (!reasons.length) reasons.push("No strong counter relationship with the enemy picks");
    return { points: points, max: max, reasons: reasons };
  }

  // 2. SYNERGY (20)
  function scoreSynergy(hero, ctx) {
    const max = W.synergy;
    if (!ctx.allies.length) return synergyPotential(hero, ctx);
    let sum = 0, all = [];
    ctx.allies.forEach(function (ally) {
      const p = pairSynergy(hero, ally.hero, ctx.learned);
      sum += p.value;
      all = all.concat(p.reasons);
    });
    const points = max * (sum / ctx.allies.length);
    const reasons = topReasons(all, 4);
    if (!reasons.length) reasons.push("No special combo with current allies");
    return { points: points, max: max, reasons: reasons };
  }

  // 3. LANE FIT (20)
  function scoreLane(hero, ctx) {
    const P = R.LANE_POINTS;
    if (ctx.openLanes.indexOf(hero.lanes[0]) !== -1) {
      return { points: P.mainLane, max: 20, reasons: ["Fills the open " + hero.lanes[0] + " lane (main lane)"] };
    }
    const other = hero.lanes.find(function (l) { return ctx.openLanes.indexOf(l) !== -1; });
    if (other) {
      return { points: P.otherLane, max: 20, reasons: ["Can play the open " + other + " lane (not main lane " + hero.lanes[0] + ")"] };
    }
    return {
      points: P.noLane, max: 20,
      reasons: ["– All of " + hero.name + "'s lanes (" + hero.lanes.join(", ") + ") are taken. Open: " + ctx.openLanes.join(", ")]
    };
  }

  // 4. COMPOSITION BALANCE (15)
  function scoreComposition(hero, ctx) {
    const C = R.COMPOSITION;
    const team = ctx.allyAnalysis;
    const max = 15; // written on a /15 scale, resized to WEIGHTS.composition in scoreHero
    if (!team.count) return { points: max / 2, max: max, reasons: ["First pick — composition is still open"] };

    let points = 0;
    const reasons = [];
    const s = hero.stats;

    // Damage mix (5)
    const givesP = hero.damage !== "Magic", givesM = hero.damage !== "Physical";
    if (team.damage.magic === 0 && givesM) { points += C.damageMix; reasons.push("+ Adds magic damage the team is missing"); }
    else if (team.damage.physical === 0 && givesP) { points += C.damageMix; reasons.push("+ Adds physical damage the team is missing"); }
    else {
      const same = hero.damage === "Physical" ? team.damage.physical : hero.damage === "Magic" ? team.damage.magic : 0;
      if (same >= 3) { reasons.push("– Team already has " + same + " " + hero.damage.toLowerCase() + " damage heroes"); }
      else points += C.damageMix * 0.6;
    }

    // Frontline (4)
    if (team.max.tank < 2) {
      points += C.frontline * s.tank / 3;
      reasons.push(s.tank >= 2 ? "+ Gives the team a frontline" : "– Team still needs a frontline");
    } else points += C.frontline / 2;

    // Crowd control (3)
    if (team.total.cc < C.ccTarget) {
      points += C.crowdControl * s.cc / 3;
      if (s.cc >= 2) reasons.push("+ Adds crowd control (team is low on CC)");
    } else points += C.crowdControl / 2;

    // Engage (2)
    if (team.max.engage < 3) {
      points += C.engage * s.engage / 3;
      if (s.engage >= 3) reasons.push("+ Gives the team an initiator");
    } else points += C.engage / 2;

    // Sustain (1)
    if (team.total.sustain < C.sustainTarget) {
      points += C.sustain * s.sustain / 3;
      if (s.sustain >= 2) reasons.push("+ Adds sustain / healing");
    } else points += C.sustain / 2;

    if (!reasons.length) reasons.push("Keeps the composition balanced");
    return { points: points, max: max, reasons: reasons };
  }

  // 5. POWER SPIKE (10) = team timing (7) + timing vs enemy (3)
  function scorePowerSpike(hero, ctx) {
    const V = R.SPIKE_VALUE;
    const v = V[hero.spike];
    let points = 0;
    const reasons = [];

    if (ctx.allyAnalysis.count) {
      const diff = Math.abs(v - ctx.allyAnalysis.spikeAvg);
      if (diff <= 0.5) { points += 7; reasons.push("+ " + hero.spike + "-game hero matches the team's " + ctx.allyAnalysis.spikeLabel + "-game timing"); }
      else if (diff <= 1.2) { points += 4; reasons.push(hero.spike + "-game hero, team leans " + ctx.allyAnalysis.spikeLabel + "-game"); }
      else { points += 1; reasons.push("– " + hero.spike + "-game hero clashes with the team's " + ctx.allyAnalysis.spikeLabel + "-game plan"); }
    } else {
      points += 4;
      reasons.push(hero.spike + "-game hero (no allies to compare yet)");
    }

    if (ctx.enemyAnalysis.count) {
      const ev = ctx.enemyAnalysis.spikeAvg;
      if (v < ev - 0.4) { points += 3; reasons.push("+ Spikes earlier than the enemy (" + ctx.enemyAnalysis.spikeLabel + ") — can punish them early"); }
      else if (Math.abs(v - ev) <= 0.4) { points += 1.5; }
      else { points += 0.5; reasons.push("– Enemy spikes earlier — play safe early"); }
    } else points += 1.5;

    return { points: points, max: 10, reasons: reasons }; // resized in scoreHero
  }

  // 6. STRATEGY (10) — the triangle: TF > Splitpush > Pickoff > TF
  function scoreStrategy(hero, ctx) {
    const C = R.STRATEGY_COUNTERS;
    const max = 10; // resized to WEIGHTS.strategy in scoreHero
    const H = hero.playstyles[0];
    const enemyStyle = ctx.enemyAnalysis.mainStyle;
    const allyStyle = ctx.allyAnalysis.mainStyle;

    if (enemyStyle) {
      if (C[H] === enemyStyle) return { points: 10, max: max, reasons: ["+ " + H + " counters the enemy's " + enemyStyle + " strategy"] };
      const secondary = hero.playstyles.slice(1).find(function (st) { return C[st] === enemyStyle; });
      if (secondary) return { points: 7, max: max, reasons: ["+ Can play " + secondary + ", which counters the enemy's " + enemyStyle] };
      if (C[enemyStyle] === H) return { points: 1, max: max, reasons: ["– Enemy " + enemyStyle + " strategy counters " + H] };
      return { points: 5, max: max, reasons: [H + " vs enemy " + enemyStyle + " — neutral"] };
    }
    if (allyStyle && hero.playstyles.indexOf(allyStyle) !== -1) {
      return { points: 7, max: max, reasons: ["+ Fits the team's " + allyStyle + " plan (no enemy strategy yet)"] };
    }
    return { points: 5, max: max, reasons: ["No enemy strategy yet — neutral"] };
  }

  // 7. PRO META (14) = META score (8) + pro win rate with allies (3) + pro win rate vs enemies (3)
  function scoreProMeta(hero, ctx) {
    const P = R.PRO_META;
    const max = W.proMeta;
    const PA = MLBB.proAnalysis;
    if (!PA || !PA.hasData()) return { points: max / 2, max: max, reasons: ["No pro match data loaded — neutral"] };

    const stats = PA.compute(ctx.proRegion);
    const s = stats.heroes[hero.id];
    const reasons = [];
    const regionName = ctx.proRegion === "ALL" ? "all regions" : (MLBB.proData.regions[ctx.proRegion] || ctx.proRegion);

    // (a) META strength
    let points = P.meta * s.metaScore / 100;
    const tier = PA.heroTier(hero.id, ctx.proRegion);
    reasons.push((s.metaScore >= 50 ? "+ " : "") + "Tier " + tier + " " + hero.roles[0] + " in pro play (" + regionName + "): META " +
      s.metaScore + "/100 · pick " + pct(s.pickRate) + " · ban " + pct(s.banRate) + " · win " + pct(s.winRate) +
      (s.lowData ? " (few pro games)" : ""));
    if (s.patchChange) reasons.push((s.patchPoints >= 0 ? "+ " : "– ") + s.patchChange.type + " in latest patch " + s.patchChange.patch);

    // (b) pro synergy with picked allies, (c) pro results vs picked enemies
    function fromStats(list, label) {
      const found = list.filter(function (x) { return x.s; });
      if (!found.length) return { points: null };
      const avg = found.reduce(function (sum, x) { return sum + x.s.rate; }, 0) / found.length;
      const best = found.slice().sort(function (a, b) { return Math.abs(b.s.rate - 0.5) - Math.abs(a.s.rate - 0.5); })[0];
      return {
        value: clamp((avg - 0.4) / 0.2, 0, 1),
        text: label(best) + " won " + Math.round(best.s.wins) + "/" + Math.round(best.s.games) + " weighted pro games"
      };
    }

    const syn = fromStats(ctx.allies.map(function (a) { return { other: a.hero, s: PA.pair(hero.id, a.hero.id, ctx.proRegion) }; }),
      function (b) { return hero.name + " + " + b.other.name; });
    if (syn.points === null) points += P.proSynergy / 2;
    else { points += P.proSynergy * syn.value; reasons.push((syn.value >= 0.5 ? "+ " : "– ") + syn.text); }

    const ctr = fromStats(ctx.enemies.map(function (e) { return { other: e.hero, s: PA.vs(hero.id, e.hero.id, ctx.proRegion) }; }),
      function (b) { return hero.name + " vs " + b.other.name; });
    if (ctr.points === null) points += P.proCounter / 2;
    else { points += P.proCounter * ctr.value; reasons.push((ctr.value >= 0.5 ? "+ " : "– ") + ctr.text); }

    return { points: points, max: max, reasons: reasons };
  }

  // Bonus: overall hero win rate from logged matches (-5 to +5)
  function scoreMatchData(hero, ctx) {
    if (!ctx.learned) return null;
    const s = ctx.learned.hero(hero.id);
    if (!s.enough) return null;
    const max = R.LEARNING.HERO_WINRATE_MAX;
    const points = (s.rate - 0.5) * 2 * max;
    return {
      points: points, max: max,
      reasons: [(points >= 0 ? "+ " : "– ") + "Won " + s.wins + "/" + s.games + " logged games (" + pct(s.rawRate) + ")"]
    };
  }

  /* ================= PUBLIC FUNCTIONS ================= */

  // Build everything the scoring parts need to know about the draft, once.
  // proRegion: "ALL" or a region code like "MY" (which pro games to learn from)
  function buildContext(draft, team, learned, proRegion) {
    const enemyTeam = team === "blue" ? "red" : "blue";
    const mine = E.getTeam(draft, team).picks;
    const theirs = E.getTeam(draft, enemyTeam).picks;
    function withHero(p) { return { hero: MLBB.heroById[p.heroId], lane: p.lane }; }
    return {
      team: team,
      allies: mine.map(withHero),
      enemies: theirs.map(withHero),
      openLanes: E.openLanes(draft, team),
      allyAnalysis: MLBB.teamAnalysis.analyzeTeam(mine.map(function (p) { return p.heroId; })),
      enemyAnalysis: MLBB.teamAnalysis.analyzeTeam(theirs.map(function (p) { return p.heroId; })),
      // Heroes nobody has banned or picked yet (used for blind-pick scoring)
      pool: MLBB.heroes.filter(function (h) { return E.isHeroAvailable(draft, h.id); }),
      learned: learned && learned.totalMatches ? learned : null,
      proRegion: proRegion || "ALL"
    };
  }

  function colorFor(total) {
    if (total >= R.THRESHOLDS.green) return "green";
    if (total >= R.THRESHOLDS.yellow) return "yellow";
    return "red";
  }

  function scoreHero(heroId, ctx) {
    const hero = MLBB.heroById[heroId];
    ctx.lane = E.chooseLane(hero, ctx.openLanes); // lane this hero would take
    const parts = [
      Object.assign({ key: "counter", label: "Counter" }, scoreCounter(hero, ctx)),
      Object.assign({ key: "synergy", label: "Synergy" }, scoreSynergy(hero, ctx)),
      Object.assign({ key: "lane", label: "Lane fit" }, scoreLane(hero, ctx)),
      Object.assign({ key: "composition", label: "Composition" }, scoreComposition(hero, ctx)),
      Object.assign({ key: "powerSpike", label: "Power spike" }, scorePowerSpike(hero, ctx)),
      Object.assign({ key: "strategy", label: "Strategy" }, scoreStrategy(hero, ctx)),
      Object.assign({ key: "proMeta", label: "Pro meta" }, scoreProMeta(hero, ctx))
    ];

    // Resize each part to its weight, e.g. lane 20/20 -> 18/18 (see WEIGHTS in rules.js)
    parts.forEach(function (p) {
      const target = W[p.key];
      if (target && p.max !== target) { p.points = p.points * target / p.max; p.max = target; }
    });

    const data = scoreMatchData(hero, ctx);
    if (data) parts.push(Object.assign({ key: "data", label: "Match data" }, data));

    let total = 0;
    parts.forEach(function (p) { p.points = round1(p.points); total += p.points; });
    total = Math.round(clamp(total, 0, 100));
    return { heroId: heroId, hero: hero, lane: ctx.lane, total: total, color: colorFor(total), parts: parts };
  }

  // Score all available heroes for a team, best first
  function recommendPicks(draft, team, learned, proRegion) {
    const ctx = buildContext(draft, team, learned, proRegion);
    if (!ctx.openLanes.length) return [];
    return MLBB.heroes
      .filter(function (h) { return E.isHeroAvailable(draft, h.id); })
      .map(function (h) { return scoreHero(h.id, ctx); })
      .sort(function (a, b) { return b.total - a.total; });
  }

  /* Ban suggestions for `team` = the heroes that would score highest
     for the OPPONENT. Banning them removes the enemy's best options.   */
  function recommendBans(draft, team, learned, proRegion) {
    const enemy = team === "blue" ? "red" : "blue";
    return recommendPicks(draft, enemy, learned, proRegion);
  }

  MLBB.recommender = {
    buildContext: buildContext,
    scoreHero: scoreHero,
    recommendPicks: recommendPicks,
    recommendBans: recommendBans,
    matchup: matchup,
    pairSynergy: pairSynergy,
    colorFor: colorFor
  };
})();
