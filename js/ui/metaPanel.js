/* =====================================================================
   META TIER LIST UI  (js/ui/metaPanel.js)
   Draws the "META Tier List" tab: S-F tiers per role or lane, built
   from pro games (js/logic/proAnalysis.js).
   ===================================================================== */

(function () {
  const ui = MLBB.ui;
  const PATCH_ICON = { buff: "▲", nerf: "▼", revamp: "✦", adjust: "•" };

  function pct(v) { return Math.round(v * 100) + "%"; }

  // Region dropdown (also used in the recommendations card)
  function regionSelect(id, current) {
    const regions = (MLBB.proData && MLBB.proData.regions) || {};
    return '<select id="' + id + '" title="Which pro region to learn from">' +
      '<option value="ALL"' + (current === "ALL" ? " selected" : "") + ">Pro data: all regions</option>" +
      Object.keys(regions).map(function (k) {
        return '<option value="' + k + '"' + (current === k ? " selected" : "") + ">" + regions[k] + "</option>";
      }).join("") + "</select>";
  }

  function heroChip(s) {
    const h = MLBB.heroById[s.heroId];
    const change = s.patchChange
      ? '<i class="patch-mark patch-' + s.patchChange.type + '" title="' + s.patchChange.type + " in " + s.patchChange.patch + '">' +
        PATCH_ICON[s.patchChange.type] + "</i>" : "";
    const title = h.name + " — META " + s.metaScore + "/100 · pick " + pct(s.pickRate) + " · ban " + pct(s.banRate) +
      " · win " + pct(s.winRate) + (s.lowData ? " · few pro games" : "");
    return '<button class="meta-hero' + (s.lowData ? " low-data" : "") + '" data-hero="' + h.id + '" title="' + ui.escapeHtml(title) + '">' +
      ui.avatar(h, "sm") + '<span>' + h.name + "</span><b>" + s.metaScore + "</b>" + change + "</button>";
  }

  function renderMetaTab(container, region, groupBy) {
    const PA = MLBB.proAnalysis;
    if (!PA || !PA.hasData()) {
      container.innerHTML = '<p class="muted">No pro match data loaded. Run tools\\fetch-pro-matches.ps1 and tools\\build-pro-data.ps1.</p>';
      return;
    }
    const stats = PA.compute(region);
    const list = PA.tierList(region, groupBy);
    const groups = Object.keys(list);

    // Patch summary: patches the data hasn't absorbed yet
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
      '<div class="meta-controls">' +
        regionSelect("metaRegionSelect", region) +
        '<div class="seg" id="metaGroupSeg">' +
          '<button data-group="role"' + (groupBy === "role" ? ' class="active"' : "") + ">By role</button>" +
          '<button data-group="lane"' + (groupBy === "lane" ? ' class="active"' : "") + ">By lane</button>" +
        "</div>" +
      "</div>" +
      '<p class="small muted">Based on <b>' + stats.games + "</b> pro games (" + stats.firstDate + " → " + stats.lastDate +
        "). Recent games count more; games before a hero's buff/nerf count less. Hover a hero for its numbers. " +
        "Source: <a href=\"https://liquipedia.net/mobilelegends\" target=\"_blank\" rel=\"noopener\">Liquipedia</a> (CC-BY-SA 3.0).</p>" +
      (patchInfo ? '<div class="patch-box">' + patchInfo + "</div>" : "") +
      '<div class="tier-scroll"><table class="tier-table"><thead>' + header + "</thead><tbody>" + rows + "</tbody></table></div>" +
      '<p class="small muted"><b>How tiers are made:</b> META score = 55 × pick+ban presence + 30 × win rate + 15 × trend ± latest-patch prediction ' +
        "(buff +8, nerf −8, revamp +4). Inside each " + groupBy + ": S = top 10%, A 15%, B 20%, C 20%, D 15%, E 10%, F 10%. " +
        "Faded heroes have few pro games. This is an estimate from past pro games, not an official tier list.</p>";
  }

  MLBB.metaPanel = {
    renderMetaTab: renderMetaTab,
    regionSelect: regionSelect
  };
})();
