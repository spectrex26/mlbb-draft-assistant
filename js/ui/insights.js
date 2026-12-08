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

  function pct(v) { return Math.round(v * 100) + "%"; }

  /* Turn a score result into 1-3 short, plain tags (instead of long reasons).
     Each tag: { text, good: true/false }                                   */
  function shortTags(r, kind) {
    const tags = [];
    function part(key) { return r.parts.find(function (p) { return p.key === key; }); }
    const meta = part("meta");
    if (meta && MLBB.proAnalysis.hasData()) {
      const tier = MLBB.proAnalysis.heroTier(r.heroId);
      if (tier === "S" || tier === "A") tags.push({ text: "META " + tier, good: true });
    }
    const ban = part("banPriority");
    if (ban && ban.points >= 5) tags.push({ text: "Often banned", good: true });
    const combo = part("combo");
    if (combo && combo.points >= 3) tags.push({ text: kind === "ban" ? "Enemy combo" : "Good combo", good: true });
    if (combo && combo.points < 0) tags.push({ text: "Weak combo", good: false });
    const steal = part("steal");
    if (steal && steal.points >= 2) tags.push({ text: "Steal from enemy", good: true });
    const vs = part("statsMatchup");
    if (vs && vs.points >= vs.max * 0.7) tags.push({ text: "Beats enemy picks", good: true });
    if (vs && vs.points <= vs.max * 0.3) tags.push({ text: "Struggles vs enemy", good: false });
    const counter = part("counter");
    if (counter && counter.points >= counter.max * 0.75) tags.push({ text: "Counters enemy", good: true });
    const lane = part("lane");
    if (lane && lane.points === 0) tags.push({ text: "Lane taken", good: false });
    const mine = part("myTier");
    if (mine) tags.push({ text: "Your tier " + mine.tier + " (" + mine.lane + ")", good: mine.points >= 0 });
    // Comfort first: it's the player's own choice, so always show it
    const comfort = part("comfort");
    if (comfort) tags.unshift(comfort.points > 0
      ? { text: "Your comfort " + MLBB.myComfort.starsText(MLBB.myComfort.get(r.heroId)), good: true }
      : { text: "Your hero — don't ban", good: false });
    return tags.slice(0, 3);
  }

  // Clickable stars: how comfortable the player is with this hero
  function comfortPicker(heroId) {
    const cur = MLBB.myComfort ? MLBB.myComfort.get(heroId) : 0;
    const labels = { 1: "Can play", 2: "Comfortable", 3: "Main hero" };
    let stars = "";
    for (let i = 1; i <= 3; i++) {
      stars += '<button class="star' + (i <= cur ? " on" : "") + '" data-comfort="' + i + '" title="' + labels[i] + '">★</button>';
    }
    return '<div class="comfort-pick"><span class="small">Your comfort:</span>' + stars +
      '<span class="small muted">' + (cur ? labels[cur] + " (+" + MLBB.rules.BONUS.comfort[cur] + " to your picks)" : "tap a star") + "</span>" +
      (cur ? '<button class="star-clear" data-comfort="0" title="Not a comfort hero">✕</button>' : "") + "</div>";
  }
  function tagHtml(tags) {
    return tags.map(function (t) { return '<span class="mini-tag ' + (t.good ? "good" : "bad") + '">' + t.text + "</span>"; }).join("");
  }

  /* ---------- Suggestions (shown above the hero pool) ----------
     info = { team, kind: "pick"|"ban"|"done", results, adviseSetting, stepTeam, stepType } */
  function renderRecommendations(container, info) {
    const adviseSelect =
      '<select id="adviseSelect" title="Which team should I advise?">' +
      '<option value="auto"' + (info.adviseSetting === "auto" ? " selected" : "") + ">For: team on turn</option>" +
      '<option value="blue"' + (info.adviseSetting === "blue" ? " selected" : "") + ">For: always Blue</option>" +
      '<option value="red"' + (info.adviseSetting === "red" ? " selected" : "") + ">For: always Red</option>" +
      "</select>";

    let title;
    if (info.kind === "ban") title = "SUGGESTED BANS · " + TEAM[info.team];
    else if (info.kind === "pick") title = "SUGGESTED PICKS · " + TEAM[info.team];
    else title = "DRAFT COMPLETE";

    // The quick button only works when the suggestion is for the team on turn
    const canLock = info.stepTeam && info.stepTeam === info.team;
    const results = info.results || [];
    function lockBtn(r) {
      return canLock ? '<button class="sug-lock btn-' + info.stepTeam + '" data-lock="' + r.heroId + '">' +
        (info.stepType === "ban" ? "Ban" : "Pick") + "</button>" : "";
    }
    const cards = results.slice(0, 4).map(function (r) {
      return '<div class="sug-card" data-hero="' + r.heroId + '">' +
        ui.avatar(r.hero, "md") +
        '<div class="sug-text"><b>' + r.hero.name + "</b>" +
          '<span class="muted small">' + (info.kind === "ban" ? r.hero.roles[0] : (r.lane || "")) + "</span>" +
          '<div class="sug-tags">' + tagHtml(shortTags(r, info.kind)) + "</div>" +
        "</div>" +
        '<div class="sug-side">' + ui.scoreBadge(r) + lockBtn(r) + "</div>" +
      "</div>";
    }).join("");

    if (!cards) {
      container.innerHTML = '<div class="sug-head"><h3>' + title + "</h3>" + adviseSelect + "</div>" +
        '<p class="muted small">No more picks. See the team analysis below, then save the result after your match.</p>';
      return;
    }

    // One compact row inside a box: avatar, name, why (one line), score, button
    function row(r, line, bad) {
      return '<div class="sug-row" data-hero="' + r.heroId + '">' + ui.avatar(r.hero, "sm") +
        '<div class="sug-text"><b>' + r.hero.name + ' <span class="muted small">' + (info.kind === "ban" ? r.hero.roles[0] : (r.lane || "")) + "</span></b>" +
        '<span class="sug-why' + (bad ? " bad" : "") + '">' + ui.escapeHtml(line) + "</span></div>" +
        '<div class="sug-side">' + ui.scoreBadge(r) + lockBtn(r) + "</div></div>";
    }
    function box(icon, head, sub, rows) {
      return '<div class="sug-box"><div class="sb-head"><b>' + icon + " " + head + "</b>" +
        (sub ? '<span class="small muted">' + sub + "</span>" : "") + "</div>" +
        (rows || '<p class="muted small">Nothing to show yet.</p>') + "</div>";
    }

    const team = info.team, enemy = other(team);
    const draft = info.draft;
    const allyIds = E.getTeam(draft, team).picks.map(function (p) { return p.heroId; });
    const enemyIds = E.getTeam(draft, enemy).picks.map(function (p) { return p.heroId; });
    const lanesOk = function (r) { const l = part(r, "lane"); return !l || l.points > 0; };

    let boxes = "";
    if (info.kind === "pick") {
      // 🛡 Counter enemy: how many enemy picks it answers (+ recorded matchups)
      const counterRows = results.filter(lanesOk).map(function (r) {
        const c = part(r, "counter"), s = part(r, "statsMatchup"), pc = part(r, "preCounter");
        // How many enemies it answers comes first, then how strongly
        const cover = c.covered ? c.covered.length - 0.6 * c.countered.length : 0;
        return { r: r, key: cover + 0.5 * c.points / c.max + 0.2 * (s ? s.points / s.max : 0.5) + (pc ? 0.3 * pc.points / pc.max : 0) + r.total / 400 };
      }).sort(function (a, b) { return b.key - a.key; }).slice(0, 4).map(function (x) {
        const c = part(x.r, "counter"), pc = part(x.r, "preCounter");
        let line = c.covered && c.covered.length ? "Counters " + c.covered.length + "/" + c.enemies + ": " + c.covered.join(", ")
          : pc ? pc.reasons[0].replace(/^\+ /, "") : stripSign(c.reasons[0]);
        if (c.countered && c.countered.length) line += " · weak vs " + c.countered.join(", ");
        return row(x.r, line, !(c.covered && c.covered.length) && !pc);
      }).join("");
      const enemyNames = enemyIds.map(function (id) { return MLBB.heroById[id].name; }).join(", ");
      boxes += box("🛡", "COUNTER ENEMY", enemyIds.length ? "vs " + enemyNames : "Enemy hasn't picked — safest blind picks", counterRows);

      // 🤝 Fits your team: synergy, combos, damage mix, frontline, timing, strategy
      const fitRows = results.filter(lanesOk).map(function (r) {
        let key = 0;
        ["synergy", "composition", "powerSpike", "strategy", "lane"].forEach(function (k) { const p = part(r, k); if (p) key += p.points / p.max; });
        const combo = part(r, "combo");
        if (combo) key += combo.points / combo.max;
        // First pick: flexible heroes (more lanes) hide the plan from the enemy
        if (!allyIds.length) key += 0.4 * (r.hero.lanes.length - 1);
        return { r: r, key: key + r.total / 200 };
      }).sort(function (a, b) { return b.key - a.key; }).slice(0, 4).map(function (x) {
        const good = fitReason(x.r, "+"), bad = fitReason(x.r, "–");
        const flex = x.r.hero.lanes.length > 1 ? "Flex pick: " + x.r.hero.lanes.join(" / ") + " — hides your plan" : "";
        return row(x.r, good || (!allyIds.length && flex) || bad || "Keeps the team balanced", !good && !!bad);
      }).join("");
      boxes += box("🤝", "FITS YOUR TEAM", balanceLine(allyIds, enemyIds, E.openLanes(draft, team)), fitRows);
    } else if (info.kind === "ban") {
      // Ban suggestions are scored from the ENEMY's side
      const likely = results.filter(function (r) { return part(r, "predicted"); })
        .sort(function (a, b) { return part(b, "predicted").points - part(a, "predicted").points; }).slice(0, 4)
        .map(function (r) { return row(r, stripSign(part(r, "predicted").reasons[0])); }).join("");
      boxes += box("🎯", "THEIR LIKELY PICKS", "ban what they want next", likely);
      const vsUs = allyIds.length
        ? results.map(function (r) { const c = part(r, "counter"); return { r: r, key: c.points / c.max + r.total / 400 }; })
            .sort(function (a, b) { return b.key - a.key; }).slice(0, 4).map(function (x) {
              const c = part(x.r, "counter");
              return row(x.r, c.covered && c.covered.length ? "Counters your " + c.covered.join(", ") : stripSign(c.reasons[0]));
            }).join("")
        : results.filter(function (r) { return part(r, "banPriority"); })
            .sort(function (a, b) { return part(b, "banPriority").points - part(a, "banPriority").points; }).slice(0, 4)
            .map(function (r) { return row(r, stripSign(part(r, "banPriority").reasons[0])); }).join("");
      boxes += box("🛡", allyIds.length ? "COUNTERS YOUR TEAM" : "MOST BANNED", allyIds.length ? "protect your picks" : "no picks yet", vsUs);
    }

    container.innerHTML =
      '<div class="sug-head"><h3>' + title + "</h3>" + phaseChip(results[0], info.kind) + adviseSelect + "</div>" +
      pairBox(info, canLock) +
      '<div class="sb-label">⭐ BEST NOW</div><div class="sug-grid">' + cards + "</div>" +
      (boxes ? '<div class="sug-boxes">' + boxes + "</div>" : "") +
      enemyStrip(info);
  }

  /* 👥 DOUBLE PICK box: the team picks 2 heroes in a row (one shared timer),
     so pairs are suggested together, with why they work, and "Pick both".
     The player can also choose a first hero (＋ Pair) and check their own pair. */
  function pairBox(info, canLock) {
    const P = info.pairs;
    if (!P) return "";
    function pairRow(p, mine) {
      const lines = p.lines.slice(0, mine ? 4 : 2).map(function (t) {
        const bad = t.indexOf("– ") === 0;
        return '<span class="sug-why' + (bad ? " bad" : "") + '">' + ui.escapeHtml(stripSign(t)) + "</span>";
      }).join("");
      return '<div class="pair-row' + (mine ? " mine" : "") + '">' +
        '<div class="pair-heroes">' + [p.a, p.b].map(function (r) {
          return '<span class="pair-hero" data-hero="' + r.heroId + '">' + ui.avatar(r.hero, "sm") +
            "<b>" + r.hero.name + '</b><span class="muted small">' + r.lane + " · " + r.total + "</span></span>";
        }).join('<span class="pair-plus">+</span>') + "</div>" +
        '<div class="sug-text pair-why">' + lines + "</div>" +
        '<div class="sug-side">' + ui.scoreBadge(p) +
          (canLock ? '<button class="sug-lock btn-' + info.stepTeam + '" data-lock-pair="' + p.a.heroId + "," + p.b.heroId + '">Pick both</button>' : "") +
        "</div></div>";
    }
    let html = '<div class="pair-box"><div class="sb-head"><b>👥 PICK 2 TOGETHER</b>' +
      '<span class="small muted">You pick 2 heroes on one timer — choose them as a pair. Tap a hero, then <b>＋ Pair</b> to check your own pair.</span></div>';
    if (P.first) {
      html += '<div class="pair-first">Your 1st hero: ' + ui.avatar(P.first, "sm") + "<b>" + P.first.name + "</b>" +
        ' <button class="star-clear" data-unpair title="Choose another first hero">✕</button>' +
        (P.mine || P.mineError ? "" : ' <span class="small muted">— now tap your 2nd hero</span>') + "</div>";
      if (P.mine) html += '<div class="sb-label">YOUR PAIR</div>' + pairRow(P.mine, true);
      if (P.mineError) html += '<p class="small sug-why bad">' + ui.escapeHtml(P.mineError) + "</p>";
      if (P.partners.length) html += '<div class="sb-label">BEST PARTNERS FOR ' + P.first.name.toUpperCase() + "</div>" + P.partners.map(function (p) { return pairRow(p); }).join("");
    }
    if (P.best.length && !P.first) html += '<div class="sb-label">BEST PAIRS</div>' + P.best.map(function (p) { return pairRow(p); }).join("");
    return html + "</div>";
  }

  function part(r, key) { return r.parts.find(function (p) { return p.key === key; }); }
  function stripSign(t) { return String(t || "").replace(/^[+–] /, ""); }

  // First good (+) or bad (–) reason about how the hero fits the team
  function fitReason(r, sign) {
    const keys = ["combo", "composition", "synergy", "strategy", "powerSpike", "lane"];
    for (let i = 0; i < keys.length; i++) {
      const p = part(r, keys[i]);
      if (!p) continue;
      const hit = p.reasons.find(function (t) { return t.indexOf(sign + " ") === 0; });
      if (hit) return stripSign(hit);
    }
    return "";
  }

  // "Early pick: META counts more" — what matters most right now
  function phaseChip(r, kind) {
    if (kind === "ban") return '<span class="phase-chip">Ban phase · targets their likely picks</span>';
    if (!r || !r.phase) return "";
    const text = { early: "Early pick · META & safe picks count more", mid: "Mid draft · balanced", late: "Late pick · counters count more" }[r.phase];
    return '<span class="phase-chip phase-' + r.phase + '">' + text + "</span>";
  }

  /* Team balance in one line: damage mix, frontline, CC, timing, strategy, lanes.
     Problems are shown in red so the player sees what the team still needs. */
  function balanceLine(allyIds, enemyIds, open) {
    if (!allyIds.length) return "First pick — anything fits";
    const A = MLBB.teamAnalysis.analyzeTeam(allyIds);
    const En = MLBB.teamAnalysis.analyzeTeam(enemyIds);
    function item(text, ok) { return '<span class="bal ' + (ok ? "ok" : "need") + '">' + text + "</span>"; }
    const d = A.damage;
    const fmt = function (v) { return String(Math.round(v * 10) / 10); };
    const parts = [
      item(fmt(d.physical) + " phys / " + fmt(d.magic) + " magic", !(allyIds.length >= 2 && (d.physical === 0 || d.magic === 0))),
      item(A.max.tank >= 2 ? "frontline ✓" : "needs frontline", A.max.tank >= 2),
      item(A.total.cc >= MLBB.rules.COMPOSITION.ccTarget ? "CC ✓" : "CC low", A.total.cc >= MLBB.rules.COMPOSITION.ccTarget),
      item(A.spikeLabel + " game" + (En.count ? " vs " + En.spikeLabel : ""), true)
    ];
    if (A.mainStyle) {
      const C = MLBB.rules.STRATEGY_COUNTERS;
      const beaten = En.mainStyle && C[En.mainStyle] === A.mainStyle;
      parts.push(item(A.mainStyle + (En.mainStyle ? " vs " + En.mainStyle : ""), !beaten));
    }
    if (open.length) parts.push(item("need " + open.join(", "), true));
    return parts.join(" ");
  }

  /* 👁 What the enemy will probably pick next (from their bans, picks and META),
     and a warning when they banned one of the player's comfort heroes. */
  function enemyStrip(info) {
    if (info.kind !== "pick" && info.kind !== "ban") return "";
    // Picks: the enemy of the advised team. Bans: the team the bans are against.
    const enemy = other(info.team);
    const list = MLBB.recommender.predictPicks(info.draft, enemy).slice(0, 4);
    let html = "";
    if (list.length) {
      html += '<div class="enemy-strip"><b>👁 ' + TEAM[enemy] + " LIKELY NEXT:</b>" + list.map(function (p) {
        const h = MLBB.heroById[p.heroId];
        return '<span class="pattern-chip" data-hero="' + p.heroId + '" title="' + ui.escapeHtml(p.why.join(" · ") || "META pick rate + open lanes") + '">' +
          ui.avatar(h, "sm") + h.name + (p.why.length ? " <i>⚑</i>" : "") + "</span>";
      }).join("") + "</div>";
      // Why (visible, phones have no hover): what their bans / picks say
      const whys = [];
      list.forEach(function (p) { p.why.forEach(function (w) { if (whys.length < 2) whys.push("⚑ " + w); }); });
      if (whys.length) html += '<p class="small enemy-why">' + ui.escapeHtml(whys.join(" · ")) + "</p>";
    }
    if (MLBB.myComfort) {
      const bannedMine = (E.getTeam(info.draft, enemy).bans || []).filter(function (id) { return MLBB.myComfort.get(id) > 0; });
      if (bannedMine.length) {
        html += '<p class="small enemy-note">⚠ ' + TEAM[enemy] + " banned your comfort hero " +
          bannedMine.map(function (id) { return MLBB.heroById[id].name; }).join(", ") + " — they may be targeting you.</p>";
      }
    }
    return html;
  }

  /* ---------- "Draft complete" dialog: save / later / just testing ---------- */
  // show: false | "ask" (real match?) | "save" (who won?)
  function renderDoneDialog(container, show, team) {
    container.hidden = !show;
    if (!show) { container.innerHTML = ""; return; }
    if (show === "save") {
      container.innerHTML =
        '<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="doneTitle">' +
          '<h2 id="doneTitle">WHO WON?</h2>' +
          (team
            ? '<p>👥 <b>' + ui.escapeHtml(team.name) + '</b> training match — private to your team.</p>' +
              '<fieldset class="winner-field"><legend>Your team played as</legend>' +
                '<label class="win-blue"><input type="radio" name="ourSide" value="blue"> Blue side</label>' +
                '<label class="win-red"><input type="radio" name="ourSide" value="red"> Red side</label>' +
              "</fieldset>"
            : '<p class="muted small">Tap the winner. The result is saved and teaches META, combos and counters for everyone.</p>') +
          '<div class="modal-actions">' +
            '<button class="btn btn-primary btn-blue" data-winner="blue">🔵 Blue team won</button>' +
            '<button class="btn btn-primary btn-red" data-winner="red">🔴 Red team won</button>' +
            '<button class="btn" data-done="later">Not now</button>' +
          "</div>" +
        "</div>";
      return;
    }
    container.innerHTML =
      '<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="doneTitle">' +
        '<h2 id="doneTitle">DRAFT COMPLETE</h2>' +
        '<p>Is this a <b>real match</b> you are going to play?<br>' +
        '<span class="muted small">Only saved results are used to learn combos and META. Test drafts are never saved.</span></p>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-primary" data-done="save">📝 Yes — save the result now</button>' +
          '<button class="btn" data-done="later">⏳ Yes — I\'ll save it after the match</button>' +
          '<button class="btn" data-done="practice">🧪 No — just testing, don\'t save</button>' +
        "</div>" +
      "</div>";
  }

  /* ---------- Always-visible action bar (bottom of the screen) ---------- */
  function renderActionBar(container, info) {
    const h = info.hero;
    // Some teams leave a ban unused (or the timer runs out): skip it
    const skipBtn = '<button class="btn ab-skip" id="skipBanBtn" title="This team does not ban this time">⏭ Skip ban</button>';
    let html;
    if (info.draftDone && info.practice) {
      html = '<span class="ab-text">🧪 Practice draft — not saved, not used for learning.</span>' +
        '<button class="btn" id="openSaveBtn" title="Played it after all? Save who won">📝 Save anyway</button>' +
        '<button class="btn" id="newDraftBtn">New draft</button>';
    } else if (info.draftDone) {
      html = '<span class="ab-text">✅ Draft complete. Played the match? Save who won so the suggestions learn.</span>' +
        '<button class="btn btn-primary" id="openSaveBtn">📝 Save result</button>' +
        '<button class="btn" id="newDraftBtn">New draft</button>';
    } else if (!h) {
      html = '<span class="ab-text"><b class="c-' + info.stepTeam + '">' + TEAM[info.stepTeam] + " " + info.stepType.toUpperCase() +
        "</b> · tap a hero or a suggestion</span>";
      if (info.stepType === "ban") html += skipBtn;
    } else {
      const btn = info.available
        ? '<button class="btn btn-primary btn-' + info.stepTeam + ' ab-lock" id="lockBtn" data-hero="' + h.id + '">' +
          (info.stepType === "ban" ? "BAN " : "PICK ") + h.name.toUpperCase() + "</button>"
        : '<button class="btn" disabled>Already used</button>';
      // Double pick: pin this hero as the first of a pair, or pick both at once
      let pairBtn = "";
      if (info.pairFirst && info.available && info.pairFirst !== h.id) {
        pairBtn = '<button class="btn btn-primary btn-' + info.stepTeam + '" id="pickBothBtn" data-pair="' + info.pairFirst + "," + h.id + '" title="Pick ' +
          MLBB.heroById[info.pairFirst].name + " and " + h.name + '">PICK BOTH</button>';
      } else if (info.pairable && !info.pairFirst) {
        pairBtn = '<button class="btn" id="pairBtn" title="Choose a 2nd hero and check the pair">＋ Pair</button>';
      }
      html = ui.avatar(h, "sm") +
        '<span class="ab-text"><b>' + h.name + "</b> " + (info.result ? ui.scoreBadge(info.result) : "") +
        ' <a href="#selectedCard" class="ab-link">details</a></span>' + pairBtn + btn +
        (info.stepType === "ban" ? skipBtn : "") +
        '<button class="ab-close" id="clearSelBtn" title="Clear selection">✕</button>';
    }
    container.innerHTML = '<div class="ab-inner">' + html + "</div>";
  }

  /* ---------- Simple hero lists: Best combo / Strong against / Countered by ----------
     usable(heroId) = still available AND fits an open lane of the advised team */
  function heroList(title, hint, list, usable) {
    const shown = list.filter(function (x) { return usable(x.heroId); }).slice(0, 4);
    return '<div class="simple-list"><div class="sl-head"><b>' + title + '</b><span class="muted small">' + hint + "</span></div>" +
      (shown.length ? shown.map(function (x) {
        return '<span class="pattern-chip" data-hero="' + x.heroId + '">' + ui.avatar(MLBB.heroById[x.heroId], "sm") +
          MLBB.heroById[x.heroId].name + " <i>" + pct(x.stats.rawRate) + "</i></span>";
      }).join("") : '<span class="muted small">No available hero with enough games</span>') + "</div>";
  }

  /* ---------- Selected hero card ----------
     info = { hero, result, kind, team, proStats, proTier, usable }      */
  function renderSelected(container, info) {
    const h = info.hero;
    if (!h) {
      container.innerHTML = '<div class="card-head"><h3>HERO DETAILS</h3></div>' +
        '<p class="muted">Tap any hero to see its details here.</p>';
      return;
    }
    const PA = MLBB.proAnalysis;
    const s = info.proStats;
    const myTiers = MLBB.myTiers ? MLBB.myTiers.allFor(h.id) : {};   // { lane: tier }

    // 1. Who is this hero (short)
    const head =
      '<div class="hd-head">' + ui.avatar(h, "xl") +
        "<div><h4>" + h.name + (info.proTier ? ' <span class="tier-badge tier-' + info.proTier + '" title="META tier">' + info.proTier + "</span>" : "") + "</h4>" +
        '<div class="tags">' +
          h.roles.map(function (r) { return '<span class="tag">' + r + "</span>"; }).join("") +
          '<span class="tag">' + h.lanes.join(" / ") + "</span>" +
          '<span class="tag tag-' + h.damage.toLowerCase() + '">' + h.damage + "</span>" +
          Object.keys(myTiers).map(function (l) { return '<span class="tag">Your tier: ' + l + " " + myTiers[l] + "</span>"; }).join("") +
        "</div>" +
        (s ? '<p class="small hd-rates">Picked <b>' + pct(s.pickRate) + "</b> · Banned <b>" + pct(s.banRate) + "</b> · Wins <b>" + pct(s.winRate) + "</b>" +
          (s.patchChange ? ' · <span class="c-' + s.patchChange.type + '">' + s.patchChange.type + " in patch " + s.patchChange.patch + "</span>" : "") + "</p>" : "") +
        comfortPicker(h.id) +
        "</div>" +
      "</div>";

    // 2. Simple lists from recorded games
    const lists = s ? '<div class="simple-lists">' +
      heroList("Best combo", "win % together", PA.partners(h.id, 60), info.usable) +
      heroList("Strong against", h.name + "'s win %", PA.strongAgainst(h.id, 60), info.usable) +
      heroList("Countered by", "their win % vs " + h.name, PA.counteredBy(h.id, 60), info.usable) +
      '<p class="muted small">Only heroes still available for ' + TEAM[info.listTeam] + "'s open lanes.</p>" +
      "</div>" : "";

    // 3. Score: number + short tags, full breakdown folded away
    let scoreHtml = "";
    if (info.result) {
      const r = info.result;
      const forText = info.kind === "ban" ? "How strong it is for " + TEAM[other(info.team)] : "Score for " + TEAM[info.team];
      scoreHtml =
        '<div class="score-head">' + ui.scoreBadge(r) + "<div><b>" + COLOR_TEXT[r.color] + "</b>" +
        '<span class="muted small">' + forText + (r.lane ? " · would play " + r.lane : "") + "</span>" +
        '<div class="sug-tags">' + tagHtml(shortTags(r, info.kind)) + "</div></div></div>" +
        '<details class="fold"><summary>Why this score? (full breakdown)</summary><div class="breakdown">' + r.parts.map(function (p) {
          const w = p.max ? Math.max(0, Math.min(100, (Math.abs(p.points) / p.max) * 100)) : 0;
          const sign = p.bonus && p.points > 0 ? "+" : "";
          return '<div class="part' + (p.bonus ? " part-bonus" : "") + '">' +
            '<div class="part-head"><span>' + p.label + "</span><b>" + sign + p.points + " / " + p.max + "</b></div>" +
            '<div class="bar"><i class="' + (p.points < 0 ? "neg" : "") + '" style="width:' + w + '%"></i></div>' +
            "<ul>" + p.reasons.map(function (t) { return "<li>" + ui.escapeHtml(t) + "</li>"; }).join("") + "</ul>" +
            "</div>";
        }).join("") + "</div></details>";
    }

    // 4. Ratings folded away
    const stats = MLBB.STAT_NAMES.map(function (st) {
      return '<div class="stat-row"><span>' + STAT_LABELS[st] + '</span><div class="bar"><i style="width:' +
        (h.stats[st] / 3 * 100) + '%"></i></div><b>' + h.stats[st] + "</b></div>";
    }).join("");
    const more = '<details class="fold"><summary>Hero ratings & info</summary><div class="hd-more">' +
      '<p class="small"><b>Playstyle:</b> ' + h.playstyles.join(", ") + " · <b>Power spike:</b> " + h.spike + " game · <b>Speciality:</b> " +
      h.specialities.join(", ") + (h.traits.length ? " · <b>Traits:</b> " + h.traits.join(", ") : "") + "</p>" +
      (h.verify ? '<p class="warn-text small">New hero — ratings are early estimates.</p>' : "") +
      '<div class="hero-stats">' + stats + "</div></div></details>";

    container.innerHTML = '<div class="card-head"><h3>HERO DETAILS</h3></div>' + head + scoreHtml + lists + more;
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
    renderActionBar: renderActionBar,
    renderDoneDialog: renderDoneDialog,
    renderAnalysis: renderAnalysis
  };
})();
