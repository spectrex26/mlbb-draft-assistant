/* =====================================================================
   INSIGHTS UI  (js/ui/insights.js)
   Draws: recommendation list, selected-hero card (with score
   breakdown) and the team analysis section.
   ===================================================================== */

(function () {
  const ui = MLBB.ui;
  const E = MLBB.draftEngine;
  const TEAM = { blue: "BLUE", red: "RED" };
  const COLOR_TEXT = { green: "Strong pick", yellow: "Situational", red: "Weak pick" };
  const STAT_LABELS = {
    cc: "Crowd control", tank: "Frontline", sustain: "Sustain", mobility: "Mobility",
    burst: "Burst", engage: "Engage", peel: "Protection", poke: "Poke", push: "Push"
  };

  function other(team) { return team === "blue" ? "red" : "blue"; }

  /* ---------- Recommendations ----------
     info = { draft, team, kind: "pick"|"ban"|"done", results, adviseSetting, learnedCount } */
  function renderRecommendations(container, info) {
    const adviseSelect =
      '<select id="adviseSelect" title="Which team should I advise?">' +
      '<option value="auto"' + (info.adviseSetting === "auto" ? " selected" : "") + ">Advise: team on turn</option>" +
      '<option value="blue"' + (info.adviseSetting === "blue" ? " selected" : "") + ">Advise: always Blue</option>" +
      '<option value="red"' + (info.adviseSetting === "red" ? " selected" : "") + ">Advise: always Red</option>" +
      "</select>";

    let title, sub;
    if (info.kind === "ban") {
      title = "BAN SUGGESTIONS · " + TEAM[info.team];
      sub = "The strongest heroes for " + TEAM[other(info.team)] + " right now — ban them to take them away.";
    } else if (info.kind === "pick") {
      title = "RECOMMENDED PICKS · " + TEAM[info.team];
      sub = "Best available heroes for " + TEAM[info.team] + "'s open lanes.";
    } else {
      title = "DRAFT COMPLETE";
      sub = "No more picks. See the team analysis below and log the match result afterwards.";
    }

    const list = (info.results || []).slice(0, 8).map(function (r, i) {
      const firstReason = r.parts
        .filter(function (p) { return p.key !== "lane"; })
        .sort(function (a, b) { return (b.points / b.max) - (a.points / a.max); })[0];
      const reason = firstReason ? firstReason.reasons[0].replace(/^[+–] /, "") : "";
      return '<button class="rec-item" data-hero="' + r.heroId + '">' +
        '<span class="rec-rank">' + (i + 1) + "</span>" +
        ui.avatar(r.hero, "sm") +
        '<span class="rec-text"><b>' + r.hero.name + '</b> <span class="muted">' + (r.lane || "") + "</span>" +
        '<small>' + ui.escapeHtml(reason) + "</small></span>" +
        ui.scoreBadge(r) +
        "</button>";
    }).join("");

    container.innerHTML =
      '<div class="card-head"><h3>' + title + '</h3><div class="head-controls">' + adviseSelect + "</div></div>" +
      '<p class="muted small">' + sub +
      (info.learnedCount ? " Using " + info.learnedCount + " logged matches." : "") + "</p>" +
      (list ? '<div class="rec-list">' + list + "</div>" : "") +
      '<div class="legend"><span><i class="dot dot-green"></i>70+ strong</span><span><i class="dot dot-yellow"></i>50–69 situational</span><span><i class="dot dot-red"></i>&lt;50 weak</span></div>';
  }

  // META statistics + recorded patterns for the hero details card
  function proLine(s, tier, h) {
    const pct = function (v) { return Math.round(v * 100) + "%"; };
    const PA = MLBB.proAnalysis;
    function chips(list, label) {
      if (!list.length) return "";
      return '<div class="small pattern-row"><b>' + label + "</b> " + list.map(function (x) {
        return '<span class="pattern-chip" data-hero="' + x.heroId + '">' + ui.avatar(MLBB.heroById[x.heroId], "sm") +
          MLBB.heroById[x.heroId].name + ' <i>' + pct(x.stats.rawRate) + " · " + x.stats.n + "g</i></span>";
      }).join("") + "</div>";
    }
    const myTier = MLBB.myTiers ? MLBB.myTiers.get(h.id) : null;
    return '<div class="pro-line">' +
      '<span class="tier-badge tier-' + tier + '" title="Tier from recorded games">' + tier + "</span>" +
      '<span class="small"><b>META ' + s.metaScore + "/100</b> (" + h.roles[0] + ")" +
      (myTier ? ' · <b>your tier: ' + myTier + "</b>" : "") + "<br>" +
      "Picked " + pct(s.pickRate) + " · Banned " + pct(s.banRate) + " · Wins " + pct(s.winRate) +
      " · " + s.rawPicks + " games" +
      (s.patchChange ? ' · <span class="c-' + s.patchChange.type + '">' + s.patchChange.type + " in " + s.patchChange.patch + "</span>" : "") +
      "</span></div>" +
      chips(PA.partners(h.id, 4), "Best partners (win % together):") +
      chips(PA.answers(h.id, 4), "Enemies answer " + h.name + " with (answer's win %):");
  }

  /* ---------- Selected hero card ----------
     info = { hero, result, kind, team, available, draftDone }           */
  function renderSelected(container, info) {
    const h = info.hero;
    if (!h) {
      container.innerHTML = '<div class="card-head"><h3>HERO DETAILS</h3></div>' +
        '<p class="muted">Tap any hero (or a recommendation) to see its details and exactly why it got its score.</p>';
      return;
    }

    const stats = MLBB.STAT_NAMES.map(function (s) {
      return '<div class="stat-row"><span>' + STAT_LABELS[s] + '</span><div class="bar"><i style="width:' +
        (h.stats[s] / 3 * 100) + '%"></i></div><b>' + h.stats[s] + "</b></div>";
    }).join("");

    let scoreHtml = "";
    if (info.result) {
      const r = info.result;
      const forText = info.kind === "ban"
        ? "Threat score if " + TEAM[other(info.team)] + " picks it"
        : "Score for " + TEAM[info.team];
      scoreHtml =
        '<div class="score-head">' + ui.scoreBadge(r) + '<div><b>' + COLOR_TEXT[r.color] + "</b>" +
        '<span class="muted small">' + forText + (r.lane ? " · would play " + r.lane : "") + "</span></div></div>" +
        '<div class="breakdown">' + r.parts.map(function (p) {
          const pct = p.max ? Math.max(0, Math.min(100, (Math.abs(p.points) / p.max) * 100)) : 0;
          const sign = p.bonus && p.points > 0 ? "+" : "";
          return '<div class="part' + (p.bonus ? " part-bonus" : "") + '">' +
            '<div class="part-head"><span>' + p.label + "</span><b>" + sign + p.points + " / " + p.max + "</b></div>" +
            '<div class="bar"><i class="' + (p.points < 0 ? "neg" : "") + '" style="width:' + pct + '%"></i></div>' +
            "<ul>" + p.reasons.map(function (t) { return "<li>" + ui.escapeHtml(t) + "</li>"; }).join("") + "</ul>" +
            "</div>";
        }).join("") + "</div>";
    }

    let lockBtn = "";
    if (info.draftDone) lockBtn = '<button class="btn" disabled>Draft complete</button>';
    else if (!info.available) lockBtn = '<button class="btn" disabled>Already banned / picked</button>';
    else lockBtn = '<button class="btn btn-primary btn-' + info.stepTeam + '" id="lockBtn" data-hero="' + h.id + '">' +
      (info.stepType === "ban" ? "BAN " : "PICK ") + h.name.toUpperCase() + " · " + TEAM[info.stepTeam] + "</button>";

    container.innerHTML =
      '<div class="card-head"><h3>HERO DETAILS</h3>' + lockBtn + "</div>" +
      '<div class="hero-detail">' +
        '<div class="hero-id">' + ui.avatar(h, "xl") +
          "<div><h4>" + h.name + "</h4>" +
          '<div class="tags">' +
            h.roles.map(function (r) { return '<span class="tag">' + r + "</span>"; }).join("") +
            '<span class="tag tag-' + h.damage.toLowerCase() + '">' + h.damage + "</span>" +
            '<span class="tag">' + h.spike + " game</span>" +
          "</div>" +
          '<p class="small"><b>Lanes:</b> ' + h.lanes.join(", ") + "<br><b>Playstyle:</b> " + h.playstyles.join(", ") +
          "<br><b>Speciality:</b> " + h.specialities.join(", ") +
          (h.traits.length ? "<br><b>Traits:</b> " + h.traits.join(", ") : "") + "</p>" +
          (h.verify ? '<p class="warn-text small">New hero — data checked on the official site, ratings are early estimates.</p>' : "") +
          (info.proStats ? proLine(info.proStats, info.proTier, h) : "") +
          "</div>" +
        "</div>" +
        '<div class="hero-stats">' + stats + "</div>" +
      "</div>" + scoreHtml;
  }

  /* ---------- Team analysis ---------- */
  function teamBlock(team, a) {
    if (!a.count) {
      return '<div class="team-analysis ta-' + team + '"><h4>' + TEAM[team] + ' TEAM</h4><p class="muted">No picks yet.</p></div>';
    }
    const dmgTotal = a.damage.physical + a.damage.magic;
    const physPct = Math.round(a.damage.physical / dmgTotal * 100);
    const meters = MLBB.STAT_NAMES.map(function (s) {
      return '<div class="stat-row"><span>' + STAT_LABELS[s] + '</span><div class="bar"><i style="width:' +
        Math.min(100, a.total[s] / 15 * 100) + '%"></i></div><b>' + a.total[s] + "</b></div>";
    }).join("");

    return '<div class="team-analysis ta-' + team + '">' +
      '<div class="ta-head"><h4>' + TEAM[team] + ' TEAM</h4><div class="big-rating"><b>' + a.ratingTotal + '</b><span>/100 comp</span></div></div>' +
      '<div class="small muted">Based on ' + a.count + " of 5 picks</div>" +
      '<div class="dmg-bar" title="Damage split"><i class="phys" style="width:' + physPct + '%">Physical ' + a.damage.physical + "</i>" +
        '<i class="mag" style="width:' + (100 - physPct) + '%">Magic ' + a.damage.magic + "</i></div>" +
      '<div class="ta-facts"><span><b>Strategy:</b> ' + (a.mainStyle || "–") + "</span>" +
        "<span><b>Power curve:</b> E " + a.spikeCounts.Early + " · M " + a.spikeCounts.Mid + " · L " + a.spikeCounts.Late +
        " (" + a.spikeLabel + ")</span></div>" +
      '<div class="meters">' + meters + "</div>" +
      (a.strengths.length ? '<ul class="good">' + a.strengths.map(function (s) { return "<li>✔ " + s + "</li>"; }).join("") + "</ul>" : "") +
      (a.weaknesses.length ? '<ul class="bad">' + a.weaknesses.map(function (s) { return "<li>⚠ " + s + "</li>"; }).join("") + "</ul>" : "") +
      "</div>";
  }

  function laneMatchups(draft, learned) {
    const blue = E.getTeam(draft, "blue").picks, red = E.getTeam(draft, "red").picks;
    const rows = MLBB.LANES.map(function (lane) {
      const b = blue.find(function (p) { return p.lane === lane; });
      const r = red.find(function (p) { return p.lane === lane; });
      let verdict = '<span class="muted">—</span>', why = "";
      if (b && r) {
        const m = MLBB.recommender.matchup(MLBB.heroById[b.heroId], MLBB.heroById[r.heroId], learned);
        if (m.value > 0.15) verdict = '<span class="adv adv-blue">Blue favoured</span>';
        else if (m.value < -0.15) verdict = '<span class="adv adv-red">Red favoured</span>';
        else verdict = '<span class="adv">Even</span>';
        const top = m.reasons.slice().sort(function (x, y) { return Math.abs(y.v) - Math.abs(x.v); })[0];
        why = top ? ui.escapeHtml(top.text) : "";
      }
      return "<tr><td>" + lane + "</td><td>" + (b ? MLBB.heroById[b.heroId].name : "–") + "</td><td>" + verdict +
        '<div class="small muted">' + why + "</div></td><td>" + (r ? MLBB.heroById[r.heroId].name : "–") + "</td></tr>";
    }).join("");
    return '<table class="lane-table"><thead><tr><th>Lane</th><th class="c-blue">Blue</th><th>Matchup</th><th class="c-red">Red</th></tr></thead><tbody>' +
      rows + "</tbody></table>";
  }

  function renderAnalysis(container, draft, learned) {
    const TA = MLBB.teamAnalysis;
    const blue = TA.analyzeTeam(E.getTeam(draft, "blue").picks.map(function (p) { return p.heroId; }));
    const red = TA.analyzeTeam(E.getTeam(draft, "red").picks.map(function (p) { return p.heroId; }));
    const strategy = TA.compareStrategies(blue, red);

    container.innerHTML =
      '<div class="card-head"><h3>TEAM COMPOSITION ANALYSIS</h3></div>' +
      (strategy ? '<div class="strategy-line">⚔ ' + strategy + ' <span class="muted small">(Teamfight › Splitpush › Pickoff › Teamfight)</span></div>' : "") +
      '<div class="analysis-grid">' + teamBlock("blue", blue) +
        '<div class="lane-matchups"><h4>LANE MATCHUPS</h4>' + laneMatchups(draft, learned) + "</div>" +
        teamBlock("red", red) + "</div>";
  }

  MLBB.insights = {
    renderRecommendations: renderRecommendations,
    renderSelected: renderSelected,
    renderAnalysis: renderAnalysis
  };
})();
