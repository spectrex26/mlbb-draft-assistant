/* =====================================================================
   MATCH HISTORY & LEARNING  (js/logic/matchHistory.js)
   ---------------------------------------------------------------------
   Saves finished matches in the browser (localStorage) and turns them
   into statistics the recommendation engine can learn from:
     - hero win rate             (is this hero winning?)
     - pair win rate  (allies)   (do these two heroes win together?)
     - matchup win rate (enemies)(does hero A beat hero B?)

   One saved match looks like:
   {
     id: "m_1733200000000",
     date: "2026-12-03",
     mode: "rank", tier: "mythic",
     blue: { picks: [{heroId, lane}], bans: [heroId] },
     red:  { picks: [...], bans: [...] },
     winner: "blue",
     durationMin: 14, blueKills: 18, redKills: 9,
     mvpHeroId: 50, patch: "", notes: ""
   }
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const STORAGE_KEY = "mlbbDraft.matches.v1";
  const L = MLBB.rules.LEARNING;

  // ---------- saving & loading ----------
  function loadMatches() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveMatches(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  // Check a match has the information we need. Returns "" if OK, otherwise the problem.
  function validateMatch(m) {
    if (!m || typeof m !== "object") return "Not a match object.";
    if (m.winner !== "blue" && m.winner !== "red") return "Winner must be blue or red.";
    for (const side of ["blue", "red"]) {
      const team = m[side];
      if (!team || !Array.isArray(team.picks) || team.picks.length !== 5) return side + " team needs 5 picks.";
      for (const p of team.picks) {
        if (!MLBB.heroById[p.heroId]) return "Unknown hero id " + p.heroId + ".";
      }
    }
    return "";
  }

  function addMatch(match) {
    const problem = validateMatch(match);
    if (problem) return { ok: false, error: problem };
    // Time + random part, so ids from different devices never clash in the cloud
    match.id = match.id || "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const list = loadMatches();
    list.push(match);
    saveMatches(list);
    return { ok: true, match: match };
  }

  // Mark a match as uploaded to the cloud (or refused, with the reason)
  function markSynced(id, refusedReason) {
    const list = loadMatches();
    list.forEach(function (m) {
      if (m.id !== id) return;
      m.synced = true;
      if (refusedReason) m.syncError = refusedReason;
    });
    saveMatches(list);
  }

  function deleteMatch(id) {
    saveMatches(loadMatches().filter(function (m) { return m.id !== id; }));
  }

  function clearAll() {
    saveMatches([]);
  }

  function exportJSON() {
    return JSON.stringify({ app: "mlbb-draft-assistant", version: 1, matches: loadMatches() }, null, 2);
  }

  // Merge matches from an exported file. Skips duplicates and invalid entries.
  function importJSON(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return { ok: false, error: "File is not valid JSON." }; }
    const incoming = Array.isArray(data) ? data : data && data.matches;
    if (!Array.isArray(incoming)) return { ok: false, error: "No matches found in file." };

    const list = loadMatches();
    const existing = new Set(list.map(function (m) { return m.id; }));
    let added = 0, skipped = 0;
    incoming.forEach(function (m) {
      if (validateMatch(m) || existing.has(m.id)) { skipped++; return; }
      if (!m.id) m.id = "m_" + Date.now() + "_" + added;
      list.push(m);
      existing.add(m.id);
      added++;
    });
    saveMatches(list);
    return { ok: true, added: added, skipped: skipped };
  }

  // ---------- learning ----------
  // Smoothed win rate: adds PRIOR_GAMES imaginary games at 50%
  function smooth(wins, games) {
    return {
      games: games,
      wins: wins,
      rate: (wins + L.PRIOR_GAMES * 0.5) / (games + L.PRIOR_GAMES),
      rawRate: games ? wins / games : 0,
      confidence: games / (games + L.PRIOR_GAMES),
      enough: games >= L.MIN_GAMES
    };
  }

  function pairKey(a, b) { return a < b ? a + "-" + b : b + "-" + a; }

  /* Builds the "learned" object used by the recommender.               */
  function buildLearned(matches) {
    const hero = {}, pair = {}, vs = {};

    function add(table, key, won) {
      if (!table[key]) table[key] = { games: 0, wins: 0 };
      table[key].games++;
      if (won) table[key].wins++;
    }

    matches.forEach(function (m) {
      ["blue", "red"].forEach(function (side) {
        const other = side === "blue" ? "red" : "blue";
        const won = m.winner === side;
        const mine = m[side].picks.map(function (p) { return p.heroId; });
        const theirs = m[other].picks.map(function (p) { return p.heroId; });

        mine.forEach(function (a, i) {
          add(hero, a, won);
          mine.forEach(function (b, j) { if (j > i) add(pair, pairKey(a, b), won); });
          theirs.forEach(function (b) { add(vs, a + ">" + b, won); });
        });
      });
    });

    function lookup(table, key) {
      const s = table[key];
      return s ? smooth(s.wins, s.games) : smooth(0, 0);
    }

    return {
      totalMatches: matches.length,
      hero: function (id) { return lookup(hero, id); },
      pair: function (a, b) { return lookup(pair, pairKey(a, b)); },
      vs: function (a, b) { return lookup(vs, a + ">" + b); },
      // Heroes with enough games, best smoothed win rate first
      heroTable: function () {
        return Object.keys(hero).map(function (id) {
          const s = smooth(hero[id].wins, hero[id].games);
          s.heroId = Number(id);
          return s;
        }).sort(function (x, y) { return y.rate - x.rate || y.games - x.games; });
      }
    };
  }

  MLBB.matchHistory = {
    loadMatches: loadMatches,
    addMatch: addMatch,
    deleteMatch: deleteMatch,
    markSynced: markSynced,
    clearAll: clearAll,
    exportJSON: exportJSON,
    importJSON: importJSON,
    validateMatch: validateMatch,
    buildLearned: buildLearned
  };
})();
