/* =====================================================================
   MY TIER LIST  (js/logic/myTiers.js)
   ---------------------------------------------------------------------
   The player's own tier list (S, A, B, C, D) — for example copied from
   a tier list video they trust. Saved in this browser.
   The recommender adds MLBB.rules.BONUS.myTier points for it:
     S +6, A +4, B +2, C 0, D -2   (heroes without a tier: 0)
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const KEY = "mlbbDraft.myTiers.v1";
  const TIERS = ["S", "A", "B", "C", "D"];

  function load() {
    try {
      const t = JSON.parse(localStorage.getItem(KEY) || "{}");
      return t && typeof t === "object" ? t : {};
    } catch (e) { return {}; }
  }
  function save(t) { localStorage.setItem(KEY, JSON.stringify(t)); }

  function get(heroId) { return load()[heroId] || null; }

  function set(heroId, tier) {
    const t = load();
    if (TIERS.indexOf(tier) === -1) delete t[heroId];
    else t[heroId] = tier;
    save(t);
  }

  function clear() { save({}); }

  function count() { return Object.keys(load()).length; }

  /* Start from the tiers calculated from recorded games (main role).
     E and F from the data become D (the player's list only goes to D). */
  function copyFromData() {
    const t = {};
    MLBB.heroes.forEach(function (h) {
      const tier = MLBB.proAnalysis.heroTier(h.id);
      if (tier) t[h.id] = tier === "E" || tier === "F" ? "D" : tier;
    });
    save(t);
  }

  MLBB.myTiers = { TIERS: TIERS, load: load, get: get, set: set, clear: clear, count: count, copyFromData: copyFromData };
})();
