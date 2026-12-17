/* =====================================================================
   TEAM MODE  (js/logic/team.js)
   ---------------------------------------------------------------------
   A team (e.g. a scrim squad) gets its own private data space:
     - the captain creates a team -> gets a TEAM CODE (like a password)
     - teammates join with the code (or by importing the team file)
     - matches logged while the team is active are TEAM matches
   In Team Mode the suggestions use:  pro games + this team's matches
   (each team match counts like TEAM_GAME_WEIGHT pro games), or, if the
   team chose "Our matches only" (usePro: false), ONLY the team's own
   training / scrim matches with no pro games at all. Public /
   personal matches are NOT mixed in, and team matches never go into
   public suggestions.

   Stage 1 (now): saved in this browser; teammates share with the team
   file (Export / Import). Stage 2 (later): online sync with Supabase,
   where the team code will unlock the team's data.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const KEY = "mlbbDraft.team.v1";
  // No 0/O/1/I/L so codes are easy to read out loud
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  function randomCode() {
    const bytes = new Uint8Array(10);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    let s = "";
    bytes.forEach(function (b) { s += ALPHABET[b % ALPHABET.length]; });
    return "TM-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 10);
  }

  function normaliseCode(code) {
    return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
      .replace(/^TM/, "").replace(/^(.{4})(.{4})(.{2})$/, "TM-$1-$2-$3");
  }
  function isValidCode(code) { return /^TM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(normaliseCode(code)); }

  // The team saved on this device (active or not), or null
  function saved() {
    try {
      const t = JSON.parse(localStorage.getItem(KEY) || "null");
      return t && t.code ? t : null;
    } catch (e) { return null; }
  }

  // The ACTIVE team (Team Mode), or null (Solo / public mode).
  // Choosing "Solo" keeps the team saved but inactive.
  function current() {
    const t = saved();
    return t && t.active !== false ? t : null;
  }

  // The team exists in the online database (so teammates can join with the code)
  function markRegistered() {
    const t = saved();
    if (!t) return;
    t.registered = true;
    localStorage.setItem(KEY, JSON.stringify(t));
  }

  function setActive(on) {
    const t = saved();
    if (!t) return;
    t.active = !!on;
    localStorage.setItem(KEY, JSON.stringify(t));
  }

  /* Data choice: does this team also learn from pro player games?
     usePro true (default) = pro games + team matches,
     usePro false          = ONLY the team's own training / scrim matches. */
  function usesPro(team) {
    const t = team === undefined ? current() : team;
    return !t || t.usePro !== false;
  }

  /* The answer is SHARED by the whole team online (teams.use_pro).
     fromCloud = the answer came from the database (nothing to upload);
     otherwise it was changed on this device and waits to be uploaded.   */
  function setUsePro(on, fromCloud) {
    const t = saved();
    if (!t) return;
    t.usePro = !!on;
    if (fromCloud) delete t.useProPending; else t.useProPending = true;
    localStorage.setItem(KEY, JSON.stringify(t));
  }

  // The answer was uploaded: stop retrying
  function useProUploaded(on) {
    const t = saved();
    if (!t || t.usePro !== on) return;
    delete t.useProPending;
    localStorage.setItem(KEY, JSON.stringify(t));
  }

  function create(name, usePro) {
    const team = { code: randomCode(), name: String(name || "My Team").trim().slice(0, 30) || "My Team", created: new Date().toISOString().slice(0, 10), usePro: usePro !== false, useProPending: true };
    localStorage.setItem(KEY, JSON.stringify(team));
    return team;
  }

  function join(code, name, usePro) {
    if (!isValidCode(code)) return { ok: false, error: "That doesn't look like a team code (example: TM-AB12-CD34-EF)." };
    const team = { code: normaliseCode(code), name: String(name || "Team").trim().slice(0, 30) || "Team", created: new Date().toISOString().slice(0, 10), usePro: usePro !== false };
    localStorage.setItem(KEY, JSON.stringify(team));
    return { ok: true, team: team };
  }

  function leave() { localStorage.removeItem(KEY); }

  /* Remove a team from THIS device completely: the team profile, the
     downloaded copy of its matches, and its matches saved here.
     (Online data is handled separately by MLBB.cloud.deleteTeam.)       */
  function forget(code) {
    const t = saved();
    if (t && t.code === code) localStorage.removeItem(KEY);
    localStorage.removeItem("mlbbDraft.cloud.team.v1");
    MLBB.matchHistory.loadMatches()
      .filter(function (m) { return m.team === code; })
      .forEach(function (m) { MLBB.matchHistory.deleteMatch(m.id); });
  }

  // Team matches saved on this device that are not uploaded yet
  function unsyncedCount(code) {
    return MLBB.matchHistory.loadMatches().filter(function (m) { return m.team === code && !m.synced; }).length;
  }

  // Matches that belong to a team code: saved on this device + downloaded
  // from the cloud (teammates' matches). Same id = same match, kept once.
  function teamMatches(code) {
    const local = MLBB.matchHistory.loadMatches().filter(function (m) { return m.team === code; });
    const cloud = MLBB.cloud ? MLBB.cloud.cachedMatches().filter(function (m) { return m.team === code; }) : [];
    const seen = {};
    return local.concat(cloud).filter(function (m) {
      if (seen[m.id]) return false;
      seen[m.id] = true;
      return true;
    });
  }

  /* Team file: team code + name + its matches. Teammates import it to join
     and to receive the matches (duplicates are skipped).                 */
  function exportFile() {
    const t = current();
    if (!t) return null;
    return JSON.stringify({ app: "mlbb-draft-assistant", type: "team", version: 1, team: t, matches: teamMatches(t.code) }, null, 2);
  }

  function importFile(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return { ok: false, error: "File is not valid JSON." }; }
    if (!data || data.type !== "team" || !data.team || !isValidCode(data.team.code)) {
      return { ok: false, error: "This is not a team file." };
    }
    const code = normaliseCode(data.team.code);
    const mine = saved();
    if (mine && mine.code !== code) {
      return { ok: false, error: "This file is for team “" + data.team.name + "”. Leave your current team first." };
    }
    // A new member takes the team's data choice from the file (pro + team, or team only)
    if (!mine) join(code, data.team.name, data.team.usePro !== false);
    else setActive(true);
    // Only accept matches tagged with THIS team
    const matches = (data.matches || []).filter(function (m) { return m && m.team === code; });
    const r = MLBB.matchHistory.importJSON(JSON.stringify({ matches: matches }));
    return { ok: r.ok, error: r.error, added: r.added, skipped: r.skipped, team: current() };
  }

  /* Team statistics from the team's own side of each match (ourSide).    */
  function stats() {
    const t = current();
    if (!t) return null;
    const win = MLBB.proAnalysis.patchWindow();
    const list = teamMatches(t.code).filter(function (m) { return !win || m.date >= win.fromDate; });
    const hero = {}, pair = {};
    let wins = 0, withSide = 0;
    list.forEach(function (m) {
      if (m.ourSide !== "blue" && m.ourSide !== "red") return;
      withSide++;
      const won = m.winner === m.ourSide;
      if (won) wins++;
      const ids = m[m.ourSide].picks.map(function (p) { return p.heroId; });
      ids.forEach(function (a, i) {
        const h = hero[a] || (hero[a] = { heroId: a, games: 0, wins: 0 });
        h.games++; if (won) h.wins++;
        ids.forEach(function (b, j) {
          if (j <= i) return;
          const k = Math.min(a, b) + "-" + Math.max(a, b);
          const p = pair[k] || (pair[k] = { heroes: [Math.min(a, b), Math.max(a, b)], games: 0, wins: 0 });
          p.games++; if (won) p.wins++;
        });
      });
    });
    function rate(x) { return x.games ? x.wins / x.games : 0; }
    const heroes = Object.values(hero).sort(function (a, b) { return b.games - a.games || rate(b) - rate(a); });
    const pairs = Object.values(pair).filter(function (p) { return p.games >= 2; });
    return {
      team: t, total: list.length, counted: withSide, wins: wins, winRate: withSide ? wins / withSide : 0,
      heroes: heroes,
      bestPairs: pairs.slice().sort(function (a, b) { return rate(b) - rate(a) || b.games - a.games; }).slice(0, 5),
      worstPairs: pairs.slice().sort(function (a, b) { return rate(a) - rate(b) || b.games - a.games; }).slice(0, 5)
    };
  }

  MLBB.team = {
    current: current, saved: saved, setActive: setActive, markRegistered: markRegistered,
    usesPro: usesPro, setUsePro: setUsePro, useProUploaded: useProUploaded,
    forget: forget, unsyncedCount: unsyncedCount, create: create, join: join, leave: leave,
    isValidCode: isValidCode, normaliseCode: normaliseCode,
    teamMatches: teamMatches, exportFile: exportFile, importFile: importFile, stats: stats
  };
})();
