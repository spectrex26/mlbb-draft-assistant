/* =====================================================================
   META TAB UI  (js/ui/metaPanel.js)
   Draws the "META Tier List" tab:
     1. Tier list S-F per role or lane, from ALL recorded games combined
     2. Winning combos (pairs and trios) found in recorded games
   and the "My Heroes" tab: comfort heroes + My Tier List (score bonuses)
   ===================================================================== */

(function () {
  const ui = MLBB.ui;
  const PATCH_ICON = { buff: "▲", nerf: "▼", revamp: "✦", adjust: "•" };

  function pct(v) { return Math.round(v * 100) + "%"; }

  function heroChip(s) {
    const h = MLBB.heroById[s.heroId];
    const change = s.patchChange
      ? '<i class="patch-mark patch-' + s.patchChange.type + '" title="' + s.patchChange.type + " in " + s.patchChange.patch + '">' +
        PATCH_ICON[s.patchChange.type] + "</i>" : "";
    const title = h.name + " — META " + s.metaScore + "/100 · picked " + pct(s.pickRate) + " · banned " + pct(s.banRate) +
      " · wins " + pct(s.winRate) + (s.lowData ? " · few games" : "");
    return '<button class="meta-hero' + (s.lowData ? " low-data" : "") + '" data-hero="' + h.id + '" title="' + ui.escapeHtml(title) + '">' +
      ui.avatar(h, "sm") + "<span>" + h.name + "</span><b>" + s.metaScore + "</b>" + change + "</button>";
  }

  function comboRow(c) {
    return '<li class="combo-row">' +
      c.heroes.map(function (id) {
        return '<span class="combo-hero meta-hero-link" data-hero="' + id + '">' + ui.avatar(MLBB.heroById[id], "sm") + MLBB.heroById[id].name + "</span>";
      }).join('<span class="muted">+</span>') +
      '<b class="combo-rate">' + pct(c.stats.rawRate) + '</b><span class="muted small">' + c.stats.n + " games</span></li>";
  }

  // Drag board for ONE lane: columns S-F + "Not ranked". Heroes are moved by tierDrag.js.
  // Shows the heroes that play this lane (+ any other hero already ranked here,
  // or every hero when showAll is ticked).
  function tierBoard(lane, showAll) {
    const mine = MLBB.myTiers.forLane(lane);
    const heroes = MLBB.heroes
      .filter(function (h) { return showAll || mine[h.id] || h.lanes.indexOf(lane) !== -1; })
      .slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    function chip(h) {
      return '<div class="tl-hero" data-tl-hero="' + h.id + '" title="' + ui.escapeHtml(h.name) + '">' +
        ui.avatar(h, "sm") + "<span>" + h.name + "</span></div>";
    }
    function inTier(t) { return heroes.filter(function (h) { return (mine[h.id] || "") === t; }).map(chip).join(""); }
    return '<div class="tl-board">' + MLBB.myTiers.TIERS.map(function (t) {
        const pts = MLBB.rules.BONUS.myTier[t];
        return '<div class="tl-col" data-tier-drop="' + t + '">' +
          '<div class="tl-head tier-' + t + '">' + t + '<small>' + (pts > 0 ? "+" : "") + pts + "</small></div>" +
          '<div class="tl-items">' + inTier(t) + "</div></div>";
      }).join("") + "</div>" +
      '<div class="tl-pool" data-tier-drop="">' +
        '<div class="tl-pool-head">Not ranked — drag a hero into a tier (on a phone: hold, then drag · or tap a hero, then tap a tier)</div>' +
        '<div class="tl-items">' + inTier("") + "</div></div>";
  }

  // Comfort stars for every hero (filtered by the same role filter); comfort heroes first
  function comfortEditor(filterRole) {
    const mine = MLBB.myComfort.load();
    const heroes = MLBB.heroes
      .filter(function (h) { return !filterRole || h.roles.indexOf(filterRole) !== -1; })
      .slice().sort(function (a, b) { return (Number(mine[b.id]) || 0) - (Number(mine[a.id]) || 0) || a.name.localeCompare(b.name); });
    const opts = [["0", "–"], ["1", "★"], ["2", "★★"], ["3", "★★★"]];
    return '<div class="tier-editor">' + heroes.map(function (h) {
      const cur = String(Number(mine[h.id]) || 0);
      return '<label class="tier-edit' + (cur !== "0" ? " has-tier comfort-" + cur : "") + '">' + ui.avatar(h, "sm") +
        "<span>" + h.name + "</span>" +
        '<select class="my-comfort-select" data-hero="' + h.id + '">' +
        opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
        "</select></label>";
    }).join("") + "</div>";
  }

  function renderMetaTab(container, groupBy) {
    const PA = MLBB.proAnalysis;
    if (PA && !PA.hasData() && MLBB.team && MLBB.team.current() && !MLBB.team.usesPro()) {
      container.innerHTML = '<p class="muted">🔒 This team uses <b>its own matches only</b> (no pro player data), and none are saved yet. ' +
        "Save your scrim results after each draft and the tier list will build up from them.</p>";
      return;
    }
    if (!PA || !PA.hasData()) {
      container.innerHTML = '<p class="muted">No recorded games loaded. Run tools\\fetch-pro-matches.ps1 and tools\\build-pro-data.ps1.</p>';
      return;
    }
    const stats = PA.compute();
    const list = PA.tierList(groupBy);
    // Rank mode: only matches of the chosen rank tier are used (never all ranks mixed)
    const rankInfo = stats.scope && MLBB.draftModes.RANK_TIERS ? MLBB.draftModes.RANK_TIERS[stats.scope.tier] : null;
    const rankText = stats.scope ? " of rank " + ui.escapeHtml(rankInfo ? rankInfo.label : stats.scope.tier) + " only" : "";
    const groups = Object.keys(list);

    const patchInfo = stats.newPatches.map(function (p) {
      const byType = { buff: [], nerf: [], revamp: [], adjust: [] };
      Object.keys(p.changes).forEach(function (id) { byType[p.changes[id]].push(MLBB.heroById[id].name); });
      return "<div><b>Patch " + p.name + "</b> (" + p.release + ") — prediction applied: " +
        (byType.buff.length ? '<span class="c-buff">▲ buff: ' + byType.buff.join(", ") + "</span> " : "") +
        (byType.nerf.length ? '<span class="c-nerf">▼ nerf: ' + byType.nerf.join(", ") + "</span> " : "") +
        (byType.revamp.length ? '<span class="c-revamp">✦ revamp: ' + byType.revamp.join(", ") + "</span> " : "") +
        (byType.adjust.length ? '<span class="muted">• adjusted: ' + byType.adjust.join(", ") + "</span>" : "") + "</div>";
    }).join("");

    const header = "<tr><th></th>" + groups.map(function (g) { return "<th>" + g + "</th>"; }).join("") + "</tr>";
    const rows = ["S", "A", "B", "C", "D", "E", "F"].map(function (tier, i) {
      return '<tr><th class="tier-label tier-' + tier + '">' + tier + "</th>" + groups.map(function (g) {
        return "<td>" + list[g][i].heroes.map(heroChip).join("") + "</td>";
      }).join("") + "</tr>";
    }).join("");

    container.innerHTML =
      // ---- 1. Tier list ----
      '<div class="meta-controls">' +
        '<div class="seg" id="metaGroupSeg">' +
          '<button data-group="role"' + (groupBy === "role" ? ' class="active"' : "") + ">By role</button>" +
          '<button data-group="lane"' + (groupBy === "lane" ? ' class="active"' : "") + ">By lane</button>" +
        "</div>" +
      "</div>" +
      '<p class="small muted">From <b>' + stats.games + "</b> recorded games played in the <b>latest " +
        (stats.window ? stats.window.count + " patches (" + stats.window.fromPatch + " → " + stats.window.toPatch + ")" : "patches") +
        "</b>" + (stats.teamOnly
          ? ": <b>🔒 your team's matches only</b> (pro player data is turned off for this team)"
          : ", all regions combined: " + stats.proGames + " pro games (latest season of MPL ID, MPL PH, MPL MY, MTC Türkiye + the latest international event: " + ui.escapeHtml((MLBB.proData && MLBB.proData.regions && MLBB.proData.regions.INTL) || "?") + ")") +
        (stats.team
          ? " + <b>" + stats.teamGames + " training matches of 👥 " + ui.escapeHtml(stats.team.name) + "</b> (Team Mode: public matches not used)"
          : (stats.userGames ? " + <b>" + stats.userGames + " logged matches" + rankText + "</b>" : " + logged matches" + rankText + " (none yet)")) +
        (stats.teamOnly ? "" : ". <b>Newest pro game: " + ui.escapeHtml(MLBB.proData && MLBB.proData.collected || "?") + "</b>") +
        ". Heroes that are picked and banned the most rank highest. Hover a hero for its numbers. " +
        'Source: <a href="https://liquipedia.net/mobilelegends" target="_blank" rel="noopener">Liquipedia</a> (CC-BY-SA 3.0).</p>' +
      (patchInfo ? '<div class="patch-box">' + patchInfo + "</div>" : "") +
      '<div class="tier-scroll"><table class="tier-table"><thead>' + header + "</thead><tbody>" + rows + "</tbody></table></div>" +
      '<p class="small muted"><b>How tiers are made:</b> META score = 55 × pick+ban presence + 30 × win rate + 15 × trend ± latest-patch prediction ' +
        "(a small buff +4 / nerf −4 guess right after a patch, which fades as post-patch games come in and is gone after " + MLBB.proAnalysis.SETTINGS.PATCH_FADE_GAMES + " games — then only real data counts). Inside each " + groupBy + ": S = top 10%, A 15%, B 20%, C 20%, D 15%, E 10%, F 10%. " +
        "Faded heroes have few games. An estimate from recorded games, not an official tier list.</p>" +

      // ---- 2. Winning combos ----
      "<h4>WINNING COMBOS (same team)</h4>" +
      '<p class="small muted">Combos with the best win rate in recorded games (pairs: at least ' + PA.SETTINGS.MIN_PAIR_GAMES +
        " games, trios: at least " + PA.SETTINGS.MIN_TRIO_GAMES + "). When your team has part of a combo, the rest gets a <b>combo bonus</b>; " +
        "when the enemy has part of it, the rest gets a <b>steal-pick bonus</b> and appears in ban suggestions.</p>" +
      '<div class="combo-cols"><div><b class="small">Trios</b><ul class="combo-list">' + PA.topCombos("trio", 10).map(comboRow).join("") + "</ul></div>" +
      '<div><b class="small">Pairs</b><ul class="combo-list">' + PA.topCombos("pair", 10).map(comboRow).join("") + "</ul></div></div>" +
      '<p class="small muted">Set your own tier list and comfort heroes in the <b>My Heroes</b> tab.</p>';
  }

  /* ---------- MY HEROES tab: comfort heroes + my tier list ---------- */
  // opts = { role (comfort filter), lane (tier list lane), showAll (tier list: every hero) }
  function renderMyHeroesTab(container, opts) {
    const roleOptions = ['<option value="">All roles</option>'].concat(MLBB.ROLES.map(function (r) {
      return '<option value="' + r + '"' + (opts.role === r ? " selected" : "") + ">" + r + "</option>";
    })).join("");
    const lane = opts.lane;

    container.innerHTML =
      // ---- 1. My tier list (one per lane) ----
      "<h4>MY TIER LIST</h4>" +
      '<p class="small muted">A hero can be strong in one lane and weak in another (e.g. Fredrinn: Jungle A, Roam D), so every lane ' +
        "has its own tier list. Choose a lane, then sort its heroes. The number under each tier is the bonus it adds to suggestions " +
        "(the hero's best tier among the lanes your team still has open). Saved in this browser.</p>" +
      '<div class="seg tl-lanes">' + MLBB.LANES.map(function (l) {
        const n = MLBB.myTiers.count(l);
        return '<button data-tier-lane="' + l + '"' + (l === lane ? ' class="active"' : "") + ">" + l +
          (n ? ' <small class="muted">' + n + "</small>" : "") + "</button>";
      }).join("") + "</div>" +
      '<div class="meta-controls">' +
        '<button class="btn btn-small" id="copyTiersBtn">Start ' + lane + ' from the META tier list</button>' +
        '<button class="btn btn-small btn-danger" id="clearTiersBtn">Clear ' + lane + "</button>" +
        '<label class="small muted"><input type="checkbox" id="tierShowAll"' + (opts.showAll ? " checked" : "") + "> Show heroes from other lanes too</label>" +
      "</div>" +
      tierBoard(lane, opts.showAll) +

      // ---- 2. My comfort heroes ----
      "<h4>MY COMFORT HEROES</h4>" +
      '<p class="small muted">Heroes you play well. A hero you master often beats a META hero you rarely play. ' +
        "Your picks get: ★ +" + MLBB.rules.BONUS.comfort[1] + ", ★★ +" + MLBB.rules.BONUS.comfort[2] + ", ★★★ +" + MLBB.rules.BONUS.comfort[3] +
        ". In your ban suggestions they go <b>down</b> by the same amount (don't ban your own hero). " +
        "“Your team” is the team chosen in <b>For:</b> above the suggestions. You have <b>" + MLBB.myComfort.count() + "</b> comfort heroes.</p>" +
      '<div class="meta-controls"><label class="small muted">Show role ' +
        '<select id="tierFilterSelect">' + roleOptions + "</select></label></div>" +
      comfortEditor(opts.role);
  }

  MLBB.metaPanel = { renderMetaTab: renderMetaTab, renderMyHeroesTab: renderMyHeroesTab };
})();
