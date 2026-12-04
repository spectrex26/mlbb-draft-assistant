/* =====================================================================
   MY TIER LIST  (js/logic/myTiers.js)
   ---------------------------------------------------------------------
   The player's own tier list (S, A, B, C, D, E, F), sorted by dragging
   heroes in the My Heroes tab (e.g. from a tier list video).

   One tier list PER LANE, because a hero can be strong in one lane and
   weak in another (e.g. Fredrinn: Jungle A, Roam D). Saved in this browser:
     { "Jungle": { "<heroId>": "A", ... }, "Roam": { ... }, ... }

   The recommender adds MLBB.rules.BONUS.myTier points:
     S +6, A +4, B +2, C 0, D -2, E -3, F -4   (no tier: 0)
   using the BEST tier the hero has in a lane that is still open for the team.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const KEY = "mlbbDraft.myTiers.v2";
  const OLD_KEY = "mlbbDraft.myTiers.v1";   // before: one tier per hero
  const TIERS = ["S", "A", "B", "C", "D", "E", "F"];

  function mainLane(heroId) {
    const h = MLBB.heroById && MLBB.heroById[heroId];
    return h ? h.lanes[0] : null;
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const t = JSON.parse(raw);
        if (t && typeof t === "object") return t;
      }
      // First time: move the old one-tier-per-hero list to each hero's main lane
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || "{}");
      const t = {};
      Object.keys(old || {}).forEach(function (id) {
        const lane = mainLane(id);
        if (lane && TIERS.indexOf(old[id]) !== -1) { (t[lane] = t[lane] || {})[id] = old[id]; }
      });
      return t;
    } catch (e) { return {}; }
  }
  function save(t) { localStorage.setItem(KEY, JSON.stringify(t)); }

  // Tiers of one lane: { heroId: tier }
  function forLane(lane) { return load()[lane] || {}; }

  // Tier of a hero in a lane (lane left out = the hero's main lane)
  function get(heroId, lane) {
    return forLane(lane || mainLane(heroId))[heroId] || null;
  }

  // Every lane the hero has a tier in: { "Jungle": "A", "Roam": "D" }
  function allFor(heroId) {
    const t = load(), out = {};
    Object.keys(t).forEach(function (lane) { if (t[lane][heroId]) out[lane] = t[lane][heroId]; });
    return out;
  }

  // Best tier among the given lanes: { lane, tier } or null
  function best(heroId, lanes) {
    let found = null;
    (lanes || []).forEach(function (lane) {
      const tier = get(heroId, lane);
      if (tier && (!found || TIERS.indexOf(tier) < TIERS.indexOf(found.tier))) found = { lane: lane, tier: tier };
    });
    return found;
  }

  function set(heroId, tier, lane) {
    lane = lane || mainLane(heroId);
    if (!lane) return;
    const t = load();
    t[lane] = t[lane] || {};
    if (TIERS.indexOf(tier) === -1) delete t[lane][heroId];
    else t[lane][heroId] = tier;
    save(t);
  }

  // Clear one lane, or everything when no lane is given
  function clear(lane) {
    if (!lane) { save({}); return; }
    const t = load();
    delete t[lane];
    save(t);
  }

  // How many heroes are ranked (in one lane, or in all lanes together)
  function count(lane) {
    const t = load();
    return (lane ? [lane] : Object.keys(t)).reduce(function (n, l) { return n + Object.keys(t[l] || {}).length; }, 0);
  }

  // Start one lane from the META tier list of that lane (recorded games)
  function copyFromData(lane) {
    const t = load(), out = {};
    (MLBB.proAnalysis.tierList("lane")[lane] || []).forEach(function (row) {
      row.heroes.forEach(function (s) { out[s.heroId] = row.tier; });
    });
    t[lane] = out;
    save(t);
  }

  MLBB.myTiers = {
    TIERS: TIERS, load: load, forLane: forLane, get: get, allFor: allFor, best: best,
    set: set, clear: clear, count: count, copyFromData: copyFromData
  };
})();
