// After a form is submitted the page reloads at the top.
// Scroll to the vehicle details (spec pages) or the comparison table (comparison pages).
(function () {
    "use strict";

    var userScrolled = false;

    function go() {
        var target = document.getElementById("vehicleDetails") || document.getElementById("comparisonResults");
        if (!target || userScrolled || window.location.hash) { return; }
        target.scrollIntoView({ behavior: "auto", block: "start" });
    }

    // Stop auto-scrolling as soon as the visitor scrolls on their own.
    ["wheel", "touchmove", "keydown"].forEach(function (name) {
        window.addEventListener(name, function () { userScrolled = true; }, { passive: true, once: true });
    });

    // Scroll early, then again after images and fonts load and move the layout.
    document.addEventListener("DOMContentLoaded", function () { setTimeout(go, 50); });
    window.addEventListener("load", function () { setTimeout(go, 150); });
})();
