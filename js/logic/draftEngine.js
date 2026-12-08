/* =====================================================================
   DRAFT ENGINE  (js/logic/draftEngine.js)
   ---------------------------------------------------------------------
   Keeps track of the draft: whose turn it is, which heroes are banned
   or picked, and which lane each picked hero plays.

   The draft is a plain object (easy to save / load):
   {
     mode: "tournament",
     options: { tier: "mythic", ... },
     sequence: [ {team, type}, ... ],      // the full order of turns
     actions:  [ {team, type, heroId, lane}, ... ]   // what happened so far
   }
   The current turn is simply sequence[actions.length].
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const LANES = MLBB.LANES;

  function createDraft(mode, options) {
    return {
      mode: mode,
      options: Object.assign({}, options),
      sequence: MLBB.draftModes.buildSequence(mode, options),
      actions: []
    };
  }

  // The step that is waiting to be done, or null if the draft is finished.
  function currentStep(draft) {
    return draft.sequence[draft.actions.length] || null;
  }

  function isComplete(draft) {
    return draft.actions.length >= draft.sequence.length;
  }

  // Count how many bans/picks a team has done before this step (for "Pick 3" labels)
  function stepNumber(draft, index) {
    const step = draft.sequence[index];
    let n = 0;
    for (let i = 0; i <= index; i++) {
      const s = draft.sequence[i];
      if (s.team === step.team && s.type === step.type) n++;
    }
    return n;
  }

  // All hero ids already banned or picked by anyone
  function usedHeroIds(draft) {
    return draft.actions.filter(function (a) { return !a.skipped; }).map(function (a) { return a.heroId; });
  }

  function isHeroAvailable(draft, heroId) {
    return usedHeroIds(draft).indexOf(heroId) === -1;
  }

  /* Can this hero be chosen for the CURRENT step?
     Rank mode, ban phase: in the real game both teams ban at the same time,
     so the enemy may ban the same hero as you. Allowed, but one team can't
     ban the same hero twice. Everything else: only unused heroes.        */
  function canUse(draft, heroId) {
    const step = currentStep(draft);
    if (step && step.type === "ban" && draft.mode === "rank") {
      return !draft.actions.some(function (a) {
        return a.heroId === heroId && (a.type === "pick" || a.team === step.team);
      });
    }
    return isHeroAvailable(draft, heroId);
  }

  // Returns { bans: [heroId...], picks: [{heroId, lane}...], skippedBans } for "blue" or "red"
  // (skipped bans are not in "bans")
  function getTeam(draft, team) {
    const result = { bans: [], picks: [], skippedBans: 0 };
    draft.actions.forEach(function (a) {
      if (a.team !== team) return;
      if (a.skipped) { result.skippedBans++; return; }   // a ban the team didn't use
      if (a.type === "ban") result.bans.push(a.heroId);
      else result.picks.push({ heroId: a.heroId, lane: a.lane });
    });
    return result;
  }

  // Lanes not yet taken by a team
  function openLanes(draft, team) {
    const taken = getTeam(draft, team).picks.map(function (p) { return p.lane; });
    return LANES.filter(function (lane) { return taken.indexOf(lane) === -1; });
  }

  // Choose the best lane for a new pick: hero's own lane if free, otherwise any free lane
  function chooseLane(hero, freeLanes) {
    for (let i = 0; i < hero.lanes.length; i++) {
      if (freeLanes.indexOf(hero.lanes[i]) !== -1) return hero.lanes[i];
    }
    return freeLanes[0] || null;
  }

  /* Do the current step with the given hero.
     Returns { ok: true } or { ok: false, error: "reason" }            */
  function applyAction(draft, heroId) {
    const step = currentStep(draft);
    const hero = MLBB.heroById[heroId];
    if (!step) return { ok: false, error: "The draft is already complete." };
    if (!hero) return { ok: false, error: "Unknown hero." };
    if (!canUse(draft, heroId)) {
      return { ok: false, error: hero.name + (step.type === "ban" && draft.mode === "rank"
        ? " is already banned by this team." : " is already banned or picked.") };
    }

    const action = { team: step.team, type: step.type, heroId: heroId };
    if (step.type === "pick") {
      action.lane = chooseLane(hero, openLanes(draft, step.team));
    }
    draft.actions.push(action);
    return { ok: true, action: action };
  }

  /* The team on turn does NOT ban (some teams leave a ban unused, or the
     timer ran out). Only allowed on a ban step. Saved as a "skipped" ban.  */
  function skipBan(draft) {
    const step = currentStep(draft);
    if (!step) return { ok: false, error: "The draft is already complete." };
    if (step.type !== "ban") return { ok: false, error: "Only a ban can be skipped." };
    const action = { team: step.team, type: "ban", heroId: null, skipped: true };
    draft.actions.push(action);
    return { ok: true, action: action };
  }

  // Remove the last action. Returns the removed action (or null).
  function undo(draft) {
    return draft.actions.pop() || null;
  }

  /* Move a picked hero to another lane. If a teammate is already in that
     lane, the two heroes swap lanes.                                    */
  function setLane(draft, team, heroId, newLane) {
    const picks = draft.actions.filter(function (a) { return a.team === team && a.type === "pick"; });
    const mover = picks.find(function (a) { return a.heroId === heroId; });
    if (!mover) return;
    const occupant = picks.find(function (a) { return a.lane === newLane; });
    if (occupant) occupant.lane = mover.lane;
    mover.lane = newLane;
  }

  MLBB.draftEngine = {
    createDraft: createDraft,
    currentStep: currentStep,
    isComplete: isComplete,
    stepNumber: stepNumber,
    usedHeroIds: usedHeroIds,
    isHeroAvailable: isHeroAvailable,
    canUse: canUse,
    getTeam: getTeam,
    openLanes: openLanes,
    chooseLane: chooseLane,
    applyAction: applyAction,
    skipBan: skipBan,
    undo: undo,
    setLane: setLane
  };
})();
