/* =====================================================================
   HERO GRID UI  (js/ui/heroGrid.js)
   Draws the filter dropdowns and the grid of hero portraits.
   ===================================================================== */

(function () {
  const ui = MLBB.ui;

  // Fill the lane / role / playstyle dropdowns from the data (runs once)
  function initFilters() {
    function addOptions(selectId, values) {
      const select = document.getElementById(selectId);
      values.forEach(function (v) {
        const opt = document.createElement("option");
        opt.value = v; opt.textContent = v;
        select.appendChild(opt);
      });
    }
    addOptions("laneFilter", MLBB.LANES);
    addOptions("roleFilter", MLBB.ROLES);
  }

  // Does a hero pass the current filters?
  function matchesFilters(h, f) {
    if (f.search && h.name.toLowerCase().indexOf(f.search.toLowerCase()) === -1) return false;
    if (f.lane && h.lanes.indexOf(f.lane) === -1) return false;
    if (f.role && h.roles.indexOf(f.role) === -1) return false;
    if (f.damage && h.damage !== f.damage) return false;
    if (f.style && h.playstyles.indexOf(f.style) === -1) return false;
    return true;
  }

  // Who used this hero? -> { label, cls } or null
  function usageOf(draft, heroId) {
    const a = draft.actions.find(function (x) { return x.heroId === heroId; });
    if (!a) return null;
    if (a.type === "ban") return { label: "BANNED", cls: "is-banned" };
    return { label: a.team.toUpperCase(), cls: "is-picked-" + a.team };
  }

  /* scoreMap: { heroId: scoreResult } for the team that is acting now  */
  function renderGrid(container, draft, filters, selectedId, scoreMap, sortBy) {
    let heroes = MLBB.heroes.filter(function (h) { return matchesFilters(h, filters); });

    if (sortBy === "score") {
      heroes = heroes.slice().sort(function (a, b) {
        const sa = scoreMap[a.id] ? scoreMap[a.id].total : -1;
        const sb = scoreMap[b.id] ? scoreMap[b.id].total : -1;
        return sb - sa || a.name.localeCompare(b.name);  // banned/picked heroes (no score) go last
      });
    }

    if (!heroes.length) {
      container.innerHTML = '<p class="muted empty">No heroes match these filters.</p>';
      return;
    }

    container.innerHTML = heroes.map(function (h) {
      const used = usageOf(draft, h.id);
      const classes = ["hero-tile"];
      if (used) classes.push("used", used.cls);
      if (h.id === selectedId) classes.push("selected");
      return '<button class="' + classes.join(" ") + '" data-hero="' + h.id + '" title="' + h.name + " — " + h.lanes.join("/") + '">' +
        ui.avatar(h, "md") +
        '<span class="tile-name">' + h.name + "</span>" +
        (used ? '<span class="tile-status">' + used.label + "</span>" : ui.scoreBadge(scoreMap[h.id])) +
        "</button>";
    }).join("");
  }

  MLBB.heroGrid = {
    initFilters: initFilters,
    renderGrid: renderGrid
  };
})();
