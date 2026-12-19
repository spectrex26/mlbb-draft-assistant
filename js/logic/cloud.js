/* =====================================================================
   CLOUD SYNC  (js/logic/cloud.js)
   ---------------------------------------------------------------------
   Talks to the Supabase database (see supabase/setup.sql):
     - public matches: everyone's Solo/public results -> shared combos/META
     - team matches:   private, unlocked only by the team code
   Downloaded matches are kept in this browser (cache) so the app also
   works offline. If the cloud can't be reached, the app keeps working
   with what it has and uploads waiting matches later.

   The PUBLISHABLE key below is meant to be public (it's in every
   visitor's browser). Security comes from the database rules.
   Never put a "secret" / "service_role" key in this file.
   ===================================================================== */

window.MLBB = window.MLBB || {};

(function () {
  const CONFIG = {
    url: "https://fbviamdaaqlvjnplfbmo.supabase.co",
    key: "sb_publishable_5WSAx76oDHnOXEVgkuji2w_9Q_2ZJOE",
    enabled: true
  };
  const CACHE_PUBLIC = "mlbbDraft.cloud.public.v1";
  const CACHE_TEAM = "mlbbDraft.cloud.team.v1";
  const DEVICE_KEY = "mlbbDraft.device.v1";

  const status = { online: null, lastError: "", lastSync: null };

  function headers() {
    return { "apikey": CONFIG.key, "Authorization": "Bearer " + CONFIG.key, "Content-Type": "application/json" };
  }

  // Call a database function (RPC). Resolves with its result, rejects with an Error.
  function rpc(name, body) {
    return fetch(CONFIG.url + "/rest/v1/rpc/" + name, { method: "POST", headers: headers(), body: JSON.stringify(body) })
      .then(function (res) {
        return res.text().then(function (text) {
          let data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
          if (!res.ok) throw new Error((data && data.message) || ("Cloud error " + res.status));
          status.online = true;
          return data;
        });
      })
      .catch(function (err) { status.online = false; status.lastError = err.message; throw err; });
  }

  // A random id for this device (used only for the daily limit, never shown)
  function deviceId() {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      const b = new Uint8Array(12);
      window.crypto.getRandomValues(b);
      id = "d_" + Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  }

  // Only what the database needs (keeps personal notes like MVP out of public data)
  function toCloud(m, includeNotes) {
    const side = function (t) {
      return { picks: t.picks.map(function (p) { return { heroId: p.heroId, lane: p.lane }; }), bans: (t.bans || []).slice() };
    };
    const out = {
      id: m.id, date: m.date, mode: m.mode, tier: m.tier || null, blue: side(m.blue), red: side(m.red), winner: m.winner,
      durationMin: m.durationMin, blueKills: m.blueKills, redKills: m.redKills
    };
    if (m.ourSide) out.ourSide = m.ourSide;
    if (includeNotes && m.notes) out.notes = m.notes;
    return out;
  }

  function sinceDate() {
    const w = MLBB.proAnalysis.patchWindow();
    return w ? w.fromDate : "2000-01-01";
  }

  function readCache(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }

  /* Matches downloaded from the cloud for the CURRENT mode (used by the
     pattern engine together with this device's own matches).            */
  function cachedMatches() {
    const team = MLBB.team ? MLBB.team.current() : null;
    if (team) {
      const c = readCache(CACHE_TEAM);
      return c && c.code === team.code ? c.matches : [];
    }
    const c = readCache(CACHE_PUBLIC);
    return c ? c.matches : [];
  }

  // ---------- download ----------
  // Rank tier column needs supabase/patch-004-rank-tier.sql. Until that is
  // installed the download simply runs without it (those matches then have
  // no tier and are not used in rank mode).
  function pullPublic() {
    const base = "id,played_on,mode,blue,red,winner,duration_min,blue_kills,red_kills";
    const get = function (cols) {
      const url = CONFIG.url + "/rest/v1/public_matches?select=" + cols + "&played_on=gte." + sinceDate() + "&order=played_on.desc&limit=5000";
      return fetch(url, { headers: headers() });
    };
    return get(base + ",tier")
      .then(function (res) { return res.status === 400 ? get(base) : res; })
      .then(function (res) { if (!res.ok) throw new Error("Cloud error " + res.status); return res.json(); })
      .then(function (rows) {
        status.online = true;
        const matches = rows.map(function (r) {
          return { id: r.id, date: r.played_on, mode: r.mode, tier: r.tier || null, blue: r.blue, red: r.red, winner: r.winner,
            durationMin: r.duration_min, blueKills: r.blue_kills, redKills: r.red_kills, cloud: true };
        });
        localStorage.setItem(CACHE_PUBLIC, JSON.stringify({ fetched: new Date().toISOString(), matches: matches }));
        return matches.length;
      })
      .catch(function (err) { status.online = false; status.lastError = err.message; throw err; });
  }

  function pullTeam(team) {
    return rpc("team_list_matches", { code: team.code, since: sinceDate() }).then(function (rows) {
      const matches = (rows || []).map(function (m) { m.team = team.code; m.cloud = true; return m; });
      localStorage.setItem(CACHE_TEAM, JSON.stringify({ code: team.code, fetched: new Date().toISOString(), matches: matches }));
      return matches.length;
    });
  }

  // ---------- upload ----------
  function pushMatch(m) {
    if (m.team) return rpc("team_add_match", { code: m.team, m: toCloud(m, true) });
    return rpc("add_public_match", { m: toCloud(m, false), device: deviceId() });
  }

  /* Upload every local match that isn't in the cloud yet (e.g. saved while
     offline), then download the current mode's matches.
     Resolves with { uploaded, downloaded } and never rejects.           */
  function sync() {
    if (!CONFIG.enabled) return Promise.resolve({ uploaded: 0, downloaded: 0, offline: true });
    const H = MLBB.matchHistory;
    const waiting = H.loadMatches().filter(function (m) { return !m.synced; });
    let uploaded = 0;
    // A team created while offline is registered online first
    const saved = MLBB.team ? MLBB.team.saved() : null;
    const register = saved && !saved.registered
      ? createTeam(saved.code, saved.name).then(function () { MLBB.team.markRegistered(); }, function () {})
      : Promise.resolve();
    // The team's "use pro player data?" answer changed on this device: share it with the team.
    // (If the database doesn't have patch 003 yet, it simply stays on this device.)
    const withSetting = register.then(function () {
      const t = MLBB.team ? MLBB.team.saved() : null;
      if (!t || !t.useProPending || !t.registered) return;
      return setTeamUsePro(t.code, t.usePro !== false)
        .then(function () { MLBB.team.useProUploaded(t.usePro !== false); }, function () {});
    });
    const uploads = waiting.reduce(function (chain, m) {
      return chain.then(function () {
        return pushMatch(m).then(function () { H.markSynced(m.id); uploaded++; }, function (err) {
          // A match the database refuses (e.g. bad data) is marked so it isn't retried forever
          if (!/fetch|network|Failed/i.test(err.message)) H.markSynced(m.id, err.message);
        });
      });
    }, withSetting);

    return uploads.then(function () {
      const team = MLBB.team ? MLBB.team.current() : null;
      return team ? pullTeamSettings(team).then(function () { return pullTeam(team); }) : pullPublic();
    }).then(function (n) {
      status.lastSync = new Date();
      return { uploaded: uploaded, downloaded: n };
    }, function () {
      return { uploaded: uploaded, downloaded: 0, offline: true };
    });
  }

  // ---------- teams ----------
  function createTeam(code, name) { return rpc("create_team", { code: code, team_name: name }); }
  function teamInfo(code) { return rpc("team_info", { code: code }); }
  // Shared team answer: { name, usePro } (needs supabase/patch-003)
  function teamSettings(code) { return rpc("team_settings", { code: code }); }
  function setTeamUsePro(code, usePro) { return rpc("team_set_use_pro", { code: code, use_pro: !!usePro }); }
  // Take the team's shared answer, unless this device has a change still waiting to upload
  function pullTeamSettings(team) {
    return teamSettings(team.code).then(function (st) {
      const t = MLBB.team.saved();
      if (!st || typeof st.usePro !== "boolean" || !t || t.code !== team.code || t.useProPending) return;
      if ((t.usePro !== false) !== st.usePro) MLBB.team.setUsePro(st.usePro, true);
    }, function () { /* patch 003 not installed yet: keep this device's answer */ });
  }
  // "deleted" | "has_matches" (kept online) | "not_found"
  function deleteTeam(code) { return rpc("delete_team", { code: code }); }

  // Developer data page (dev.html): date + mode of EVERY public match in the
  // database, old ones included (read only, nothing else is downloaded)
  function publicSummary() {
    const url = CONFIG.url + "/rest/v1/public_matches?select=played_on,mode&order=played_on.desc&limit=100000";
    return fetch(url, { headers: headers() })
      .then(function (res) { if (!res.ok) throw new Error("Cloud error " + res.status); return res.json(); });
  }

  MLBB.cloud = {
    CONFIG: CONFIG, status: status, sync: sync, pushMatch: pushMatch, cachedMatches: cachedMatches,
    createTeam: createTeam, teamInfo: teamInfo, deleteTeam: deleteTeam, teamSettings: teamSettings, setTeamUsePro: setTeamUsePro, deviceId: deviceId, pullPublic: pullPublic, pullTeam: pullTeam,
    publicSummary: publicSummary
  };
})();
