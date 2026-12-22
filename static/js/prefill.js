/* Fills a service page from the link's query string, for example
   /bike_specification?company=Yamaha&model=Yamaha%20FZ
   /bike_comparison?company1=..&model1=..&company2=..&model2=..
   /fuel_cost?fuel=diesel&distance=200
   The Moto Genie assistant builds these links. */
(function () {
    "use strict";

    var params = new URLSearchParams(window.location.search);
    if (!Array.from(params.keys()).length) { return; }

    function fire(el) {
        ["input", "change"].forEach(function (type) { el.dispatchEvent(new Event(type, { bubbles: true })); });
    }

    // Set the company first so the model list is rebuilt, then the model.
    var filled = false;
    function fillVehicleFields(pairs) {
        var first = null;
        pairs.forEach(function (pair) {
            var company = document.getElementById(pair[0]);
            var model = document.getElementById(pair[1]);
            var c = params.get(pair[2]), m = params.get(pair[3]);
            if (!company || !model || !c || company.value.trim()) { return; }   // keep values already submitted
            filled = true;
            company.value = c; fire(company);
            if (m) { model.value = m; fire(model); }
            first = first || (m ? null : model);
        });
        return first;
    }

    function ready() {
        var page = window.location.pathname;
        var focusEl = null;

        if (/_specification$/.test(page)) {
            focusEl = fillVehicleFields([["company", "model", "company", "model"]]);
            var q = document.getElementById("user_query");
            if (q && filled) { focusEl = q; }
        } else if (/_comparison$/.test(page)) {
            focusEl = fillVehicleFields([
                ["company1", "model1", "company1", "model1"],
                ["company2", "model2", "company2", "model2"]
            ]);
            var r = document.getElementById("user_requirements");
            if (r && filled && params.get("model1") && params.get("model2")) { focusEl = r; }
        } else if (/fuel_cost$/.test(page)) {
            var fuel = params.get("fuel");
            if (fuel) {
                var opt = document.querySelector('[data-input="fuelType"] .moto-dropdown-option[data-value="' + fuel + '"]');
                if (opt) { opt.click(); }
            }
            [["efficiency", "fuelEfficiency"], ["distance", "distance"], ["price", "price"]].forEach(function (p) {
                var el = document.getElementById(p[1]), v = params.get(p[0]);
                if (el && v && !isNaN(parseFloat(v))) { el.value = v; fire(el); }
            });
            focusEl = document.getElementById(params.get("efficiency") ? "distance" : "fuelEfficiency");
        } else {
            return;
        }

        var anchor = focusEl && focusEl.closest ? (focusEl.closest("form") || focusEl) : null;
        if (anchor && (filled || /fuel_cost$/.test(page)) && anchor.scrollIntoView) { anchor.scrollIntoView({ block: "center" }); }
        if (focusEl && focusEl.focus) { try { focusEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }

    // Wait until the page scripts have set up their model lists.
    if (document.readyState === "complete") { setTimeout(ready, 150); }
    else { window.addEventListener("load", function () { setTimeout(ready, 150); }); }
})();
