/* Moto Genie chat assistant: talks to POST /chat and POST /chat/reset */
(function () {
    "use strict";

    var toggle = document.getElementById("chat-toggle-button");
    var panel = document.getElementById("mg-chat-panel");
    if (!toggle || !panel) { return; }

    var list = document.getElementById("mg-chat-messages");
    var form = document.getElementById("mg-chat-form");
    var input = document.getElementById("mg-chat-input");
    var sendBtn = document.getElementById("mg-chat-send");
    var suggestions = document.getElementById("mg-chat-suggestions");
    var csrfToken = panel.getAttribute("data-csrf") || "";
    var STORE_KEY = "motoGenieChat.v1";
    var SEEN_KEY = "motoGenieChat.seen";
    var MAX_STORED = 40;
    var busy = false;
    var history = [];           // [{role: "user"|"bot", text}]

    var GREETING = "Hi, I'm Moto Genie. Ask me about a car or bike, compare two vehicles, or say what you need, like \"recommend a bike for a hill trip\".";

    // Safe text rendering (shared with the answer pages: no stray asterisks)
    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function renderRich(text) {
        if (window.MotoAI) { return window.MotoAI.toHtml(text); }
        return "<p>" + escapeHtml(String(text).replace(/\*/g, "")) + "</p>";
    }

    // Storage (best effort; chat still works without it)
    function save() {
        try { sessionStorage.setItem(STORE_KEY, JSON.stringify(history.slice(-MAX_STORED))); } catch (e) { /* ignore */ }
    }
    function load() {
        try {
            var raw = sessionStorage.getItem(STORE_KEY);
            var parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.filter(function (m) { return m && typeof m.text === "string"; }) : [];
        } catch (e) { return []; }
    }

    /* UI helpers */
    function scrollDown() { list.scrollTop = list.scrollHeight; }

    function addMessage(role, text, opts) {
        var el = document.createElement("div");
        el.className = "mg-msg " + role;
        if (role === "user") { el.textContent = text; } else { el.innerHTML = renderRich(text); }
        if (opts && opts.retry) {
            var btn = document.createElement("button");
            btn.type = "button"; btn.className = "mg-retry"; btn.textContent = "Try again";
            btn.addEventListener("click", function () { el.remove(); opts.retry(); });
            el.appendChild(btn);
        }
        if (opts && opts.actions && opts.actions.length) { el.appendChild(buildActions(opts.actions)); }
        list.appendChild(el);
        scrollDown();
        return el;
    }

    // Buttons under an answer that open the matching page (details already filled in)
    function safeUrl(url) { return typeof url === "string" && url.charAt(0) === "/" && url.charAt(1) !== "/"; }
    function buildActions(actions) {
        var box = document.createElement("div");
        box.className = "mg-actions";
        actions.forEach(function (a) {
            if (!a || !safeUrl(a.url) || !a.label) { return; }
            var link = document.createElement("a");
            link.className = "mg-action" + (a.primary ? " primary" : "");
            link.href = a.url;
            link.textContent = a.label;
            box.appendChild(link);
        });
        return box;
    }

    // "Opening ..." notice with a few seconds to cancel before the page changes
    function autoNavigate(url, label) {
        if (!safeUrl(url)) { return; }
        var note = document.createElement("div");
        note.className = "mg-msg bot mg-nav-note";
        var secs = 4, timerId;
        var text = document.createElement("span");
        var stay = document.createElement("button");
        stay.type = "button"; stay.className = "mg-retry"; stay.textContent = "Stay here";
        note.appendChild(text); note.appendChild(stay);
        function paintNote() { text.textContent = "Opening " + (label || "the page") + " in " + secs + "s... "; }
        paintNote();
        list.appendChild(note); scrollDown();
        stay.addEventListener("click", function () { clearInterval(timerId); note.remove(); });
        timerId = setInterval(function () {
            secs -= 1;
            if (secs <= 0) { clearInterval(timerId); window.location.href = url; } else { paintNote(); }
        }, 1000);
    }

    function showTyping() {
        var el = document.createElement("div");
        el.className = "mg-msg bot";
        el.setAttribute("aria-label", "Moto Genie is typing");
        el.innerHTML = '<span class="mg-typing"><i></i><i></i><i></i></span>';
        list.appendChild(el); scrollDown();
        return el;
    }

    function setBusy(state) {
        busy = state;
        sendBtn.disabled = state;
        input.disabled = false;
    }

    function autosize() {
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 110) + "px";
    }

    function setOpen(open) {
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.setAttribute("aria-label", open ? "Close Moto Genie assistant" : "Open Moto Genie assistant");
        panel.setAttribute("aria-hidden", open ? "false" : "true");
        if (open) {
            toggle.classList.add("seen");
            try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) { /* ignore */ }
            panel.hidden = false;
            requestAnimationFrame(function () { requestAnimationFrame(function () { panel.classList.add("open"); }); });
            setTimeout(function () { input.focus(); scrollDown(); }, 160);
        } else {
            panel.classList.remove("open");
            setTimeout(function () { if (!panel.classList.contains("open")) { panel.hidden = true; } }, 260);
            toggle.focus();
        }
    }
    function isOpen() { return panel.classList.contains("open"); }

    // Sending
    function send(text) {
        text = (text || "").trim();
        if (!text || busy) { return; }
        if (text.length > 2000) { addMessage("error", "Please keep your message under 2000 characters."); return; }

        suggestions.hidden = true;
        history.push({ role: "user", text: text });
        addMessage("user", text);
        save();
        request(text);
    }

    function request(text) {
        setBusy(true);
        var typing = showTyping();
        var controller = ("AbortController" in window) ? new AbortController() : null;
        var timer = setTimeout(function () { if (controller) { controller.abort(); } }, 75000);
        // Tell the user the answer is slow instead of leaving only the dots.
        var slowTimer = setTimeout(function () {
            if (typing.parentNode) { typing.innerHTML += '<small class="mg-slow">Still working on it...</small>'; scrollDown(); }
        }, 8000);

        fetch("/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
            credentials: "same-origin",
            body: JSON.stringify({ message: text }),
            signal: controller ? controller.signal : undefined
        })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (data) { return { ok: res.ok, status: res.status, data: data }; });
            })
            .then(function (r) {
                typing.remove();
                if (r.ok && r.data && r.data.response) {
                    var actions = Array.isArray(r.data.actions) ? r.data.actions : [];
                    history.push({ role: "bot", text: r.data.response, actions: actions });
                    addMessage("bot", r.data.response, { actions: actions });
                    if (r.data.navigate) {
                        var primary = actions.filter(function (a) { return a.primary; })[0];
                        autoNavigate(r.data.navigate, primary ? primary.label.replace(/^Open /, "") : "");
                    }
                    save();
                } else {
                    var msg = (r.data && (r.data.error || r.data.response)) ||
                        (r.status === 429 ? "Too many requests. Please wait a moment." : r.status === 403 ? "Your session expired. Please refresh the page." : "Something went wrong.");
                    addMessage("error", msg, { retry: function () { request(text); } });
                }
            })
            .catch(function (err) {
                typing.remove();
                var msg = err && err.name === "AbortError" ? "Moto Genie is taking longer than usual. Please try again." : "Can't reach Moto Genie. Check your connection.";
                addMessage("error", msg, { retry: function () { request(text); } });
            })
            .finally(function () { clearTimeout(timer); clearTimeout(slowTimer); setBusy(false); if (isOpen()) { input.focus(); } });
    }

    function reset() {
        history = [];
        try { sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
        list.innerHTML = "";
        addMessage("bot", GREETING);
        suggestions.hidden = false;
        fetch("/chat/reset", { method: "POST", credentials: "same-origin", headers: { "X-CSRFToken": csrfToken } }).catch(function () { /* server memory expires on its own */ });
    }

    // Events
    toggle.addEventListener("click", function () { setOpen(!isOpen()); });
    document.getElementById("mg-chat-close").addEventListener("click", function () { setOpen(false); });
    document.getElementById("mg-chat-reset").addEventListener("click", reset);

    form.addEventListener("submit", function (e) {
        e.preventDefault();
        var text = input.value;
        input.value = ""; autosize();
        send(text);
    });
    input.addEventListener("input", autosize);
    input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    });
    suggestions.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (b) { send(b.textContent); }
    });
    document.addEventListener("click", function (e) {
        var opener = e.target.closest("[data-open-chat]");
        if (opener) { e.preventDefault(); if (!isOpen()) { setOpen(true); } }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && isOpen()) { setOpen(false); } });

    // Init
    try { if (localStorage.getItem(SEEN_KEY)) { toggle.classList.add("seen"); } } catch (e) { /* ignore */ }
    history = load();
    if (history.length) {
        history.forEach(function (m) { addMessage(m.role === "user" ? "user" : "bot", m.text, { actions: m.actions }); });
        suggestions.hidden = true;
    } else {
        addMessage("bot", GREETING);
    }
})();
