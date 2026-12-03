/* =====================================================================
   MY COMFORT HEROES  (js/logic/myComfort.js)
   ---------------------------------------------------------------------
   Heroes the player is good with, from 1 to 3 stars:
     3 = main hero, 2 = comfortable, 1 = can play
   Often a hero you master beats a META hero you rarely play, so the
   recommender adds MLBB.rules.BONUS.comfort points to YOUR team's picks
   and lowers them in YOUR ban suggestions (don't ban your own hero).
   Saved in this browser.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const KEY = "mlbbDraft.myComfort.v1";

  function load() {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || "{}");
      return c && typeof c === "object" ? c : {};
    } catch (e) { return {}; }
  }
  function save(c) { localStorage.setItem(KEY, JSON.stringify(c)); }

  // 0 = not a comfort hero, otherwise 1-3 stars
  function get(heroId) { return Number(load()[heroId]) || 0; }

  function set(heroId, stars) {
    const c = load();
    stars = Number(stars) || 0;
    if (stars < 1 || stars > 3) delete c[heroId];
    else c[heroId] = stars;
    save(c);
  }

  function clear() { save({}); }
  function count() { return Object.keys(load()).length; }

  function starsText(n) { return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n); }

  MLBB.myComfort = { load: load, get: get, set: set, clear: clear, count: count, starsText: starsText };
})();
