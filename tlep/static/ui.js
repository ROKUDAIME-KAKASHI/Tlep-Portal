/* Framer Motion (vanilla Motion engine) UI choreography + 21st.dev-style spotlight interactions.
   Respects prefers-reduced-motion and degrades cleanly when Motion is unavailable. */
(function () {
  "use strict";
  var M = window.Motion;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var canMove = Boolean(M && M.animate && !reduce);
  var EASE = [0.22, 1, 0.36, 1];

  function animateBars(root) {
    if (!canMove) return;
    var bars = (root || document).querySelectorAll(".score-bar i, .prog-bar i, .tlep-bar i");
    if (!bars.length) return;
    bars.forEach(function (el) {
      if (el.dataset.mBar) return;
      el.dataset.mBar = "1";
      el.style.transformOrigin = "left center";
    });
    M.animate(bars, { scaleX: [0, 1] }, { duration: 0.65, delay: M.stagger(0.025, { start: 0.08 }), ease: EASE });
  }

  function animateCounts(root) {
    if (!canMove) return;
    (root || document).querySelectorAll(".tlep-totals b").forEach(function (el) {
      if (el.dataset.mCount) return;
      var raw = el.textContent.trim();
      var m = raw.match(/^(\d+)(%?)$/);
      if (!m) return;
      el.dataset.mCount = "1";
      var target = Number(m[1]), suffix = m[2];
      if (!target) return;
      M.animate(0, target, {
        duration: 0.55,
        ease: EASE,
        onUpdate: function (v) { el.textContent = Math.round(v) + suffix; }
      });
    });
  }

  function animateRing(root) {
    if (!canMove) return;
    (root || document).querySelectorAll(".ring").forEach(function (el) {
      var raw = getComputedStyle(el).getPropertyValue("--p").trim();
      var target = parseFloat(raw);
      if (!isFinite(target) || target <= 0) return;
      var num = el.querySelector("b"), endN = num ? Number(num.textContent.trim()) : 0;
      el.style.setProperty("--p", "0");
      M.animate(0, 1, {
        duration: 0.85,
        delay: 0.1,
        ease: EASE,
        onUpdate: function (t) {
          el.style.setProperty("--p", (target * t).toFixed(2));
          if (num && isFinite(endN)) num.textContent = String(Math.round(endN * t));
        }
      });
    });
  }

  function wireSpotlight() {
    if (reduce) return;
    document.addEventListener("pointermove", function (e) {
      var card = e.target.closest && e.target.closest(".work, .tlep-totals > div, .prog-row");
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty("--mx", (e.clientX - r.left) + "px");
      card.style.setProperty("--my", (e.clientY - r.top) + "px");
    }, { passive: true });
  }

  function boot() {
    wireSpotlight();
    if (!canMove) return;

    // Single orchestrated entrance on page load
    var tiles = document.querySelectorAll(".tlep-totals > div");
    if (tiles.length) {
      M.animate(tiles, { opacity: [0, 1], y: [10, 0] }, { duration: 0.42, delay: M.stagger(0.045), ease: EASE });
    }
    var works = document.querySelectorAll(".works > .work");
    if (works.length) {
      M.animate(works, { opacity: [0, 1], y: [12, 0] }, { duration: 0.42, delay: M.stagger(0.04, { start: 0.08 }), ease: EASE });
    }
    var door = document.querySelector(".door");
    if (door) {
      M.animate(door, { opacity: [0, 1], y: [14, 0], scale: [0.985, 1] }, { duration: 0.5, ease: EASE });
      var steps = door.querySelectorAll(".door-how li");
      if (steps.length) {
        M.animate(steps, { opacity: [0, 1], x: [-10, 0] }, { duration: 0.4, delay: M.stagger(0.06, { start: 0.14 }), ease: EASE });
      }
    }
    var stepItems = document.querySelectorAll(".steps-row li");
    if (stepItems.length) {
      M.animate(stepItems, { opacity: [0, 1], y: [6, 0] }, { duration: 0.35, delay: M.stagger(0.05), ease: EASE });
    }
    var repTop = document.querySelector(".rep-top");
    if (repTop) {
      M.animate(repTop, { opacity: [0, 1], y: [10, 0] }, { duration: 0.45, ease: EASE });
    }
    var authCard = document.querySelector("main > .card");
    if (authCard) {
      M.animate(authCard, { opacity: [0, 1], y: [12, 0], scale: [0.99, 1] }, { duration: 0.42, ease: EASE });
    }

    animateCounts(document);
    animateBars(document);
    animateRing(document);

    // Subtle transition when switching tabs or filters
    document.addEventListener("click", function (e) {
      var tab = e.target.closest && e.target.closest("[data-tab]");
      if (!tab) return;
      var pane = document.querySelector('[data-pane="' + tab.dataset.tab + '"]');
      if (pane && !pane.hidden) {
        M.animate(pane, { opacity: [0, 1], y: [8, 0] }, { duration: 0.28, ease: EASE });
      }
    });
  }

  window.TLEPMotion = {
    toastIn: function (el) {
      if (!canMove || !el) return;
      M.animate(el, { opacity: [0, 1], y: [18, 0], scale: [0.95, 1] }, { duration: 0.32, ease: EASE });
    },
    toastOut: function (el, done) {
      if (!canMove || !el) { done(); return; }
      var ctrl = M.animate(el, { opacity: [1, 0], x: [0, 18], scale: [1, 0.96] }, { duration: 0.18, ease: "easeIn" });
      if (ctrl && ctrl.finished) ctrl.finished.then(done, done);
      else setTimeout(done, 190);
    },
    popBadge: function (el) {
      if (!canMove || !el || el.hidden) return;
      M.animate(el, { scale: [1, 1.24, 1] }, { duration: 0.35, ease: EASE });
    },
    refreshInbox: function (list) {
      if (!canMove || !list) return;
      var first = list.querySelector("li");
      if (first) M.animate(first, { opacity: [0, 1], y: [-6, 0] }, { duration: 0.32, ease: EASE });
      animateBars(list);
    },
    refreshTotals: function (box) {
      if (!canMove || !box) return;
      animateCounts(box);
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
