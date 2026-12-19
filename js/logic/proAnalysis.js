/* =====================================================================
   PATTERN ENGINE  (js/logic/proAnalysis.js)
   ---------------------------------------------------------------------
   Learns from recorded games, all combined (no region split), but ONLY
   games played in the latest LATEST_PATCHES patches (older META ignored):
     - professional games  (js/data/proMatches.js: latest MPL season of every
       region + the latest international event)
     - your own logged matches (saved with the "Who won?" pop-up after a draft), each counts as
       USER_GAME_WEIGHT pro games because it is your real rank data

   What it learns:
     1. META per hero: pick rate, ban rate, presence (pick+ban), win rate,
        trend, and a 0-100 META score
     2. WINNING COMBOS: pairs and trios of heroes on the SAME team and how
        often that team won  ("Estes + Fredrinn + Kimmy won 9 of 11")
     3. ANSWERS: hero A against hero B on the enemy team, who won
        ("when Hirara is picked, enemies answer with Aulus / Nolan")

   Weights of a game:
     - recency: weight halves every HALF_LIFE_DAYS days
     - patch:   if a hero was changed in a patch AFTER the game, that game
                counts less for that hero (buff/nerf x0.5, adjust x0.75,
                revamp x0.2)

   META SCORE (0-100) =
        55 x presence (compared to the most-present hero)
      + 30 x win rate   (40% -> 0 ... 60% -> 1)
      + 15 x trend      (falling -> 0, flat -> 0.5, rising -> 1)
      + patch prediction for patches the data hasn't absorbed yet
        (small first guess: buff +4, nerf -4, revamp 0; it fades with every game
        played after the patch and is gone after PATCH_FADE_GAMES games)

   TIER per role/lane by rank inside that role:
      S top 10% | A next 15% | B 20% | C 20% | D 15% | E 10% | F 10%

   Win rates are SMOOTHED: PRIOR_GAMES imaginary games at 50% are added,
   so a combo that won 2 of 2 is not treated as "100%".
   All of this is an ESTIMATE from past games — not official.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const SETTINGS = {
    HALF_LIFE_DAYS: 90,
    PATCH_FACTOR: { buff: 0.5, nerf: 0.5, adjust: 0.75, revamp: 0.2 },
    PATCH_PREDICTION: { buff: 4, nerf: -4, revamp: 0, adjust: 0 },  // small first guess only
    PATCH_FADE_GAMES: 15,    // ...gone after the hero has 15 games since the patch (data decides)
    LATEST_PATCHES: 5,       // only use games played in the latest 5 patches (older META is ignored)
    COUNT_HOTFIXES: false,   // false: "2.2.16a"-style hotfixes don't count as a separate patch
    USER_GAME_WEIGHT: 2,     // one logged user match counts like 2 pro games
    TEAM_GAME_WEIGHT: 3,     // Team Mode: one team training match counts like 3 pro games
    PRIOR_GAMES: 5,          // smoothing for win rates
    MIN_PAIR_GAMES: 6,       // a pair needs this many real games to count as a pattern
    MIN_TRIO_GAMES: 4,       // a trio needs this many real games
    MIN_VS_GAMES: 6,         // hero-vs-hero needs this many real games
    TREND_DAYS: 60,
    LOW_DATA_PICKS: 4,
    NEW_PATCH_DAYS: 21,
    TIERS: [
      { tier: "S", share: 0.10 }, { tier: "A", share: 0.15 }, { tier: "B", share: 0.20 },
      { tier: "C", share: 0.20 }, { tier: "D", share: 0.15 }, { tier: "E", share: 0.10 },
      { tier: "F", share: 0.10 }
    ]
  };

  const DAY = 86400000;
  function toTime(d) { return new Date(String(d).slice(0, 10) + "T00:00:00Z").getTime(); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function key2(a, b) { return a < b ? a + "-" + b : b + "-" + a; }
  function key3(a, b, c) { return [a, b, c].sort(function (x, y) { return x - y; }).join("-"); }

  /* ---------- 0. Data window: the latest N patches ----------
     Returns { fromPatch, toPatch, fromTime } or null if there are no patches. */
  function patchWindow() {
    const all = (MLBB.patches || []).slice().sort(function (a, b) { return a.release < b.release ? -1 : 1; });
    const counted = SETTINGS.COUNT_HOTFIXES ? all : all.filter(function (p) { return !/[a-z]$/i.test(p.name); });
    if (!counted.length) return null;
    const recent = counted.slice(-SETTINGS.LATEST_PATCHES);
    return {
      fromPatch: recent[0].name, toPatch: recent[recent.length - 1].name, count: recent.length,
      fromDate: recent[0].release, fromTime: toTime(recent[0].release)
    };
  }

  /* ---------- 0b. Rank scope ----------
     In RANK mode only logged matches of the SAME rank tier are used
     (Epic draft -> Epic matches only; never all ranks mixed). The app tells
     us its current mode + tier with setScope(). Other modes: unchanged. */
  let scopeFn = function () { return null; };
  function setScope(fn) { scopeFn = typeof fn === "function" ? fn : function () { return null; }; reset(); }
  function currentScope() {
    const s = scopeFn();
    return s && s.mode === "rank" && s.tier ? { mode: "rank", tier: s.tier } : null;
  }
  function scopeKey() { const s = currentScope(); return s ? "rank:" + s.tier : "all"; }
  // Does this logged match belong to the current scope? (matches without a tier never count in rank mode)
  function inScope(m, scope) {
    if (scope === undefined) scope = currentScope();
    return !scope || (!!m && m.mode === "rank" && m.tier === scope.tier);
  }

  /* ---------- 1. All games, pro + user, in one format ---------- */
  function readGames() {
    const games = [];
    // Team Mode: ONLY this team's matches (x TEAM_GAME_WEIGHT), no public/personal ones.
    // Normal mode: personal/public matches (x USER_GAME_WEIGHT), never any team's matches.
    const team = MLBB.team ? MLBB.team.current() : null;
    // A team that chose "Our matches only" gets NO pro games: everything comes from its own scrims.
    const usePro = !team || team.usePro !== false;
    if (usePro) {
      ((MLBB.proData && MLBB.proData.games) || []).forEach(function (g) {
        games.push({ time: toTime(g[0]), source: "pro", t1: g[2], t2: g[3], b1: g[4], b2: g[5], winner: g[6], factor: 1 });
      });
    }
    // This device's matches + matches downloaded from the cloud (same id = same match, counted once)
    const local = MLBB.matchHistory ? MLBB.matchHistory.loadMatches() : [];
    const cloud = MLBB.cloud ? MLBB.cloud.cachedMatches() : [];
    const seen = {};
    const scope = currentScope();
    const userMatches = local.concat(cloud).filter(function (m) {
      if (!m || !m.id || seen[m.id]) return false;
      seen[m.id] = true;
      return true;
    });
    userMatches.forEach(function (m) {
      if (!m.blue || !m.red || !m.date) return;
      if (team ? m.team !== team.code : !!m.team) return;
      if (!inScope(m, scope)) return;   // rank mode: only matches of the same rank tier
      const ids = function (list) { return (list || []).map(function (p) { return typeof p === "object" ? p.heroId : p; }); };
      games.push({
        time: toTime(m.date), source: team ? "team" : "user",
        t1: ids(m.blue.picks), t2: ids(m.red.picks), b1: ids(m.blue.bans), b2: ids(m.red.bans),
        winner: m.winner === "blue" ? 1 : 2, factor: team ? SETTINGS.TEAM_GAME_WEIGHT : SETTINGS.USER_GAME_WEIGHT
      });
    });
    const win = patchWindow();
    return games.filter(function (g) {
      return g.t1.length === 5 && g.t2.length === 5 && (!win || g.time >= win.fromTime);
    });
  }

  function heroChangeList() {
    const list = {};
    (MLBB.patches || []).forEach(function (p) {
      Object.keys(p.changes).forEach(function (id) {
        (list[id] = list[id] || []).push({ time: toTime(p.release), type: p.changes[id], patch: p.name });
      });
    });
    return list;
  }

  function patchDiscount(changes, gameTime) {
    let f = 1;
    (changes || []).forEach(function (c) { if (c.time > gameTime) f *= SETTINGS.PATCH_FACTOR[c.type] || 1; });
    return f;
  }

  function smooth(s) {
    return {
      n: s.n, games: s.games, wins: s.wins,
      rate: (s.wins + SETTINGS.PRIOR_GAMES * 0.5) / (s.games + SETTINGS.PRIOR_GAMES),
      rawRate: s.games ? s.wins / s.games : 0,
      confidence: s.games / (s.games + SETTINGS.PRIOR_GAMES)
    };
  }

  /* ---------- 2. Compute everything once (cached) ---------- */
  let cache = null, cacheScope = "";
  function reset() { cache = null; tierCache = {}; }

  function compute() {
    if (cache && cacheScope !== scopeKey()) reset();   // rank tier changed -> recompute
    if (cache) return cache;
    cacheScope = scopeKey();
    const games = readGames();
    const result = {
      games: games.length, scope: currentScope(), proGames: 0, userGames: 0, teamGames: 0, window: patchWindow(),
      team: MLBB.team ? MLBB.team.current() : null,
      teamOnly: !!(MLBB.team && MLBB.team.current() && !MLBB.team.usesPro()),   // "Our matches only": no pro games
      heroes: {}, pair: {}, trio: {}, vs: {}, banPick: null, pickSlot: {},
      firstDate: null, lastDate: null, latestPatch: null, newPatches: []
    };
    cache = result;
    if (!games.length) return result;

    games.forEach(function (g) {
      if (g.source === "pro") result.proGames++;
      else if (g.source === "team") result.teamGames++;
      else result.userGames++;
    });
    const times = games.map(function (g) { return g.time; });
    const lastTime = Math.max.apply(null, times);
    result.firstDate = new Date(Math.min.apply(null, times)).toISOString().slice(0, 10);
    result.lastDate = new Date(lastTime).toISOString().slice(0, 10);

    const patches = MLBB.patches || [];
    result.latestPatch = patches[patches.length - 1] || null;
    result.newPatches = patches.filter(function (p) { return toTime(p.release) > lastTime - SETTINGS.NEW_PATCH_DAYS * DAY; });
    const changes = heroChangeList();

    games.forEach(function (g) {
      const ageDays = Math.max(0, (lastTime - g.time) / DAY);
      g.weight = Math.pow(0.5, ageDays / SETTINGS.HALF_LIFE_DAYS) * g.factor;
      g.recent = ageDays <= SETTINGS.TREND_DAYS;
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
        trend: (recentG ? recentP / recentG : 0) - (oldG ? oldP / oldG : 0),
        lowData: picks + bans < SETTINGS.LOW_DATA_PICKS
      };
    });

    // ---- combos (same team) and answers (vs enemy) ----
    function add(table, key, w, won) {
      const s = table[key] || (table[key] = { n: 0, games: 0, wins: 0 });
      s.n++; s.games += w;
      if (won) s.wins += w;
    }
    games.forEach(function (g) {
      [[g.t1, g.t2, g.winner === 1], [g.t2, g.t1, g.winner === 2]].forEach(function (side) {
        const mine = side[0], theirs = side[1], won = side[2];
        for (let i = 0; i < 5; i++) {
          for (let j = i + 1; j < 5; j++) {
            add(result.pair, key2(mine[i], mine[j]), g.weight, won);
            for (let k = j + 1; k < 5; k++) add(result.trio, key3(mine[i], mine[j], mine[k]), g.weight, won);
          }
          theirs.forEach(function (b) { add(result.vs, mine[i] + ">" + b, g.weight, won); });
        }
      });
    });

    // ---- bans -> picks of the SAME team ----
    // A team often bans the heroes that counter what it wants to pick
    // (e.g. bans Khufra, then picks Fanny). Counted per team per game.
    result.banPick = { sides: 0, picks: {}, bans: {}, both: {} };
    const BP = result.banPick;
    games.forEach(function (g) {
      [[g.t1, g.b1], [g.t2, g.b2]].forEach(function (side) {
        BP.sides += g.weight;
        side[0].forEach(function (p) { BP.picks[p] = (BP.picks[p] || 0) + g.weight; });
        side[1].forEach(function (b) {
          BP.bans[b] = (BP.bans[b] || 0) + g.weight;
          side[0].forEach(function (p) {
            const s = BP.both[b + ">" + p] || (BP.both[b + ">" + p] = { n: 0, w: 0 });
            s.n++; s.w += g.weight;
          });
        });
      });
    });

    // ---- pick ORDER (only player-saved matches keep it; pro data is stored by lane) ----
    // slot 1 = the team's first pick ... 5 = last pick
    result.pickSlot = {};
    games.forEach(function (g) {
      if (g.source === "pro") return;
      [g.t1, g.t2].forEach(function (team) {
        team.forEach(function (id, i) {
          const s = result.pickSlot[id] || (result.pickSlot[id] = { n: 0, sum: 0 });
          s.n++; s.sum += i + 1;
        });
      });
    });

    // ---- META score ----
    let maxPresence = 0;
    Object.values(result.heroes).forEach(function (s) { maxPresence = Math.max(maxPresence, s.presence); });
    /* Patch guess that LEARNS: right after a buff/nerf the hero gets a small
       guess (PATCH_PREDICTION). Every game played with the hero after that
       patch makes the guess smaller; after PATCH_FADE_GAMES games it is gone
       and the score comes only from real post-patch data (pick, ban, win).
       So a buff that nobody picks does NOT push the hero up.              */
    const latestChange = {};
    patches.forEach(function (p) {            // oldest -> newest, so the newest change wins
      Object.keys(p.changes).forEach(function (id) {
        latestChange[id] = { type: p.changes[id], patch: p.name, time: toTime(p.release) };
      });
    });
    Object.values(result.heroes).forEach(function (s) {
      const presenceN = maxPresence ? s.presence / maxPresence : 0;
      const winN = clamp((s.winRate - 0.40) / 0.20, 0, 1);
      const trendN = clamp(0.5 + s.trend * 2.5, 0, 1);
      const change = latestChange[s.heroId];
      s.patchChange = null;
      s.patchPoints = 0;
      if (change && (!result.window || change.time >= result.window.fromTime)) {
        // real games with this hero (picked) since that patch
        const after = games.filter(function (g) {
          return g.time >= change.time && (g.t1.indexOf(s.heroId) !== -1 || g.t2.indexOf(s.heroId) !== -1);
        }).length;
        const fade = Math.max(0, 1 - after / SETTINGS.PATCH_FADE_GAMES);
        s.patchChange = { type: change.type, patch: change.patch, gamesSince: after, fade: fade };
        s.patchPoints = Math.round((SETTINGS.PATCH_PREDICTION[change.type] || 0) * fade * 10) / 10;
      }
      s.metaScore = Math.round(clamp(55 * presenceN + 30 * winN + 15 * trendN + s.patchPoints, 0, 100));
    });

    return result;
  }

  /* ---------- 3. Tier lists ---------- */
  let tierCache = {};
  function tierList(groupBy) {
    if (cache && cacheScope !== scopeKey()) reset();
    if (tierCache[groupBy]) return tierCache[groupBy];
    const stats = compute();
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
        const count = i === SETTINGS.TIERS.length - 1 ? members.length - start : Math.round(members.length * t.share);
        const heroes = members.slice(start, start + count);
        start += count;
        return { tier: t.tier, heroes: heroes };
      });
    });
    tierCache[groupBy] = out;
    return out;
  }

  function heroTier(heroId) {
    const h = MLBB.heroById[heroId];
    const list = tierList("role")[h.roles[0]];
    for (let i = 0; i < list.length; i++) {
      if (list[i].heroes.some(function (s) { return s.heroId === heroId; })) return list[i].tier;
    }
    return null;
  }

  /* ---------- 4. Look-ups used by the recommender ---------- */
  function lookup(table, key, min) {
    const s = compute()[table][key];
    return s && s.n >= min ? smooth(s) : null;
  }
  function pair(a, b) { return lookup("pair", key2(a, b), SETTINGS.MIN_PAIR_GAMES); }
  function trio(a, b, c) { return lookup("trio", key3(a, b, c), SETTINGS.MIN_TRIO_GAMES); }
  function vs(a, b) { return lookup("vs", a + ">" + b, SETTINGS.MIN_VS_GAMES); }

  /* Every pair/trio that `heroId` would form with `teamIds` (heroes on the
     same team), with enough data. Sorted best win rate first.           */
  function combosWith(heroId, teamIds) {
    const out = [];
    teamIds.forEach(function (a, i) {
      const p = pair(heroId, a);
      if (p) out.push({ heroes: [heroId, a], stats: p });
      teamIds.forEach(function (b, j) {
        if (j <= i) return;
        const t = trio(heroId, a, b);
        if (t) out.push({ heroes: [heroId, a, b], stats: t });
      });
    });
    return out.sort(function (x, y) { return y.stats.rate - x.stats.rate; });
  }

  // Top winning pairs / trios overall (for the META tab)
  function topCombos(kind, limit) {
    const table = compute()[kind];
    const min = kind === "trio" ? SETTINGS.MIN_TRIO_GAMES : SETTINGS.MIN_PAIR_GAMES;
    return Object.keys(table)
      .filter(function (k) { return table[k].n >= min; })
      .map(function (k) { return { heroes: k.split("-").map(Number), stats: smooth(table[k]) }; })
      .sort(function (a, b) { return b.stats.rate - a.stats.rate || b.stats.n - a.stats.n; })
      .slice(0, limit);
  }

  // Best partners of a hero, and how enemies answer it (for hero details)
  function partners(heroId, limit) {
    return MLBB.heroes.filter(function (h) { return h.id !== heroId; })
      .map(function (h) { return { heroId: h.id, stats: pair(heroId, h.id) }; })
      .filter(function (x) { return x.stats; })
      .sort(function (a, b) { return b.stats.rawRate - a.stats.rawRate || b.stats.n - a.stats.n; }) // order = the % shown
      .slice(0, limit);
  }
  /* answers(X): heroes picked AGAINST X, most common first, with how often
     that answer won.  stats.rate here = win rate of the ANSWERING hero.  */
  function answers(heroId, limit) {
    return MLBB.heroes.filter(function (h) { return h.id !== heroId; })
      .map(function (h) { return { heroId: h.id, stats: vs(h.id, heroId) }; })
      .filter(function (x) { return x.stats; })
      .sort(function (a, b) { return b.stats.n - a.stats.n; })
      .slice(0, limit);
  }

  // Heroes that `heroId` usually BEATS (its win % against them > 50%), best first
  function strongAgainst(heroId, limit) {
    return MLBB.heroes.filter(function (h) { return h.id !== heroId; })
      .map(function (h) { return { heroId: h.id, stats: vs(heroId, h.id) }; })
      .filter(function (x) { return x.stats && x.stats.rate > 0.5; })
      .sort(function (a, b) { return b.stats.rawRate - a.stats.rawRate || b.stats.n - a.stats.n; }) // order = the % shown
      .slice(0, limit);
  }

  // Heroes that usually BEAT `heroId` (their win % against it > 50%), best first
  function counteredBy(heroId, limit) {
    return MLBB.heroes.filter(function (h) { return h.id !== heroId; })
      .map(function (h) { return { heroId: h.id, stats: vs(h.id, heroId) }; })
      .filter(function (x) { return x.stats && x.stats.rate > 0.5; })
      .sort(function (a, b) { return b.stats.rawRate - a.stats.rawRate || b.stats.n - a.stats.n; }) // order = the % shown
      .slice(0, limit);
  }

  /* After a team bans banId, how much more often does that same team pick
     pickId?  lift 1 = no link, 2 = twice as often. Smoothed (K imaginary
     sides at the normal pick rate) so a few games can't fool it.
     Returns { lift, n } or null when there is no data.                  */
  function banLift(banId, pickId) {
    const BP = compute().banPick;
    if (!BP || !BP.sides || !BP.bans[banId] || !BP.picks[pickId]) return null;
    const K = 8;
    const p = BP.picks[pickId] / BP.sides;
    const both = BP.both[banId + ">" + pickId] || { n: 0, w: 0 };
    const rate = (both.w + K * p) / (BP.bans[banId] + K);
    return { lift: rate / p, n: both.n };
  }

  // Average pick slot (1 = first pick ... 5 = last) from player-saved matches
  function pickOrder(heroId) {
    const s = compute().pickSlot[heroId];
    return s ? { avg: s.sum / s.n, n: s.n } : null;
  }

  function hasData() { return compute().games > 0; }

  MLBB.proAnalysis = {
    SETTINGS: SETTINGS,
    hasData: hasData,
    compute: compute,
    reset: reset,
    patchWindow: patchWindow,
    tierList: tierList,
    setScope: setScope,
    currentScope: currentScope,
    inScope: inScope,
    heroTier: heroTier,
    pair: pair,
    trio: trio,
    vs: vs,
    combosWith: combosWith,
    topCombos: topCombos,
    partners: partners,
    answers: answers,
    strongAgainst: strongAgainst,
    counteredBy: counteredBy,
    banLift: banLift,
    pickOrder: pickOrder
  };
})();
