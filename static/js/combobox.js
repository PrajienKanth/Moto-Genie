/* Simple searchable dropdown for every <input list="..."> on the page.
   The existing <datalist> stays the data source (other scripts rebuild it).

   - Typing shows names that START with the text, A to Z (b / B -> BMW, Bajaj ...).
     An exact match (e.g. "bmw") is listed first.
   - If nothing starts with the text, it falls back to a word that starts with it,
     then to a match anywhere.
   - Clicking an empty or already chosen field shows the full A to Z list.
   - Keys: Up / Down, Enter, Esc. The popup is small, scrolls inside itself and is
     zoom-aware, so it also works on 2K / 4K screens. */
(function () {
    "use strict";

    var MAX_SHOWN = 300;
    var uid = 0;

    function norm(s) { return String(s || "").trim().toLowerCase(); }
    function sortKey(isCompany, value) { return isCompany ? value : value.replace(/^\s*\d{4}\s+/, ""); }
    function byName(a, b) { return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }); }
    function words(text) { return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }

    function enhance(input) {
        var listId = input.getAttribute("list");
        var datalist = listId && document.getElementById(listId);
        if (!datalist) { return; }

        var id = "mg-cb-" + (++uid);
        var isCompany = /company/i.test(input.id);
        var pop = document.createElement("div");
        pop.className = "mg-cb";
        pop.id = id;
        pop.setAttribute("role", "listbox");
        document.body.appendChild(pop);

        input.removeAttribute("list");
        input.setAttribute("role", "combobox");
        input.setAttribute("aria-autocomplete", "list");
        input.setAttribute("aria-expanded", "false");
        input.setAttribute("aria-controls", id);
        input.setAttribute("autocomplete", "off");

        var items = [];
        var active = -1;
        var isOpen = false;
        var typed = false;        // true while the list is filtered by what the user typed
        var internal = false;     // true while we dispatch events ourselves

        function allOptions() {
            return Array.prototype.map.call(datalist.options, function (o) { return o.value; })
                .filter(function (v) { return v && !/^\s*\d{4}\s*$/.test(v); });   // drop junk "2019" entries
        }

        function match(opts, q) {
            var list = opts.filter(function (o) { return sortKey(isCompany, o).toLowerCase().indexOf(q) === 0; });
            if (!list.length) {
                list = opts.filter(function (o) {
                    return words(sortKey(isCompany, o)).some(function (w) { return w.indexOf(q) === 0; });
                });
            }
            if (!list.length) { list = opts.filter(function (o) { return o.toLowerCase().indexOf(q) !== -1; }); }
            // the option equal to the typed text goes first
            list.sort(function (a, b) {
                var ea = norm(a) === q ? 0 : 1, eb = norm(b) === q ? 0 : 1;
                return ea - eb || byName(sortKey(isCompany, a), sortKey(isCompany, b));
            });
            return list;
        }

        /* The page may be zoomed (html { zoom } on 2K / 4K screens). Rects are in screen pixels,
           CSS lengths are in zoomed pixels, so convert with the real zoom factor. */
        function zoom() {
            var w = input.offsetWidth;
            return w ? (input.getBoundingClientRect().width / w) || 1 : 1;
        }

        var direction = "down";   // chosen once when the list opens, so it never jumps while typing

        // Make room below the field by scrolling the page a little. Flip above only if that is impossible.
        function chooseDirection() {
            var z = zoom();
            var r = input.getBoundingClientRect();
            var vv = window.visualViewport;
            var screenH = vv ? vv.height : window.innerHeight;
            var want = Math.min((window.innerWidth <= 600 * z ? 240 : 280) * z, 260 * z);
            var below = screenH - r.bottom - 10 * z;

            if (below < want) {
                var maxScroll = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
                var shift = Math.max(0, Math.min(want - below, maxScroll));
                if (shift > 0) { window.scrollBy(0, shift); r = input.getBoundingClientRect(); below = screenH - r.bottom - 10 * z; }
            }
            var above = r.top - 10 * z;
            direction = below < Math.min(want, 160 * z) && above > below ? "up" : "down";
        }

        function place() {
            var z = zoom();
            var r = input.getBoundingClientRect();
            var vv = window.visualViewport;
            var screenH = vv ? vv.height : window.innerHeight;
            var cap = (window.innerWidth <= 600 * z ? 240 : 280) * z;          // screen px
            var room = Math.max(120 * z, Math.min(cap, direction === "up" ? r.top - 10 * z : screenH - r.bottom - 10 * z));

            pop.style.width = (r.width / z) + "px";
            pop.style.left = (Math.max(r.left, 6 * z) / z) + "px";
            pop.style.maxHeight = (room / z) + "px";
            if (direction === "up") {
                pop.style.top = "auto";
                pop.style.bottom = ((screenH - r.top + 4 * z) / z) + "px";
            } else {
                pop.style.bottom = "auto";
                pop.style.top = ((r.bottom + 4 * z) / z) + "px";
            }
        }

        function setActive(i, scroll) {
            var nodes = pop.querySelectorAll(".mg-cb-item");
            if (nodes[active]) { nodes[active].classList.remove("active"); }
            active = i;
            if (nodes[i]) {
                nodes[i].classList.add("active");
                input.setAttribute("aria-activedescendant", nodes[i].id);
                if (scroll) { nodes[i].scrollIntoView({ block: "nearest" }); }
            } else {
                input.removeAttribute("aria-activedescendant");
            }
        }

        function render() {
            var opts = allOptions().sort(function (a, b) { return byName(sortKey(isCompany, a), sortKey(isCompany, b)); });
            var q = typed ? norm(input.value) : "";
            var list = q ? match(opts, q) : opts;
            var current = norm(input.value);

            items = list.slice(0, MAX_SHOWN);
            pop.textContent = "";

            items.forEach(function (value, i) {
                var row = document.createElement("div");
                row.className = "mg-cb-item" + (!q && norm(value) === current ? " current" : "");
                row.id = id + "-" + i;
                row.setAttribute("role", "option");
                row.dataset.value = value;

                var key = sortKey(isCompany, value);
                var at = q ? key.toLowerCase().indexOf(q) : -1;
                if (at >= 0) {
                    var offset = value.length - key.length;          // skip a leading year
                    var s = offset + at;
                    row.appendChild(document.createTextNode(value.slice(0, s)));
                    var mark = document.createElement("mark");
                    mark.textContent = value.slice(s, s + q.length);
                    row.appendChild(mark);
                    row.appendChild(document.createTextNode(value.slice(s + q.length)));
                } else {
                    row.textContent = value;
                }
                pop.appendChild(row);
            });

            var note = "";
            if (!opts.length) {
                note = isCompany ? "No companies available" : "Select a company first";
            } else if (!list.length) {
                note = "No match for “" + input.value.trim() + "”";
            } else if (list.length > MAX_SHOWN) {
                note = "Showing " + MAX_SHOWN + " of " + list.length + ". Keep typing to narrow.";
            }
            if (note) {
                var n = document.createElement("div");
                n.className = "mg-cb-note";
                n.textContent = note;
                pop.appendChild(n);
            }

            active = -1;
            var start = items.length && q ? 0 : -1;
            if (!q) { start = items.findIndex(function (v) { return norm(v) === current; }); }
            place();
            setActive(start, false);
            if (start >= 0) {
                var cur = pop.querySelectorAll(".mg-cb-item")[start];
                if (cur) { pop.scrollTop = Math.max(0, cur.offsetTop - pop.clientHeight / 2); }
            } else {
                pop.scrollTop = 0;
            }
        }

        function open() {
            if (!isOpen) {
                chooseDirection();
                isOpen = true;
                pop.classList.add("open");
                input.setAttribute("aria-expanded", "true");
            }
            render();
        }

        function close() {
            if (!isOpen) { return; }
            isOpen = false;
            typed = false;
            pop.classList.remove("open");
            input.setAttribute("aria-expanded", "false");
            input.removeAttribute("aria-activedescendant");
        }

        function choose(value) {
            internal = true;
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.dispatchEvent(new Event("change", { bubbles: true }));
            internal = false;
            close();
            if (/^company/.test(input.id)) {                       // after a company, go to its model field
                var next = document.getElementById(input.id.replace("company", "model"));
                if (next && next !== input) { next.focus(); }
            }
        }

        function openFull() { typed = false; open(); }

        input.addEventListener("focus", openFull);
        input.addEventListener("click", function () { if (!isOpen) { openFull(); } });
        input.addEventListener("input", function () {
            if (internal) { return; }
            typed = true;
            open();
        });

        input.addEventListener("keydown", function (e) {
            var k = e.key;
            if (k === "ArrowDown" || k === "ArrowUp") {
                e.preventDefault();
                if (!isOpen) { openFull(); return; }
                if (!items.length) { return; }
                var d = k === "ArrowDown" ? 1 : -1;
                setActive(active < 0 ? (d > 0 ? 0 : items.length - 1) : (active + d + items.length) % items.length, true);
            } else if (k === "Enter") {
                if (isOpen && active >= 0 && items[active] !== undefined) {
                    e.preventDefault();
                    choose(items[active]);
                }
            } else if (k === "Escape") {
                if (isOpen) { e.preventDefault(); close(); }
            } else if (k === "Tab") {
                close();
            }
        });

        pop.addEventListener("mousedown", function (e) { e.preventDefault(); });      // keep focus in the input
        pop.addEventListener("click", function (e) {
            var row = e.target.closest(".mg-cb-item");
            if (row) { choose(row.dataset.value); }
        });
        pop.addEventListener("mousemove", function (e) {
            var row = e.target.closest(".mg-cb-item");
            if (!row) { return; }
            var idx = Array.prototype.indexOf.call(pop.querySelectorAll(".mg-cb-item"), row);
            if (idx !== active) { setActive(idx, false); }
        });

        var wrap = input.parentElement;
        var icon = wrap && wrap.querySelector(":scope > i");
        if (icon) {
            icon.addEventListener("mousedown", function (e) {
                e.preventDefault();
                if (isOpen) { close(); } else { input.focus(); openFull(); }
            });
        }

        document.addEventListener("pointerdown", function (e) {
            if (isOpen && e.target !== input && !pop.contains(e.target) && !(icon && icon.contains(e.target))) { close(); }
        });
        window.addEventListener("resize", function () { if (isOpen) { place(); } });
        window.addEventListener("scroll", function () { if (isOpen) { place(); } }, true);
        if (window.visualViewport) {
            window.visualViewport.addEventListener("resize", function () { if (isOpen) { place(); } });
        }
    }

    function init() {
        Array.prototype.forEach.call(document.querySelectorAll("input[list]"), enhance);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
