/* =====================================================================
   DRAG & DROP FOR "MY TIER LIST"  (js/ui/tierDrag.js)
   ---------------------------------------------------------------------
   Works with a mouse and with fingers (phones):
     - Mouse: press a hero and drag it into a tier (S-F) or back to
       "Not ranked".
     - Finger: press and HOLD a hero for a moment, then drag. (A quick
       swipe still scrolls the page as usual.)
     - Or tap a hero (it lights up), then tap a tier.
   Elements it looks for (drawn by metaPanel.js):
     [data-tl-hero="<id>"]   a hero that can be moved
     [data-tier-drop="S"]    a place to drop it ("" = Not ranked)
   attach(root, onMove) - onMove(heroId, tier) is called after each move.
   ===================================================================== */

(function () {
  const HOLD_MS = 220;      // finger: hold this long before dragging starts
  const MOVE_PX = 6;        // mouse: move this far before dragging starts

  function attach(root, onMove) {
    let press = null;       // { id, el, x, y, touch, timer, dragging, ghost }
    let selected = null;    // hero id chosen by a tap

    function dropTargetAt(x, y) {
      const el = document.elementFromPoint(x, y);
      return el ? el.closest("[data-tier-drop]") : null;
    }

    function highlight(target) {
      root.querySelectorAll(".tl-over").forEach(function (e) { if (e !== target) e.classList.remove("tl-over"); });
      if (target) target.classList.add("tl-over");
    }

    // Near the top/bottom of the screen the page scrolls by itself, so a
    // hero can be dragged to a tier that is off screen (phones)
    function autoScroll() {
      if (!press || !press.dragging) return;
      const edge = 70, y = press.lastY;
      const step = y < edge ? -Math.ceil((edge - y) / 5) : y > innerHeight - edge ? Math.ceil((y - innerHeight + edge) / 5) : 0;
      if (step) { window.scrollBy(0, step); highlight(dropTargetAt(press.lastX, y)); }
      press.raf = requestAnimationFrame(autoScroll);
    }

    function startDrag(x, y) {
      press.dragging = true;
      press.raf = requestAnimationFrame(autoScroll);
      const ghost = press.el.cloneNode(true);
      ghost.className += " tl-ghost";
      document.body.appendChild(ghost);
      press.ghost = ghost;
      press.el.classList.add("tl-dragging");
      moveGhost(x, y);
    }

    function moveGhost(x, y) {
      press.lastX = x; press.lastY = y;
      press.ghost.style.left = (x - press.ghost.offsetWidth / 2) + "px";
      press.ghost.style.top = (y - press.ghost.offsetHeight / 2) + "px";
      highlight(dropTargetAt(x, y));
    }

    function finish() {
      if (!press) return;
      clearTimeout(press.timer);
      cancelAnimationFrame(press.raf);
      if (press.ghost) press.ghost.remove();
      if (press.el) press.el.classList.remove("tl-dragging", "tl-holding");
      highlight(null);
      press = null;
    }

    root.addEventListener("pointerdown", function (e) {
      const el = e.target.closest("[data-tl-hero]");
      if (!el || (e.pointerType === "mouse" && e.button !== 0)) return;
      press = { id: Number(el.dataset.tlHero), el: el, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse" };
      if (press.touch) {
        press.timer = setTimeout(function () {
          if (!press) return;
          el.classList.add("tl-holding");
          startDrag(press.x, press.y);
        }, HOLD_MS);
      } else {
        e.preventDefault();   // no text selection while dragging with a mouse
      }
    });

    document.addEventListener("pointermove", function (e) {
      if (!press) return;
      const far = Math.abs(e.clientX - press.x) > MOVE_PX || Math.abs(e.clientY - press.y) > MOVE_PX;
      if (!press.dragging) {
        if (press.touch) { if (far) finish(); else { press.x = e.clientX; press.y = e.clientY; } return; }   // finger moved early = scroll
        if (!far) return;
        startDrag(e.clientX, e.clientY);
      }
      moveGhost(e.clientX, e.clientY);
    });

    // While a finger is dragging, stop the page from scrolling
    document.addEventListener("touchmove", function (e) {
      if (press && press.dragging) e.preventDefault();
    }, { passive: false });

    document.addEventListener("pointerup", function (e) {
      if (!press) return;
      const p = press;
      if (p.dragging) {
        const target = dropTargetAt(e.clientX, e.clientY);
        finish();
        selected = null;
        if (target) onMove(p.id, target.dataset.tierDrop);
        return;
      }
      finish();
      // A tap: choose this hero (tap again to un-choose)
      selected = selected === p.id ? null : p.id;
      root.querySelectorAll(".tl-selected").forEach(function (x) { x.classList.remove("tl-selected"); });
      if (selected) p.el.classList.add("tl-selected");
    });

    document.addEventListener("pointercancel", finish);

    // Tap on a tier (not on a hero) while a hero is chosen: move it there
    root.addEventListener("click", function (e) {
      if (!selected || e.target.closest("[data-tl-hero]")) return;
      const target = e.target.closest("[data-tier-drop]");
      if (!target) return;
      const id = selected;
      selected = null;
      onMove(id, target.dataset.tierDrop);
    });
  }

  window.MLBB = window.MLBB || {};
  MLBB.tierDrag = { attach: attach };
})();
