/* =====================================================================
   STRATEGY RULES & SCORING SETTINGS  (js/data/rules.js)
   ---------------------------------------------------------------------
   Every number the recommendation engine uses lives in THIS file,
   so you can tune the engine without touching the logic code.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  function has(list, value) { return list.indexOf(value) !== -1; }
  function hasTrait(h, t) { return has(h.traits, t); }
  function hasRole(h, r) { return has(h.roles, r); }

  /* ---------- 1. SCORE WEIGHTS (must add up to 100) ------------------ */
  const WEIGHTS = {
    meta: 20,         // META from all recorded games: pick + ban rate, win rate, trend, patch
    counter: 18,      // counter rules vs the enemy picks (blind-pick safety before they pick)
    lane: 16,         // does the hero fill a lane we still need?
    synergy: 12,      // synergy rules with our picks
    composition: 12,  // does it fix damage / CC / frontline gaps?
    statsMatchup: 10, // RECORDED win rate of this hero against the enemy's picked heroes
    powerSpike: 6,    // does it match our game plan timing?
    strategy: 6       // playstyle triangle vs enemy strategy
  };

  /* ---------- BONUSES on top of the 100 (total is capped at 0-100) ----
     combo : best recorded win rate of this hero together with 1 or 2 of
             our picked heroes (pairs and trios). 70%+ win rate = full
             +10, 50% = 0, 40% or lower = -5.
     steal : this hero forms a winning combo with the ENEMY's picks.
             Taking it denies their combo. 70%+ = full +6.
     banPriority: ban suggestions only — the most-banned hero in recorded
             games gets the full +10, others in proportion to their ban rate.
     myTier: the player's own tier list (My Heroes tab).
     comfort: the player's comfort heroes (1-3 stars).                  */
  const BONUS = {
    combo: 10,
    steal: 6,
    banPriority: 10,
    myTier: { S: 6, A: 4, B: 2, C: 0, D: -2, E: -3, F: -4 },
    // Comfort heroes (stars): added to YOUR team's picks; in YOUR ban
    // suggestions the same amount is taken away (don't ban your own hero)
    comfort: { 1: 3, 2: 6, 3: 10 },
    // Ban suggestions: the hero the enemy is most likely to pick next
    // (read from their bans, picks and META) gets the full +8.
    predicted: 8,
    // Pick suggestions: counters a hero the enemy is likely to pick next.
    preCounter: 4,
    // Players usually pick this hero late (last picks) but it would go early: -2
    timing: 2
  };

  /* Draft phase changes what matters most (weights are re-scaled to 100):
     early picks: META and safe blind picks count more, counters less;
     late picks: counters and recorded matchups count more.             */
  const PHASE = {
    early: { meta: 1.15, counter: 0.75, statsMatchup: 0.8 },   // 0-1 own picks
    mid:   {},                                                  // 2 own picks
    late:  { meta: 0.85, counter: 1.3, statsMatchup: 1.2 }     // 3-4 own picks
  };

  /* Counter by COVERAGE: a hero that answers more of the enemy's picks
     ranks higher than one that hard-counters only one of them.
     A matchup of +0.25 or better (or a recorded 57%+ win rate) = covered,
     -0.25 or worse = this hero is countered by that enemy.             */
  const COVERAGE = { covered: 0.25, recordedRate: 0.57, average: 0.3, spread: 0.35, counteredWeight: 0.6 };

  /* Before the enemy has picked (blind pick), how strongly the hand-written
     counter and synergy rules move the score. 2 = their full effect,
     1 = half, 0 = ignore them. Lower = recorded statistics (META) decide
     the opening picks and bans more.                                     */
  const BLIND_RULE_STRENGTH = 1;

  /* ---------- 2. COLOUR THRESHOLDS ----------------------------------- */
  const THRESHOLDS = {
    green: 70,   // 70 - 100  = Strong recommendation
    yellow: 50   // 50 - 69   = Situational,  below 50 = Weak
  };

  /* ---------- 3. STRATEGY TRIANGLE ------------------------------------
     key COUNTERS value:
       Teamfight beats Splitpush  (5 grouped heroes collapse on a lone pusher)
       Pickoff   beats Teamfight  (catch someone before the fight starts)
       Splitpush beats Pickoff    (pickoff teams can't defend every lane)  */
  const STRATEGY_COUNTERS = {
    Teamfight: "Splitpush",
    Pickoff: "Teamfight",
    Splitpush: "Pickoff"
  };

  /* ---------- 4. COUNTER RULES (hero A vs enemy hero B) ---------------
     If test(A, B) is true, A gets `value` added to its matchup vs B.
     The same rules are also checked the other way round (B vs A) and
     subtracted, so a matchup is always "my advantage minus theirs".
     `text` is shown to the user — {a} and {b} become hero names.        */
  const COUNTER_RULES = [
    { value: 0.50, text: "{a} stops dashes, shutting down {b}'s mobility",
      test: function (a, b) { return hasTrait(a, "AntiDash") && b.stats.mobility >= 2; } },
    { value: 0.45, text: "{a} deals % / true damage that shreds tanky {b}",
      test: function (a, b) { return hasTrait(a, "AntiTank") && b.stats.tank >= 2; } },
    { value: 0.45, text: "{a} reduces healing, weakening {b}'s sustain",
      test: function (a, b) { return hasTrait(a, "AntiHeal") && b.stats.sustain >= 2; } },
    { value: 0.40, text: "{a} blocks {b}'s projectiles",
      test: function (a, b) { return hasTrait(a, "Projectile") && hasRole(b, "Marksman"); } },
    { value: 0.35, text: "{a}'s crowd control locks down mobile {b}",
      test: function (a, b) { return a.stats.cc >= 2 && b.stats.mobility >= 3 && !hasTrait(b, "Immunity"); } },
    { value: 0.35, text: "{a} can burst down fragile, low-mobility {b}",
      test: function (a, b) { return a.stats.burst >= 3 && b.stats.tank === 0 && b.stats.mobility <= 1; } },
    { value: 0.30, text: "{a} can dive {b}, who has few escapes",
      test: function (a, b) {
        return a.stats.mobility >= 3 && a.stats.burst >= 2 && b.stats.mobility <= 1 &&
               b.stats.tank <= 1 && (hasRole(b, "Marksman") || hasRole(b, "Mage"));
      } },
    { value: 0.30, text: "{a} protects allies from divers like {b}",
      test: function (a, b) { return a.stats.peel >= 2 && hasRole(b, "Assassin"); } },
    { value: 0.30, text: "{a}'s sustain out-lasts {b}'s poke",
      test: function (a, b) { return a.stats.sustain >= 2 && b.stats.poke >= 2 && b.stats.burst <= 2; } },
    { value: 0.25, text: "{a} pokes immobile {b} from long range",
      test: function (a, b) { return a.stats.poke >= 3 && b.stats.mobility <= 1 && b.stats.sustain <= 1; } },
    { value: 0.25, text: "{a} can ignore {b}'s crowd control with immunity",
      test: function (a, b) { return hasTrait(a, "Immunity") && b.stats.cc >= 3; } }
  ];

  // Extra matchup value when A's main playstyle counters B's main playstyle
  const TRIANGLE_MATCHUP_VALUE = 0.25;
  // Matchups against the hero in the SAME lane count this many times more
  const LANE_OPPONENT_MULTIPLIER = 2;

  /* ---------- 5. SYNERGY RULES (ally A with ally B) -------------------
     Checked both ways (A,B) and (B,A).                                  */
  const SYNERGY_RULES = [
    { value: 0.40, text: "{a} starts fights so {b} can land damage",
      test: function (a, b) { return a.stats.engage >= 3 && b.stats.burst >= 2 && b.stats.engage <= 1; } },
    { value: 0.40, text: "{a} protects late-game carry {b}",
      test: function (a, b) {
        return a.stats.peel >= 2 && b.spike === "Late" && (hasRole(b, "Marksman") || hasRole(b, "Mage"));
      } },
    { value: 0.25, text: "{a} and {b} can chain crowd control",
      test: function (a, b) { return a.id < b.id && a.stats.cc >= 2 && b.stats.cc >= 2; } },
    { value: 0.25, text: "{a}'s healing keeps frontliner {b} alive",
      test: function (a, b) { return a.stats.sustain >= 3 && hasRole(a, "Support") && b.stats.tank >= 2; } },
    { value: 0.25, text: "{a} can join {b}'s side-lane plays anywhere on the map",
      test: function (a, b) { return hasTrait(a, "Global") && b.playstyles[0] === "Splitpush"; } },
    { value: 0.20, text: "{a} and {b} share the same {style} game plan",
      test: function (a, b) { return a.id < b.id && a.playstyles[0] === b.playstyles[0]; } },
    { value: 0.20, text: "{a} tanks while {b} deals damage",
      test: function (a, b) { return a.stats.tank >= 3 && b.stats.tank === 0 && b.stats.burst >= 2; } }
  ];
  // Starting value of every pair before rules are added (0 to 1 scale)
  const SYNERGY_BASE = 0.4;

  /* ---------- 6. LANE FIT ---------------------------------------------
     These parts are written on a simple scale (lane /20, composition /15,
     power spike /10, strategy /10) and then resized to WEIGHTS above.   */
  const LANE_POINTS = {
    mainLane: 20,     // hero's first lane is still open
    otherLane: 14,    // one of the hero's other lanes is open
    noLane: 0         // all of the hero's lanes are taken
  };

  /* ---------- 7. COMPOSITION NEEDS (total = 15) ---------------------- */
  const COMPOSITION = {
    damageMix: 5,     // physical + magic balance
    frontline: 4,     // at least one real tank / durable hero
    crowdControl: 3,  // team CC total
    engage: 2,        // someone who can start fights
    sustain: 1,       // healing / regen
    ccTarget: 6,      // team CC sum considered "enough"
    sustainTarget: 3
  };

  /* ---------- 8. LEARNING FROM MATCH DATA ----------------------------
     Win rates are "smoothed": every hero starts with PRIOR_GAMES
     imaginary games at 50%, so 1 lucky win doesn't make a hero 100%.  */
  const LEARNING = {
    PRIOR_GAMES: 5,
    MIN_GAMES: 3,          // ignore data below this many games
    HERO_WINRATE_MAX: 5,   // up to ±5 points for a hero's overall win rate
    MATCHUP_WEIGHT: 1.0,   // how much learned counters affect a matchup
    PAIR_WEIGHT: 1.0       // how much learned synergy affects a pair
  };

  MLBB.rules = {
    WEIGHTS: WEIGHTS,
    THRESHOLDS: THRESHOLDS,
    STRATEGY_COUNTERS: STRATEGY_COUNTERS,
    COUNTER_RULES: COUNTER_RULES,
    TRIANGLE_MATCHUP_VALUE: TRIANGLE_MATCHUP_VALUE,
    LANE_OPPONENT_MULTIPLIER: LANE_OPPONENT_MULTIPLIER,
    SYNERGY_RULES: SYNERGY_RULES,
    SYNERGY_BASE: SYNERGY_BASE,
    LANE_POINTS: LANE_POINTS,
    COMPOSITION: COMPOSITION,
    LEARNING: LEARNING,
    BONUS: BONUS,
    PHASE: PHASE,
    COVERAGE: COVERAGE,
    BLIND_RULE_STRENGTH: BLIND_RULE_STRENGTH,
    SPIKE_VALUE: { Early: 1, Mid: 2, Late: 3 }
  };
})();
