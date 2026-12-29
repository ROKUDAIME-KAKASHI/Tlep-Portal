/* Asks every 20 seconds what is new, and shows it on the open page: for the Office a TLEP that came in, for a
   department what the Office decided. */
(function () {
  "use strict";
  var url = document.body.dataset.news, known = null, box = document.getElementById("toasts");
  if (!url) return;
  function toast(item) {
    var a = document.createElement("a"), x = document.createElement("button"), t = document.createElement("div");
    a.href = item.url; a.textContent = item.text;
    x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", "Close");
    x.addEventListener("click", function () {
      if (window.TLEPMotion) window.TLEPMotion.toastOut(t, function () { t.remove(); });
      else t.remove();
    });
    t.className = "toast"; t.append(a, x); box.append(t);
    if (window.TLEPMotion) window.TLEPMotion.toastIn(t);
  }
  function totals() {                          // the numbers over the list, as the page has them now
    fetch(location.href, { credentials: "same-origin" }).then(function (r) { return r.text(); }).then(function (h) {
      var now = new DOMParser().parseFromString(h, "text/html").querySelector(".tlep-totals"), old = document.querySelector(".tlep-totals");
      if (now && old) { old.replaceWith(now); if (window.TLEPMotion) window.TLEPMotion.refreshTotals(now); }
    }).catch(function () {});
  }
  function ask() {
    if (document.hidden) return;
    fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } }).then(function (r) {
      if (!r.ok || r.redirected) throw 0;
      return r.json();
    }).then(function (d) {
      var badge = document.getElementById("waiting"), list = document.getElementById("inbox");
      if (badge && "count" in d) {
        var changed = badge.textContent !== String(d.count);
        badge.textContent = d.count; badge.hidden = !d.count;
        if (changed && window.TLEPMotion) window.TLEPMotion.popBadge(badge);
      }
      if (known) {
        var fresh = d.items.filter(function (i) { return !known.has(i.key); });
        fresh.slice(0, 3).forEach(toast);
        if (list && fresh.length && !list.contains(document.activeElement)) {
          list.innerHTML = d.html; list.classList.add("came");
          if (window.TLEPMotion) window.TLEPMotion.refreshInbox(list);
          totals();
        }
      }
      known = new Set(d.items.map(function (i) { return i.key; }));
    }).catch(function () { /* the next one asks again */ });
  }
  ask(); setInterval(ask, 20000);
  document.addEventListener("visibilitychange", ask);
})();
