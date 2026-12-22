/* Moto Genie fuel-cost calculator. */
(function () {
    "use strict";

    var KM_PER_MILE = 1.609344;
    var SYMBOLS = { INR: "₹", USD: "$", EUR: "€", GBP: "£" };
    var LOCALES = { INR: "en-IN", USD: "en-US", EUR: "de-DE", GBP: "en-GB" };

    function $(id) { return document.getElementById(id); }

    function money(value, currency) {
        var text;
        try {
            text = value.toLocaleString(LOCALES[currency] || "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        } catch (e) {
            text = value.toFixed(2);
        }
        return (SYMBOLS[currency] || "") + " " + text;
    }

    function number(value) {
        return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
    }

    function priceUnitFor(fuel, effUnit) {
        if (fuel === "electric") { return "kWh"; }
        if (effUnit === "mpg") { return "US gallon"; }
        if (fuel === "gas") { return "kg"; }
        return "litre";
    }

    function fuelNameFor(fuel) {
        return { petrol: "petrol", diesel: "diesel", gas: "gas", electric: "electricity" }[fuel] || "fuel";
    }

    // Messages
    var errorBox = null;

    function showError(message) {
        if (!errorBox) {
            errorBox = document.createElement("div");
            errorBox.className = "error";
            errorBox.setAttribute("role", "alert");
            errorBox.style.marginBottom = "1rem";
            errorBox.appendChild(document.createElement("p"));
            var anchor = $("loader");
            anchor.parentNode.insertBefore(errorBox, anchor);
        }
        errorBox.firstChild.textContent = message;
        errorBox.style.display = message ? "block" : "none";
    }

    function markInvalid(input, bad) {
        if (input) { input.setAttribute("aria-invalid", bad ? "true" : "false"); input.style.borderColor = bad ? "#ff7b7b" : ""; }
    }

    // The calculation
    function compute(v) {
        var distanceKm = v.distanceUnit === "ml" ? v.distance * KM_PER_MILE : v.distance;
        var energy;                      // litres, gallons, kg or kWh used
        var perKm;                       // energy used per km (litre or kWh)

        if (v.effUnit === "mpg") {
            energy = (distanceKm / KM_PER_MILE) / v.efficiency;          // US gallons
            perKm = energy / distanceKm;
        } else {
            if (v.effUnit === "km/l") { perKm = 1 / v.efficiency; }
            else if (v.effUnit === "l/100km") { perKm = v.efficiency / 100; }
            else { perKm = v.efficiency; }                                // kWh/km
            energy = perKm * distanceKm;
        }
        return { energy: energy, cost: energy * v.price, costPerKm: (energy * v.price) / distanceKm, distanceKm: distanceKm };
    }

    function read() {
        return {
            fuel: $("fuelType").value,
            effUnit: $("efficiencyUnit").value,
            distanceUnit: $("distanceUnit").value,
            currency: $("currency").value,
            efficiency: parseFloat($("fuelEfficiency").value),
            distance: parseFloat($("distance").value),
            price: parseFloat($("price").value)
        };
    }

    function validate(v) {
        var fields = { efficiency: $("fuelEfficiency"), distance: $("distance"), price: $("price") };
        Object.keys(fields).forEach(function (k) { markInvalid(fields[k], false); });

        function fail(input, message) { markInvalid(input, true); input.focus(); showError(message); return false; }

        if (v.fuel === "electric" && v.effUnit !== "kWh/km") {
            return fail($("fuelEfficiency"), "For an electric vehicle, choose the kWh/km efficiency unit.");
        }
        if (v.fuel !== "electric" && v.effUnit === "kWh/km") {
            return fail($("fuelEfficiency"), "kWh/km is only for electric vehicles. Choose km/l, mpg or l/100km, or switch the fuel type to Electric.");
        }
        if (!isFinite(v.efficiency) || v.efficiency <= 0) { return fail(fields.efficiency, "Enter the vehicle efficiency as a number greater than 0."); }
        if (!isFinite(v.distance) || v.distance <= 0) { return fail(fields.distance, "Enter the travel distance as a number greater than 0."); }
        if (!isFinite(v.price) || v.price < 0) { return fail(fields.price, "Enter the fuel or electricity price (0 or more)."); }
        showError("");
        return true;
    }

    var timer = null;

    function calculateCost() {
        try {
            runCalculation();
        } catch (error) {
            $("loader").style.display = "none";
            showError("Something went wrong: " + error.message);
        }
    }

    function runCalculation() {
        var v = read();
        var loader = $("loader");
        var box = $("resultBox");
        if (!validate(v)) { box.style.display = "none"; return; }

        var r = compute(v);
        clearTimeout(timer);
        box.style.display = "none";
        loader.style.display = "flex";

        timer = setTimeout(function () {
            loader.style.display = "none";
            $("totalCost").textContent = money(r.cost, v.currency);
            var unit = v.fuel === "electric" ? "kWh" : (v.effUnit === "mpg" ? "gallons" : (v.fuel === "gas" ? "kg" : "litres"));
            var distText = number(v.distance) + (v.distanceUnit === "ml" ? " miles" : " km");
            var lines = [
                "For " + distText + " you need about " + number(r.energy) + " " + unit + " of " + fuelNameFor(v.fuel) +
                    ", which works out to " + money(r.costPerKm, v.currency) + " per km.",
                "A round trip of the same distance would cost about " + money(r.cost * 2, v.currency) + ".",
                "If the price rises by 10%, the trip would cost " + money(r.cost * 1.1, v.currency) + ".",
                "This is an estimate. Real mileage changes with traffic, speed and load."
            ];
            var content = box.querySelector(".fuel-result-content");
            Array.prototype.slice.call(content.querySelectorAll("p")).forEach(function (old) { old.remove(); });
            lines.forEach(function (line, index) {
                var paragraph = document.createElement("p");
                paragraph.textContent = line;
                if (index === lines.length - 1) { paragraph.className = "fuel-result-note"; }
                content.appendChild(paragraph);
            });
            box.style.display = "flex";
            box.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 350);
    }

    window.calculateCost = calculateCost;

    // Hints
    function updateHint() {
        var hint = $("priceHint");
        if (!hint) {
            hint = document.createElement("small");
            hint.id = "priceHint";
            hint.style.cssText = "display:block;margin-top:8px;color:rgba(255,255,255,.6);font:400 13px/1.4 Lexend,sans-serif;";
            $("price").closest(".fuel-input-group").insertAdjacentElement("afterend", hint);
        }
        hint.textContent = "Price per " + priceUnitFor($("fuelType").value, $("efficiencyUnit").value) + ".";
    }

    // Moving between fields
    var autoChange = false;
    var ORDER = ["fuelType", "fuelEfficiency", "efficiencyUnit", "distance", "distanceUnit", "price", "currency"];

    function focusTarget(id) {
        if (id === "calc") { var b = document.querySelector(".fuel-calculate-button"); if (b) { b.focus(); } return; }
        var el = $(id);
        if (!el) { return; }
        if (el.type === "hidden") {
            var btn = el.closest(".fuel-field").querySelector("[data-dropdown][data-input='" + id + "'] [data-dropdown-button]");
            if (btn) { btn.focus(); }
        } else {
            el.focus();
            if (el.select) { el.select(); }
        }
    }

    function nextId(id) {
        var i = ORDER.indexOf(id);
        return i === -1 || i === ORDER.length - 1 ? "calc" : ORDER[i + 1];
    }

    function wire() {
        // Enter in a number field moves to the next field; Enter in the price field calculates.
        [["fuelEfficiency", "distance"], ["distance", "price"]].forEach(function (pair) {
            $(pair[0]).addEventListener("keydown", function (e) {
                if (e.key === "Enter") { e.preventDefault(); focusTarget(pair[1]); }
            });
        });
        $("price").addEventListener("keydown", function (e) {
            if (e.key === "Enter") { e.preventDefault(); calculateCost(); }
        });

        // Stop letters like "e" and signs in the number fields.
        ["fuelEfficiency", "distance", "price"].forEach(function (id) {
            var input = $(id);
            input.setAttribute("inputmode", "decimal");
            input.addEventListener("keydown", function (e) {
                if (["e", "E", "+", "-"].indexOf(e.key) !== -1) { e.preventDefault(); }
            });
            input.addEventListener("input", function () { markInvalid(input, false); showError(""); });
        });

        // Dropdowns: keyboard use, and after choosing with the keyboard jump to the next field.
        document.querySelectorAll("[data-dropdown]").forEach(function (dd) {
            var button = dd.querySelector("[data-dropdown-button]");
            var options = Array.prototype.slice.call(dd.querySelectorAll(".moto-dropdown-option"));
            var id = dd.getAttribute("data-input");

            button.addEventListener("keydown", function (e) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    if (!dd.classList.contains("open")) { button.click(); }
                    var active = dd.querySelector(".moto-dropdown-option.active") || options[0];
                    setTimeout(function () { active.focus(); }, 40);     // wait until the menu is visible
                }
            });

            options.forEach(function (option, index) {
                option.addEventListener("keydown", function (e) {
                    if (e.key === "ArrowDown") { e.preventDefault(); options[(index + 1) % options.length].focus(); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); options[(index - 1 + options.length) % options.length].focus(); }
                    else if (e.key === "Escape") { dd.classList.remove("open"); button.focus(); }
                });
                option.addEventListener("click", function (e) {
                    if (e.detail === 0 && !autoChange) {      // chosen with the keyboard
                        setTimeout(function () { focusTarget(nextId(id)); }, 0);
                    }
                });
            });
        });

        $("calculateButton").addEventListener("click", calculateCost);

        $("fuelType").addEventListener("change", function () {
            // Switching to or from electric picks a matching efficiency unit.
            var wantUnit = $("fuelType").value === "electric" ? "kWh/km" : ($("efficiencyUnit").value === "kWh/km" ? "km/l" : null);
            if (wantUnit) {
                var opt = document.querySelector("[data-input='efficiencyUnit'] .moto-dropdown-option[data-value='" + wantUnit + "']");
                if (opt) { autoChange = true; opt.click(); autoChange = false; }
            }
            updateHint();
        });
        $("efficiencyUnit").addEventListener("change", updateHint);
        updateHint();
    }

    if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", wire); } else { wire(); }
})();
