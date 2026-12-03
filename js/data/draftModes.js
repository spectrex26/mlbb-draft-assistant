/* =====================================================================
   DRAFT MODES  (js/data/draftModes.js)
   ---------------------------------------------------------------------
   A "sequence" is simply a list of steps. Each step says WHO acts
   (blue / red) and WHAT they do (ban / pick).

   Example step:  { team: "blue", type: "ban" }

   To change a mode's order, edit the functions below.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  // Small helpers so the sequences below are easy to read.
  // B("ban") -> one blue ban, R("pick") -> one red pick
  function B(type) { return { team: "blue", type: type }; }
  function R(type) { return { team: "red", type: type }; }

  // Swap blue <-> red (used when Red gets first pick in Custom mode)
  function mirror(steps) {
    return steps.map(function (s) {
      return { team: s.team === "blue" ? "red" : "blue", type: s.type };
    });
  }

  // Standard 1-2-2-2-2-1 pick order (blue first)
  function standardPicks() {
    return [
      B("pick"),
      R("pick"), R("pick"),
      B("pick"), B("pick"),
      R("pick"), R("pick"),
      B("pick"), B("pick"),
      R("pick")
    ];
  }

  // Alternating bans: blue, red, blue, red ... (count = bans per team)
  function alternatingBans(countPerTeam, firstTeam) {
    const steps = [];
    for (let i = 0; i < countPerTeam; i++) {
      if (firstTeam === "red") { steps.push(R("ban"), B("ban")); }
      else { steps.push(B("ban"), R("ban")); }
    }
    return steps;
  }

  /* ---------------- TOURNAMENT MODE (MPL / M-Series style) -------------
     Ban phase 1 : B R B R B R          (3 bans each)
     Pick phase 1: B | R R | B B | R    (3 picks each)
     Ban phase 2 : R B R B              (2 bans each, red starts)
     Pick phase 2: R | B B | R          (2 picks each)                    */
  function tournamentSequence() {
    return [
      B("ban"), R("ban"), B("ban"), R("ban"), B("ban"), R("ban"),
      B("pick"), R("pick"), R("pick"), B("pick"), B("pick"), R("pick"),
      R("ban"), B("ban"), R("ban"), B("ban"),
      R("pick"), B("pick"), B("pick"), R("pick")
    ];
  }

  /* ---------------- RANK MODE ------------------------------------------
     Bans per team depend on rank tier:
       Mythic and above : 5 each
       Legend           : 4 each
       Epic             : 3 each
       Below Epic       : no draft pick (not supported)
     All bans happen first (in-game they are simultaneous — here you
     enter them alternately), then picks go 1-2-2-2-2-1 with Blue first. */
  const RANK_TIERS = {
    mythic: { label: "Mythic & above", bansPerTeam: 5 },
    legend: { label: "Legend", bansPerTeam: 4 },
    epic:   { label: "Epic", bansPerTeam: 3 }
  };

  function rankSequence(tier) {
    const tierInfo = RANK_TIERS[tier] || RANK_TIERS.mythic;
    return alternatingBans(tierInfo.bansPerTeam, "blue").concat(standardPicks());
  }

  /* ---------------- CUSTOM MODE ----------------------------------------
     options.bansPerTeam : 0 to 5
     options.firstTeam   : "blue" or "red" (who bans/picks first)
     options.banStyle    : "allFirst"  -> all bans, then 1-2-2-2-2-1 picks
                           "twoPhase"  -> tournament-like: some bans, 3 picks
                                          each, remaining bans, 2 picks each  */
  function customSequence(options) {
    const bans = Math.max(0, Math.min(5, Number(options.bansPerTeam) || 0));
    let steps;

    if (options.banStyle === "twoPhase") {
      const firstPhase = Math.min(3, bans);
      const secondPhase = bans - firstPhase;
      steps = []
        .concat(alternatingBans(firstPhase, "blue"))
        .concat([B("pick"), R("pick"), R("pick"), B("pick"), B("pick"), R("pick")])
        .concat(alternatingBans(secondPhase, "red"))
        .concat([R("pick"), B("pick"), B("pick"), R("pick")]);
    } else {
      steps = alternatingBans(bans, "blue").concat(standardPicks());
    }

    return options.firstTeam === "red" ? mirror(steps) : steps;
  }

  /* Main function used by the app.
     mode    : "tournament" | "rank" | "custom"
     options : { tier, bansPerTeam, firstTeam, banStyle }               */
  function buildSequence(mode, options) {
    options = options || {};
    if (mode === "tournament") return tournamentSequence();
    if (mode === "rank") return rankSequence(options.tier);
    return customSequence(options);
  }

  MLBB.draftModes = {
    RANK_TIERS: RANK_TIERS,
    MODES: {
      tournament: "Tournament",
      rank: "Rank",
      custom: "Custom"
    },
    buildSequence: buildSequence
  };
})();
