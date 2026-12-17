/* =====================================================================
   RECOMMENDATION ENGINE  (js/logic/recommender.js)
   ---------------------------------------------------------------------
   Gives every available hero a score from 0 to 100 for one team.

   SCORE = META (20) + Counter (18) + Lane fit (16) + Synergy (12)
         + Composition (12) + Recorded matchups (10) + Power spike (6) + Strategy (6)
   BONUSES (from recorded games and the player):
         + Combo (-5 to +10): best recorded pair/trio with our picks
         + Steal pick (0 to +6): hero completes a winning combo for the enemy
         + My tier list (-4 to +6), Comfort hero (+3 to +10)
         + Likely enemy pick (bans only, 0 to +8), Pre-counter (0 to +4), Pick timing (-2)
   The weights change with the draft phase (early: META more, late: counters
   more) and are re-scaled to 100. Counter = COVERAGE of the enemy picks.
   Total is capped to 0-100. Weights and bonuses live in js/data/rules.js.
   "Recorded games" = all pro games + the player's logged matches
   (a team that chose "our matches only" uses just its own matches).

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
  function matchup(a, b) {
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

    return { value: clamp(value, -1, 1), reasons: reasons };
  }

  /* ---------------- pair synergy: ally A with ally B (0 to 1) ----------- */
  function pairSynergy(a, b) {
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
    if (!(key in staticMatchupCache)) staticMatchupCache[key] = matchup(a, b).value;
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
    // Before the enemy picks, our hand-written rules only move the score half as much,
    // so recorded statistics (META) decide the opening picks and bans.
    const points = clamp(max / 2 + (max / 2) * avg * R.BLIND_RULE_STRENGTH, 0, max);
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
      sum += pairSynergy(hero, other).value;
    });
    const avg = n ? sum / n : R.SYNERGY_BASE;
    // Same idea: pull the rule-based value halfway towards the neutral middle
    const value = 0.5 + (avg - 0.5) * (R.BLIND_RULE_STRENGTH / 2);
    return { points: max * value, max: max, reasons: ["No allies yet — average combo potential with available heroes: " + pct(avg)] };
  }

  /* 1. COUNTER by COVERAGE
     How many of the enemy's picks does this hero answer?  A hero that
     counters 3 of 3 enemies beats one that hard-counters only 1 of them.
     covered   = rules matchup +0.25 or better, OR a recorded 57%+ win rate
     countered = matchup -0.25 or worse (that enemy beats this hero)
     The average matchup (lane opponent counts double) still matters too. */
  function scoreCounter(hero, ctx) {
    const max = W.counter;
    if (!ctx.enemies.length) return blindPickSafety(hero, ctx);
    const C = R.COVERAGE;
    const PA = MLBB.proAnalysis;

    let sum = 0, weightSum = 0, all = [];
    const covered = [], countered = [];
    ctx.enemies.forEach(function (enemy) {
      const m = matchup(hero, enemy.hero);
      const sameLane = enemy.lane && enemy.lane === ctx.lane;
      const w = sameLane ? R.LANE_OPPONENT_MULTIPLIER : 1;
      sum += m.value * w;
      weightSum += w;
      const rec = PA && PA.hasData() ? PA.vs(hero.id, enemy.hero.id) : null;
      if (m.value >= C.covered || (rec && rec.rate >= C.recordedRate)) covered.push(enemy.hero.name);
      else if (m.value <= -C.covered || (rec && rec.rate <= 1 - C.recordedRate)) countered.push(enemy.hero.name);
      m.reasons.forEach(function (r) {
        all.push({ v: r.v * w, text: r.text + (sameLane ? " (lane opponent)" : "") });
      });
    });
    const n = ctx.enemies.length;
    const avg = sum / weightSum;
    const share = (covered.length - C.counteredWeight * countered.length) / n;
    const points = max * clamp(0.5 + C.average * avg + C.spread * share, 0, 1);
    const reasons = [];
    if (covered.length) reasons.push("+ Counters " + covered.length + "/" + n + " enemy picks: " + covered.join(", "));
    if (countered.length) reasons.push("– Countered by " + countered.join(", "));
    topReasons(all, 3).forEach(function (r) { reasons.push(r); });
    if (!reasons.length) reasons.push("No strong counter relationship with the enemy picks");
    return { points: points, max: max, reasons: reasons, covered: covered, countered: countered, enemies: n };
  }

  // 2. SYNERGY (20)
  function scoreSynergy(hero, ctx) {
    const max = W.synergy;
    if (!ctx.allies.length) return synergyPotential(hero, ctx);
    let sum = 0, all = [];
    ctx.allies.forEach(function (ally) {
      const p = pairSynergy(hero, ally.hero);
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
      const otherType = hero.damage === "Physical" ? team.damage.magic : hero.damage === "Magic" ? team.damage.physical : 1;
      if (same >= 2 && otherType === 0) {
        // e.g. 3 magic heroes and no physical: the enemy just builds magic defence
        points -= C.damageMix * 0.6;
        reasons.push("– Team would be all " + hero.damage.toLowerCase() + " damage (" + (same + 1) + " heroes) — easy to itemise against");
      } else if (same >= 3) { reasons.push("– Team already has " + same + " " + hero.damage.toLowerCase() + " damage heroes"); }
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

  /* ================= PARTS FROM RECORDED GAMES ================= */

  function heroNames(ids) {
    return ids.map(function (id) { return MLBB.heroById[id].name; }).join(" + ");
  }
  function record(s) { return Math.round(s.wins) + "/" + Math.round(s.games) + " (" + pct(s.rawRate) + ")"; }

  // 7. META (20): the hero's META score from all recorded games (0-100 -> 0-20)
  function scoreMeta(hero, ctx) {
    const max = W.meta;
    const PA = MLBB.proAnalysis;
    if (!PA || !PA.hasData()) return { points: max / 2, max: max, reasons: ["No recorded games loaded — neutral"] };
    const s = PA.compute().heroes[hero.id];
    const reasons = [
      (s.metaScore >= 50 ? "+ " : "") + "Tier " + PA.heroTier(hero.id) + " " + hero.roles[0] + ": META " + s.metaScore +
      "/100 · picked " + pct(s.pickRate) + " · banned " + pct(s.banRate) + " · wins " + pct(s.winRate) +
      (s.lowData ? " (few games)" : "")
    ];
    if (s.patchChange) reasons.push((s.patchPoints >= 0 ? "+ " : "– ") + s.patchChange.type + " in latest patch " + s.patchChange.patch);
    return { points: max * s.metaScore / 100, max: max, reasons: reasons };
  }

  // 8. RECORDED MATCHUPS (10): how this hero did against the enemy's picks in recorded games
  function scoreStatsMatchup(hero, ctx) {
    const max = W.statsMatchup;
    const PA = MLBB.proAnalysis;
    if (!ctx.enemies.length) return { points: max / 2, max: max, reasons: ["No enemy picks yet — neutral"] };
    const found = ctx.enemies
      .map(function (e) { return { enemy: e.hero, s: PA.vs(hero.id, e.hero.id) }; })
      .filter(function (x) { return x.s; });
    if (!found.length) return { points: max / 2, max: max, reasons: ["Not enough recorded games against these enemies — neutral"] };
    const avg = found.reduce(function (sum, x) { return sum + x.s.rate; }, 0) / found.length;
    const reasons = found
      .sort(function (a, b) { return Math.abs(b.s.rate - 0.5) - Math.abs(a.s.rate - 0.5); })
      .slice(0, 2)
      .map(function (x) {
        return (x.s.rate >= 0.5 ? "+ " : "– ") + hero.name + " vs " + x.enemy.name + ": won " + record(x.s) + " recorded games";
      });
    return { points: max * clamp((avg - 0.4) / 0.2, 0, 1), max: max, reasons: reasons };
  }

  /* ================= BONUSES ================= */

  // COMBO: best recorded pair/trio with our picked heroes
  function bonusCombo(hero, ctx) {
    if (!ctx.allies.length) return null;
    const combos = MLBB.proAnalysis.combosWith(hero.id, ctx.allies.map(function (a) { return a.hero.id; }));
    if (!combos.length) return null;
    const best = combos[0];
    const max = R.BONUS.combo;
    const points = max * clamp((best.stats.rate - 0.5) / 0.2, -0.5, 1);
    return {
      points: points, max: max,
      reasons: [(points >= 0 ? "+ " : "– ") + heroNames(best.heroes) + " won " + record(best.stats) + " recorded games together"]
    };
  }

  // STEAL PICK: this hero completes a winning combo for the ENEMY
  function bonusSteal(hero, ctx) {
    if (!ctx.enemies.length || ctx.forBan) return null;
    const combos = MLBB.proAnalysis.combosWith(hero.id, ctx.enemies.map(function (e) { return e.hero.id; }));
    if (!combos.length || combos[0].stats.rate <= 0.5) return null;
    const best = combos[0];
    const max = R.BONUS.steal;
    return {
      points: max * clamp((best.stats.rate - 0.5) / 0.2, 0, 1), max: max,
      reasons: ["+ Steal pick: enemy's " + heroNames(best.heroes.slice(1)) + " + " + hero.name +
        " won " + record(best.stats) + " — take " + hero.name + " so they can't"]
    };
  }

  // BAN PRIORITY (ban suggestions only): how often this hero is banned in recorded games
  function bonusBanPriority(hero, ctx) {
    if (!ctx.forBan) return null;
    const stats = MLBB.proAnalysis.compute();
    let maxBan = 0;
    Object.values(stats.heroes).forEach(function (s) { maxBan = Math.max(maxBan, s.banRate); });
    const s = stats.heroes[hero.id];
    if (!maxBan || !s.banRate) return null;
    const max = R.BONUS.banPriority;
    return { points: max * s.banRate / maxBan, max: max, reasons: ["+ Banned in " + pct(s.banRate) + " of recorded games"] };
  }

  // COMFORT HEROES: + for your own picks, − in your own ban suggestions
  function bonusComfort(hero, ctx) {
    const stars = MLBB.myComfort ? MLBB.myComfort.get(hero.id) : 0;
    if (!stars) return null;
    const pts = R.BONUS.comfort[stars] || 0;
    const label = MLBB.myComfort.starsText(stars);
    if (ctx.forBan) {
      if (!ctx.banningIsMine) return null;
      return { points: -pts, max: R.BONUS.comfort[3], reasons: ["– Your comfort hero (" + label + ") — better to pick it than ban it"] };
    }
    if (!ctx.isMine) return null;
    return { points: pts, max: R.BONUS.comfort[3], reasons: ["+ Your comfort hero (" + label + ") — you play it well"] };
  }

  // MY TIER LIST: the player's own tiers, one list per lane.
  // Uses the best tier the player gave the hero in a lane that is still open
  // for this team (also lanes the player added the hero to, e.g. Fredrinn Roam).
  function bonusMyTier(hero, ctx) {
    if (!MLBB.myTiers) return null;
    const found = MLBB.myTiers.best(hero.id, ctx.openLanes.length ? ctx.openLanes : [ctx.lane]);
    if (!found) return null;
    const points = R.BONUS.myTier[found.tier] || 0;
    return { points: points, max: R.BONUS.myTier.S, tier: found.tier, lane: found.lane,
      reasons: [(points >= 0 ? "+ " : "– ") + "Your tier list: " + found.lane + " " + found.tier] };
  }

  // PREDICTED (ban suggestions only): the enemy is likely to pick this hero next
  function bonusPredicted(hero, ctx) {
    if (!ctx.forBan || !ctx.predicted.length) return null;
    const i = ctx.predicted.findIndex(function (x) { return x.heroId === hero.id; });
    if (i === -1) return null;
    const p = ctx.predicted[i];
    const points = R.BONUS.predicted * p.share / ctx.predicted[0].share;
    return { points: points, max: R.BONUS.predicted,
      reasons: ["+ Enemy's #" + (i + 1) + " likely next pick" + (p.why.length ? ": " + p.why[0] : " (META + open lanes)")] };
  }

  // PRE-COUNTER (pick suggestions): counters a hero the enemy is likely to pick next
  function bonusPreCounter(hero, ctx) {
    if (ctx.forBan || !ctx.predicted.length || ctx.enemies.length >= 5) return null;
    const top = ctx.predicted[0].share;
    let best = null;
    ctx.predicted.slice(0, 3).forEach(function (p) {
      if (p.heroId === hero.id) return;
      const v = staticMatchup(hero, MLBB.heroById[p.heroId]) * (p.share / top);
      if (!best || v > best.v) best = { v: v, heroId: p.heroId };
    });
    if (!best || best.v < 0.2) return null;
    return { points: R.BONUS.preCounter * clamp(best.v / 0.6, 0, 1), max: R.BONUS.preCounter,
      reasons: ["+ Ready for their likely next pick " + MLBB.heroById[best.heroId].name + " (counters it)"] };
  }

  // TIMING: players usually pick this hero LATE (it is easy to counter), but this is an early pick
  function bonusTiming(hero, ctx) {
    if (ctx.forBan || ctx.phase !== "early") return null;
    const o = MLBB.proAnalysis.pickOrder(hero.id);
    if (!o || o.n < 4 || o.avg < 4) return null;
    return { points: -R.BONUS.timing, max: R.BONUS.timing,
      reasons: ["– Usually picked late (pick " + o.avg.toFixed(1) + " of 5 in saved matches) — easy to counter if shown early"] };
  }

  /* ================= ENEMY PREDICTION ================= */

  /* Which heroes is `team` most likely to pick next?
     Reads: META pick rate, the team's own BANS (teams ban what counters
     their plan: ban Khufra -> pick Fanny), winning combos with the heroes
     they already picked, and which lanes they still need.
     Returns [{ heroId, share (0-1, all candidates add to 1), why: [] }], top first. */
  function predictPicks(draft, team) {
    const PA = MLBB.proAnalysis;
    if (!PA || !PA.hasData()) return [];
    const T = E.getTeam(draft, team);
    if (T.picks.length >= 5) return [];
    const open = E.openLanes(draft, team);
    const bans = T.bans || [];
    const picked = T.picks.map(function (p) { return p.heroId; });
    const stats = PA.compute().heroes;
    const list = [];
    MLBB.heroes.forEach(function (h) {
      if (!E.isHeroAvailable(draft, h.id)) return;
      const s = stats[h.id];
      if (!s) return;
      const laneF = open.indexOf(h.lanes[0]) !== -1 ? 1 : h.lanes.some(function (l) { return open.indexOf(l) !== -1; }) ? 0.5 : 0;
      if (!laneF) return;
      // presence (picked OR banned): a hero that is always banned is wanted, not unpopular
      let score = (s.presence + 0.02) * laneF;
      const why = [];
      bans.forEach(function (b) {
        const L = PA.banLift(b, h.id);
        if (!L) return;
        score *= clamp(L.lift, 0.5, 3);
        if (L.lift >= 1.5 && L.n >= 3) why.push("teams that ban " + MLBB.heroById[b].name + " pick " + h.name + " " + L.lift.toFixed(1) + "× more often");
      });
      if (picked.length) {
        const combos = PA.combosWith(h.id, picked);
        if (combos.length && combos[0].stats.rate > 0.5) {
          score *= 1 + clamp((combos[0].stats.rate - 0.5) * 3, 0, 0.8);
          if (combos[0].stats.rate >= 0.58) why.push("combos with their " + heroNames(combos[0].heroes.slice(1)));
        }
      }
      list.push({ heroId: h.id, score: score, why: why });
    });
    const total = list.reduce(function (t, x) { return t + x.score; }, 0) || 1;
    list.forEach(function (x) { x.share = x.score / total; });
    return list.sort(function (a, b) { return b.score - a.score; }).slice(0, 6);
  }

  /* ================= DRAFT PHASE ================= */

  // early = the team has 0-1 picks, mid = 2, late = 3-4
  function phaseOf(ctx) {
    const n = ctx.forBan ? Math.max(ctx.allies.length, ctx.enemies.length) : ctx.allies.length;
    return n <= 1 ? "early" : n === 2 ? "mid" : "late";
  }
  // The weights for this phase, re-scaled so they still add up to 100
  function phaseWeights(phase) {
    const mult = R.PHASE[phase] || {};
    const w = {};
    let sum = 0;
    Object.keys(W).forEach(function (k) { w[k] = W[k] * (mult[k] || 1); sum += w[k]; });
    Object.keys(w).forEach(function (k) { w[k] = w[k] * 100 / sum; });
    return w;
  }

  /* ================= PUBLIC FUNCTIONS ================= */

  // Build everything the scoring parts need to know about the draft, once.
  // forBan = true when scoring from the enemy's side for ban suggestions
  // options.advise: "auto" | "blue" | "red" — which team is the player's own
  // (for comfort heroes). "auto" = the team being advised is the player's.
  function buildContext(draft, team, forBan, options) {
    const advise = (options && options.advise) || "auto";
    const other = team === "blue" ? "red" : "blue";
    const enemyTeam = team === "blue" ? "red" : "blue";
    const mine = E.getTeam(draft, team).picks;
    const theirs = E.getTeam(draft, enemyTeam).picks;
    function withHero(p) { return { hero: MLBB.heroById[p.heroId], lane: p.lane }; }
    const ctx = {
      team: team,
      forBan: !!forBan,
      // Picks: is this the player's team?  Bans (scored from the enemy's side):
      // is the team that BANS the player's team?
      isMine: advise === "auto" || advise === team,
      banningIsMine: advise === "auto" || advise === other,
      allies: mine.map(withHero),
      enemies: theirs.map(withHero),
      openLanes: E.openLanes(draft, team),
      allyAnalysis: MLBB.teamAnalysis.analyzeTeam(mine.map(function (p) { return p.heroId; })),
      enemyAnalysis: MLBB.teamAnalysis.analyzeTeam(theirs.map(function (p) { return p.heroId; })),
      // Heroes nobody has banned or picked yet (used for blind-pick scoring)
      pool: MLBB.heroes.filter(function (h) { return E.isHeroAvailable(draft, h.id); })
    };
    ctx.phase = phaseOf(ctx);
    ctx.weights = phaseWeights(ctx.phase);
    // Pick suggestions: what will the ENEMY pick next?  Ban suggestions are scored
    // from the enemy's side, so there it is the scored team itself.
    ctx.predicted = predictPicks(draft, forBan ? team : other);
    return ctx;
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
      Object.assign({ key: "meta", label: "META" }, scoreMeta(hero, ctx)),
      Object.assign({ key: "counter", label: "Counter" }, scoreCounter(hero, ctx)),
      Object.assign({ key: "lane", label: "Lane fit" }, scoreLane(hero, ctx)),
      Object.assign({ key: "synergy", label: "Synergy" }, scoreSynergy(hero, ctx)),
      Object.assign({ key: "composition", label: "Composition" }, scoreComposition(hero, ctx)),
      Object.assign({ key: "statsMatchup", label: "Recorded matchups" }, scoreStatsMatchup(hero, ctx)),
      Object.assign({ key: "powerSpike", label: "Power spike" }, scorePowerSpike(hero, ctx)),
      Object.assign({ key: "strategy", label: "Strategy" }, scoreStrategy(hero, ctx))
    ];

    // Resize each part to its weight, e.g. lane 20/20 -> 16/16 (see WEIGHTS in rules.js)
    parts.forEach(function (p) {
      const target = ctx.weights[p.key];
      if (target && p.max !== target) { p.points = p.points * target / p.max; p.max = target; }
    });

    // Bonuses (marked so the UI can show them separately)
    [["combo", "Combo bonus", bonusCombo], ["steal", "Steal-pick bonus", bonusSteal],
      ["banPriority", "Ban priority", bonusBanPriority], ["myTier", "My tier list", bonusMyTier],
      ["comfort", "Comfort hero", bonusComfort], ["predicted", "Likely enemy pick", bonusPredicted],
      ["preCounter", "Pre-counter", bonusPreCounter], ["timing", "Pick timing", bonusTiming]]
      .forEach(function (b) {
        const r = b[2](hero, ctx);
        if (r) parts.push(Object.assign({ key: b[0], label: b[1], bonus: true }, r));
      });

    let total = 0;
    parts.forEach(function (p) { p.points = round1(p.points); total += p.points; });
    total = Math.round(clamp(total, 0, 100));
    return { heroId: heroId, hero: hero, lane: ctx.lane, total: total, color: colorFor(total), parts: parts, phase: ctx.phase };
  }

  function scoreAll(ctx, draft) {
    if (!ctx.openLanes.length) return [];
    return MLBB.heroes
      .filter(function (h) { return E.isHeroAvailable(draft, h.id); })
      .map(function (h) { return scoreHero(h.id, ctx); })
      .sort(function (a, b) { return b.total - a.total; });
  }

  // Score all available heroes for a team, best first
  function recommendPicks(draft, team, options) {
    return scoreAll(buildContext(draft, team, false, options), draft);
  }

  /* Ban suggestions for `team` = the heroes that would score highest
     for the OPPONENT (including the opponent's own winning combos).
     Banning them removes the enemy's best options.                     */
  function recommendBans(draft, team, options) {
    const enemy = team === "blue" ? "red" : "blue";
    return scoreAll(buildContext(draft, enemy, true, options), draft);
  }

  /* ================= DOUBLE PICK: two heroes together ================= */

  // Is it `team`'s turn to pick 2 heroes in a row right now?
  function isDoublePick(draft, team) {
    const a = draft.sequence[draft.actions.length], b = draft.sequence[draft.actions.length + 1];
    return !!(a && b && a.type === "pick" && b.type === "pick" && a.team === team && b.team === team);
  }

  // The draft as it would be after `team` picks heroId (the real draft is not changed)
  function draftAfter(draft, heroId) {
    const copy = JSON.parse(JSON.stringify(draft));
    return E.applyAction(copy, heroId).ok ? copy : null;
  }

  /* Plain-language reasons why two heroes work as a pair:
     counter + fit, both counter (coverage), recorded pair / trio with an ally,
     rule-based synergy, damage mix and the lanes they fill.             */
  function describePair(ra, rb, ctx) {
    const PA = MLBB.proAnalysis;
    const a = ra.hero, b = rb.hero;
    const lines = [];
    function frac(r, key) { const p = r.parts.find(function (x) { return x.key === key; }); return p ? p.points / p.max : 0; }
    function covered(r) { const p = r.parts.find(function (x) { return x.key === "counter"; }); return (p && p.covered) || []; }
    const fitOf = function (r) { return (frac(r, "composition") + frac(r, "synergy")) / 2; };

    // Recorded trio with a hero already picked, then the recorded pair
    if (PA && PA.hasData()) {
      let trio = null;
      ctx.allies.forEach(function (al) {
        const s = PA.trio(al.hero.id, a.id, b.id);
        if (s && s.rate >= 0.55 && (!trio || s.rate > trio.s.rate)) trio = { ally: al.hero, s: s };
      });
      if (trio) lines.push("+ Completes the trio " + trio.ally.name + " + " + a.name + " + " + b.name + " (won " + record(trio.s) + ")");
      const pr = PA.pair(a.id, b.id);
      if (pr && pr.rate >= 0.55) lines.push("+ " + a.name + " + " + b.name + " won " + record(pr) + " recorded games together");
    }

    // Who does what: counter the enemy vs fit the team
    if (ctx.enemies.length) {
      const ca = covered(ra), cb = covered(rb);
      const union = ca.concat(cb.filter(function (n) { return ca.indexOf(n) === -1; }));
      const aCounter = ca.length >= Math.max(1, cb.length) && frac(ra, "counter") >= frac(rb, "counter");
      const counterHero = aCounter ? ra : rb, fitHero = aCounter ? rb : ra;
      if (ca.length && cb.length && union.length > Math.max(ca.length, cb.length)) {
        lines.push("+ Both counter: together they answer " + union.length + "/" + ctx.enemies.length + " enemy picks (" + union.join(", ") + ")");
      } else if (covered(counterHero).length && fitOf(fitHero) >= 0.55) {
        lines.push("+ " + counterHero.hero.name + " counters the enemy (" + covered(counterHero).join(", ") + "), " +
          fitHero.hero.name + " fits your team");
      } else if (union.length) {
        lines.push("+ Counters " + union.length + "/" + ctx.enemies.length + " enemy picks: " + union.join(", "));
      }
    }

    // Rule-based synergy between the two
    const syn = pairSynergy(a, b);
    if (syn.reasons.length) {
      const top = syn.reasons.slice().sort(function (x, y) { return y.v - x.v; })[0];
      if (top.v > 0) lines.push("+ " + top.text);
    }

    // Damage mix of the pair against what the team already has
    const dmg = [a.damage, b.damage];
    const team = ctx.allyAnalysis;
    if (dmg.indexOf("Physical") !== -1 && dmg.indexOf("Magic") !== -1) lines.push("+ One physical + one magic damage — balanced");
    else if (dmg[0] === dmg[1] && dmg[0] !== "Mixed") {
      const other = dmg[0] === "Physical" ? team.damage.magic : team.damage.physical;
      if (!other && team.count + 2 >= 3) lines.push("– Both " + dmg[0].toLowerCase() + " and the team has no " + (dmg[0] === "Physical" ? "magic" : "physical") + " damage");
    }

    lines.push("Fills " + ra.lane + " + " + rb.lane);
    return lines;
  }

  /* Score one pair: hero A now, then hero B as it would score once A is
     picked (so B's combo, synergy, lane and composition already include A).
     Pair score = average of the two.                                    */
  function scorePair(draft, team, options, aId, bId) {
    const ctxA = buildContext(draft, team, false, options);
    const ra = scoreHero(aId, ctxA);
    const after = draftAfter(draft, aId);
    if (!after || !E.isHeroAvailable(after, bId)) return null;
    const ctxB = buildContext(after, team, false, options);
    if (!ctxB.openLanes.length) return null;
    const rb = scoreHero(bId, ctxB);
    return makePair(ra, rb, ctxA);
  }
  function makePair(ra, rb, ctx) {
    const total = Math.round((ra.total + rb.total) / 2);
    return { a: ra, b: rb, total: total, color: colorFor(total), laneOk: rb.parts.find(function (p) { return p.key === "lane"; }).points > 0,
      lines: describePair(ra, rb, ctx) };
  }

  /* Best pairs for a double pick.  firstId given = best partners for that
     hero (every available hero is tried); otherwise the top heroes are
     combined with each other.  Returns pairs, best first.              */
  function recommendPairs(draft, team, options, firstId, limit) {
    const ctx = buildContext(draft, team, false, options);
    if (ctx.openLanes.length < 2) return [];
    const base = scoreAll(ctx, draft).filter(function (r) { return r.parts.find(function (p) { return p.key === "lane"; }).points > 0; });
    const firsts = firstId ? [firstId] : base.slice(0, 8).map(function (r) { return r.heroId; });
    const out = [], seen = {};
    firsts.forEach(function (aId) {
      const ra = base.find(function (r) { return r.heroId === aId; }) || scoreHero(aId, ctx);
      const after = draftAfter(draft, aId);
      if (!after) return;
      const ctxB = buildContext(after, team, false, options);
      const partners = firstId ? scoreAll(ctxB, after)
        : base.slice(0, 14).filter(function (r) { return r.heroId !== aId; }).map(function (r) { return scoreHero(r.heroId, ctxB); });
      partners.forEach(function (rb) {
        const k = Math.min(aId, rb.heroId) + "-" + Math.max(aId, rb.heroId);
        if (seen[k]) return;
        const p = makePairLite(ra, rb);
        if (!p) return;
        seen[k] = true;
        out.push(p);
      });
    });
    out.sort(function (x, y) { return y.total - x.total; });
    // Variety: one hero may be in at most 2 of the suggested pairs (not in partner mode)
    const used = {}, picked = [];
    out.forEach(function (p) {
      if (picked.length >= (limit || 3)) return;
      if (!firstId && ((used[p.a.heroId] || 0) >= 2 || (used[p.b.heroId] || 0) >= 2)) return;
      used[p.a.heroId] = (used[p.a.heroId] || 0) + 1;
      used[p.b.heroId] = (used[p.b.heroId] || 0) + 1;
      picked.push(p);
    });
    return picked.map(function (p) { return makePair(p.a, p.b, ctx); });
  }
  // Cheap version for ranking (reasons are added only to the pairs shown)
  function makePairLite(ra, rb) {
    if (rb.parts.find(function (p) { return p.key === "lane"; }).points <= 0) return null;
    return { a: ra, b: rb, total: (ra.total + rb.total) / 2 };
  }

  MLBB.recommender = {
    isDoublePick: isDoublePick,
    scorePair: scorePair,
    recommendPairs: recommendPairs,
    buildContext: buildContext,
    scoreHero: scoreHero,
    recommendPicks: recommendPicks,
    recommendBans: recommendBans,
    matchup: matchup,
    predictPicks: predictPicks,
    pairSynergy: pairSynergy,
    colorFor: colorFor
  };
})();
