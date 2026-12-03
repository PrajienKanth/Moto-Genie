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

    var GREETING = "Hi, I'm Moto Genie. Ask me about a car or bike, compare two vehicles, or search by price and power.";

    /* ---------- safe text rendering (shared with the answer pages: no stray asterisks) ---------- */
    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function renderRich(text) {
        if (window.MotoAI) { return window.MotoAI.toHtml(text); }
        return "<p>" + escapeHtml(String(text).replace(/\*/g, "")) + "</p>";
    }

    /* ---------- storage (best effort; chat still works without it) ---------- */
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

    /* ---------- UI helpers ---------- */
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
        list.appendChild(el);
        scrollDown();
        return el;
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

    /* ---------- sending ---------- */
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
        var timer = setTimeout(function () { if (controller) { controller.abort(); } }, 45000);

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
                    history.push({ role: "bot", text: r.data.response });
                    addMessage("bot", r.data.response);
                    save();
                } else {
                    var msg = (r.data && (r.data.error || r.data.response)) ||
                        (r.status === 429 ? "Too many requests. Please wait a moment." : r.status === 403 ? "Your session expired. Please refresh the page." : "Something went wrong.");
                    addMessage("error", msg, { retry: function () { request(text); } });
                }
            })
            .catch(function (err) {
                typing.remove();
                var msg = err && err.name === "AbortError" ? "That took too long." : "Can't reach Moto Genie. Check your connection.";
                addMessage("error", msg, { retry: function () { request(text); } });
            })
            .finally(function () { clearTimeout(timer); setBusy(false); if (isOpen()) { input.focus(); } });
    }

    function reset() {
        history = [];
        try { sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
        list.innerHTML = "";
        addMessage("bot", GREETING);
        suggestions.hidden = false;
        fetch("/chat/reset", { method: "POST", credentials: "same-origin", headers: { "X-CSRFToken": csrfToken } }).catch(function () { /* server memory expires on its own */ });
    }

    /* ---------- events ---------- */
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

    /* ---------- init ---------- */
    try { if (localStorage.getItem(SEEN_KEY)) { toggle.classList.add("seen"); } } catch (e) { /* ignore */ }
    history = load();
    if (history.length) {
        history.forEach(function (m) { addMessage(m.role === "user" ? "user" : "bot", m.text); });
        suggestions.hidden = true;
    } else {
        addMessage("bot", GREETING);
    }
})();
