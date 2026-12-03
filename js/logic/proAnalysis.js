/* =====================================================================
   PRO META ANALYSIS  (js/logic/proAnalysis.js)
   ---------------------------------------------------------------------
   Learns from professional games (js/data/proMatches.js) and patches
   (js/data/patches.js):

     1. Every game gets a WEIGHT:
          - recency: weight halves every HALF_LIFE_DAYS days
          - patch:   if a hero was changed in a patch AFTER the game,
                     that game counts less for that hero
                     (buff/nerf x0.5, adjust x0.75, revamp x0.2)
     2. Per hero: pick rate, ban rate, presence (pick+ban), win rate,
        trend (recent presence vs older presence)
     3. Per pair of allies and per hero-vs-hero: pro win rates
     4. META SCORE (0-100) =
          55 x presence (compared to the most-present hero)
        + 30 x win rate   (40% -> 0 ... 60% -> 1)
        + 15 x trend      (falling -> 0, flat -> 0.5, rising -> 1)
        + patch prediction (patches the data hasn't absorbed yet, see
                            NEW_PATCH_DAYS: buff +8, nerf -8, revamp +4, adjust 0)
     5. TIER per role/lane by rank inside that role:
          S top 10% | A next 15% | B 20% | C 20% | D 15% | E 10% | F 10%

   These are ESTIMATES from past pro games — not official tiers.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const SETTINGS = {
    HALF_LIFE_DAYS: 90,
    PATCH_FACTOR: { buff: 0.5, nerf: 0.5, adjust: 0.75, revamp: 0.2 },
    PATCH_PREDICTION: { buff: 8, nerf: -8, revamp: 4, adjust: 0 },
    PRIOR_GAMES: 5,          // smoothing for win rates
    MIN_GAMES: 3,            // weighted games needed before pair/vs data is used
    TREND_DAYS: 60,          // "recent" window for trend
    LOW_DATA_PICKS: 4,       // fewer weighted picks+bans than this = "low data"
    NEW_PATCH_DAYS: 21,      // a patch this close to the last game is "not yet absorbed"
    TIERS: [
      { tier: "S", share: 0.10 }, { tier: "A", share: 0.15 }, { tier: "B", share: 0.20 },
      { tier: "C", share: 0.20 }, { tier: "D", share: 0.15 }, { tier: "E", share: 0.10 },
      { tier: "F", share: 0.10 }
    ]
  };

  const DAY = 86400000;
  function toTime(d) { return new Date(d + "T00:00:00Z").getTime(); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Read the compact game arrays into objects
  function readGames(region) {
    const raw = (MLBB.proData && MLBB.proData.games) || [];
    return raw
      .filter(function (g) { return !region || region === "ALL" || g[1] === region; })
      .map(function (g) {
        return { date: g[0], time: toTime(g[0]), region: g[1], t1: g[2], t2: g[3], b1: g[4], b2: g[5], winner: g[6], side1: g[7], length: g[8] };
      });
  }

  /* For each hero: list of { time, type } of patch changes            */
  function heroChangeList() {
    const list = {};
    (MLBB.patches || []).forEach(function (p) {
      Object.keys(p.changes).forEach(function (id) {
        (list[id] = list[id] || []).push({ time: toTime(p.release), type: p.changes[id], patch: p.name });
      });
    });
    return list;
  }

  // How much a game still counts for one hero after later patches
  function patchDiscount(changes, gameTime) {
    let f = 1;
    (changes || []).forEach(function (c) {
      if (c.time > gameTime) f *= SETTINGS.PATCH_FACTOR[c.type] || 1;
    });
    return f;
  }

  const cache = {};

  /* Main function: compute all statistics for a region ("ALL" = every region) */
  function compute(region) {
    region = region || "ALL";
    if (cache[region]) return cache[region];

    const games = readGames(region);
    const result = {
      region: region, games: games.length, heroes: {}, pair: {}, vs: {},
      firstDate: null, lastDate: null, latestPatch: null, newPatches: []
    };
    if (!games.length) { cache[region] = result; return result; }

    const times = games.map(function (g) { return g.time; });
    const lastTime = Math.max.apply(null, times);
    result.firstDate = new Date(Math.min.apply(null, times)).toISOString().slice(0, 10);
    result.lastDate = new Date(lastTime).toISOString().slice(0, 10);
    const changes = heroChangeList();

    // Patches the data hasn't absorbed yet: released after the last game,
    // or less than NEW_PATCH_DAYS before it (too few games on that patch)
    const patches = MLBB.patches || [];
    result.latestPatch = patches[patches.length - 1] || null;
    result.newPatches = patches.filter(function (p) {
      return toTime(p.release) > lastTime - SETTINGS.NEW_PATCH_DAYS * DAY;
    });

    // Recency weight of every game
    games.forEach(function (g) {
      g.weight = Math.pow(0.5, ((lastTime - g.time) / DAY) / SETTINGS.HALF_LIFE_DAYS);
      g.recent = (lastTime - g.time) / DAY <= SETTINGS.TREND_DAYS;
    });

    // ---- per hero ----
    MLBB.heroes.forEach(function (h) {
      const ch = changes[h.id];
      let G = 0, picks = 0, wins = 0, bans = 0, rawPicks = 0, rawBans = 0;
      let recentG = 0, recentP = 0, oldG = 0, oldP = 0;
      games.forEach(function (g) {
        const w = g.weight * patchDiscount(ch, g.time);
        G += w;
        const in1 = g.t1.indexOf(h.id) !== -1, in2 = g.t2.indexOf(h.id) !== -1;
        const banned = g.b1.indexOf(h.id) !== -1 || g.b2.indexOf(h.id) !== -1;
        if (in1 || in2) {
          picks += w; rawPicks++;
          if ((in1 && g.winner === 1) || (in2 && g.winner === 2)) wins += w;
        }
        if (banned) { bans += w; rawBans++; }
        const present = in1 || in2 || banned ? 1 : 0;
        if (g.recent) { recentG++; recentP += present; } else { oldG++; oldP += present; }
      });
      result.heroes[h.id] = {
        heroId: h.id,
        pickRate: G ? picks / G : 0,
        banRate: G ? bans / G : 0,
        presence: G ? (picks + bans) / G : 0,
        winRate: (wins + SETTINGS.PRIOR_GAMES * 0.5) / (picks + SETTINGS.PRIOR_GAMES),
        rawPicks: rawPicks, rawBans: rawBans,
        weightedPicks: picks, weightedBans: bans,
        trend: (recentG ? recentP / recentG : 0) - (oldG ? oldP / oldG : 0),
        lowData: picks + bans < SETTINGS.LOW_DATA_PICKS
      };
    });

    // ---- pairs (allies) and matchups (vs) ----
    function add(table, key, w, won) {
      const s = table[key] || (table[key] = { games: 0, wins: 0 });
      s.games += w;
      if (won) s.wins += w;
    }
    games.forEach(function (g) {
      [[g.t1, g.t2, g.winner === 1], [g.t2, g.t1, g.winner === 2]].forEach(function (side) {
        const mine = side[0], theirs = side[1], won = side[2];
        mine.forEach(function (a, i) {
          mine.forEach(function (b, j) { if (j > i) add(result.pair, Math.min(a, b) + "-" + Math.max(a, b), g.weight, won); });
          theirs.forEach(function (b) { add(result.vs, a + ">" + b, g.weight, won); });
        });
      });
    });

    // ---- META score ----
    let maxPresence = 0;
    Object.values(result.heroes).forEach(function (s) { maxPresence = Math.max(maxPresence, s.presence); });
    const newChanges = {};
    result.newPatches.forEach(function (p) {
      Object.keys(p.changes).forEach(function (id) { newChanges[id] = { type: p.changes[id], patch: p.name }; });
    });

    Object.values(result.heroes).forEach(function (s) {
      const presenceN = maxPresence ? s.presence / maxPresence : 0;
      const winN = clamp((s.winRate - 0.40) / 0.20, 0, 1);
      const trendN = clamp(0.5 + s.trend * 2.5, 0, 1);
      const change = newChanges[s.heroId];
      s.patchChange = change || null;
      s.patchPoints = change ? SETTINGS.PATCH_PREDICTION[change.type] || 0 : 0;
      s.parts = { presence: 55 * presenceN, winRate: 30 * winN, trend: 15 * trendN, patch: s.patchPoints };
      s.metaScore = Math.round(clamp(s.parts.presence + s.parts.winRate + s.parts.trend + s.parts.patch, 0, 100));
    });

    cache[region] = result;
    return result;
  }

  /* Tier list grouped by role or lane.
     groupBy: "role" | "lane"  -> { Tank: [ {heroId, tier, metaScore...} ], ... } */
  const tierCache = {};
  function tierList(region, groupBy) {
    const cacheKey = (region || "ALL") + "|" + groupBy;
    if (tierCache[cacheKey]) return tierCache[cacheKey];
    const stats = compute(region);
    const groups = groupBy === "lane" ? MLBB.LANES : MLBB.ROLES;
    const out = {};
    groups.forEach(function (group) {
      const members = MLBB.heroes
        .filter(function (h) { return groupBy === "lane" ? h.lanes.indexOf(group) !== -1 : h.roles.indexOf(group) !== -1; })
        .map(function (h) { return stats.heroes[h.id]; })
        .filter(Boolean)
        .sort(function (a, b) { return b.metaScore - a.metaScore; });

      let start = 0;
      out[group] = SETTINGS.TIERS.map(function (t, i) {
        const isLast = i === SETTINGS.TIERS.length - 1;
        const count = isLast ? members.length - start : Math.round(members.length * t.share);
        const heroes = members.slice(start, start + count);
        start += count;
        return { tier: t.tier, heroes: heroes };
      });
    });
    tierCache[cacheKey] = out;
    return out;
  }

  // Tier of one hero in its main role (first role)
  function heroTier(heroId, region) {
    const h = MLBB.heroById[heroId];
    const list = tierList(region, "role")[h.roles[0]];
    for (let i = 0; i < list.length; i++) {
      if (list[i].heroes.some(function (s) { return s.heroId === heroId; })) return list[i].tier;
    }
    return null;
  }

  function smoothed(s) {
    if (!s || s.games < SETTINGS.MIN_GAMES) return null;
    return {
      games: s.games, wins: s.wins,
      rate: (s.wins + SETTINGS.PRIOR_GAMES * 0.5) / (s.games + SETTINGS.PRIOR_GAMES),
      confidence: s.games / (s.games + SETTINGS.PRIOR_GAMES)
    };
  }
  function pair(a, b, region) { return smoothed(compute(region).pair[Math.min(a, b) + "-" + Math.max(a, b)]); }
  function vs(a, b, region) { return smoothed(compute(region).vs[a + ">" + b]); }

  function hasData() { return !!(MLBB.proData && MLBB.proData.games && MLBB.proData.games.length); }

  MLBB.proAnalysis = {
    SETTINGS: SETTINGS,
    hasData: hasData,
    compute: compute,
    tierList: tierList,
    heroTier: heroTier,
    pair: pair,
    vs: vs
  };
})();
