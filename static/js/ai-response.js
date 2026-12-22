// Shared helper for every AI answer in Moto Genie.
//   MotoAI.parse(text)      turns the model's text into blocks (headings, paragraphs, lists, tables)
//   MotoAI.toHtml(text)     safe HTML for the chat widget
//   MotoAI.attach(options)  formats an answer and adds read-aloud, PDF and Word buttons
// Markdown symbols (**, "* ", ###) become real structure, so no asterisks are shown, spoken or printed.
(function (global) {
    "use strict";

    if (global.MotoAI) { return; }   // loaded twice (page + chat widget)

    
    // Parsing
    

    function escapeHtml(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }

    // "a **b** c" -> [{text:"a ", b:false}, {text:"b", b:true}, ...] with stray symbols removed.
    function runs(text) {
        var out = [];
        String(text).split(/(\*\*[^*]+\*\*)/).forEach(function (piece) {
            if (!piece) { return; }
            var bold = /^\*\*[^*]+\*\*$/.test(piece);
            var clean = piece.replace(/^\*\*|\*\*$/g, "").replace(/[*`]/g, "").replace(/^#+\s*/, "");
            if (clean) { out.push({ text: clean, b: bold }); }
        });
        return out;
    }

    function plain(text) {
        return runs(text).map(function (r) { return r.text; }).join("").replace(/\s+/g, " ").trim();
    }

    function splitRow(line) {
        return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); });
    }

    function parse(raw) {
        var lines = String(raw == null ? "" : raw).replace(/\r/g, "").split("\n");
        var blocks = [];
        var list = null;
        var table = null;

        function flush() {
            if (list) { blocks.push(list); list = null; }
            if (table) { blocks.push(table); table = null; }
        }

        lines.forEach(function (line) {
            var t = line.trim();
            var m;

            if (!t) { flush(); return; }
            if (/^[-*_=]{3,}$/.test(t)) { flush(); return; }

            if (/^\|.*\|$/.test(t)) {
                if (/^\|?[\s:|-]+\|?$/.test(t)) { return; }       // |---|---| separator row
                if (list) { flush(); }
                if (!table) { table = { type: "table", rows: [] }; }
                table.rows.push(splitRow(t).map(runs));
                return;
            }
            if (table) { flush(); }

            m = t.match(/^#{1,6}\s+(.*)$/);
            if (m) { flush(); blocks.push({ type: "h", runs: runs(m[1].replace(/:$/, "")) }); return; }

            m = t.match(/^\*\*([^*]+)\*\*:?$/);
            if (m) { flush(); blocks.push({ type: "h", runs: runs(m[1].replace(/:$/, "")) }); return; }

            m = t.match(/^([-*•+]|\d+[.)])\s+(.*)$/);
            if (m) {
                var ordered = /\d/.test(m[1]);
                if (!list || list.ordered !== ordered) { flush(); list = { type: "list", ordered: ordered, items: [] }; }
                list.items.push(runs(m[2]));
                return;
            }

            flush();
            var shortLabel = /:$/.test(t) && plain(t).length <= 70 && !/[.!?]:$/.test(t);
            if (shortLabel) { blocks.push({ type: "h", runs: runs(t.replace(/:$/, "")) }); return; }
            blocks.push({ type: "p", runs: runs(t) });
        });

        flush();
        return blocks;
    }

    
    // HTML string (chat + documents)
    

    function runsHtml(rs) {
        return rs.map(function (r) {
            var t = escapeHtml(r.text);
            return r.b ? "<strong>" + t + "</strong>" : t;
        }).join("");
    }

    function blocksToHtml(blocks, headingTag) {
        var h = headingTag || "h4";
        return blocks.map(function (b) {
            if (b.type === "h") { return "<" + h + ">" + runsHtml(b.runs) + "</" + h + ">"; }
            if (b.type === "p") { return "<p>" + runsHtml(b.runs) + "</p>"; }
            if (b.type === "list") {
                var tag = b.ordered ? "ol" : "ul";
                return "<" + tag + ">" + b.items.map(function (i) { return "<li>" + runsHtml(i) + "</li>"; }).join("") + "</" + tag + ">";
            }
            if (b.type === "table") {
                return "<table>" + b.rows.map(function (row, idx) {
                    var cell = idx === 0 ? "th" : "td";
                    return "<tr>" + row.map(function (c) { return "<" + cell + ">" + runsHtml(c) + "</" + cell + ">"; }).join("") + "</tr>";
                }).join("") + "</table>";
            }
            return "";
        }).join("");
    }

    function toHtml(text) { return blocksToHtml(parse(text), "h4"); }

    
    // DOM rendering with one span per word (for the speech highlight)
    

    function appendRuns(parent, rs, words, speech) {
        rs.forEach(function (r) {
            var host = parent;
            if (r.b) { host = document.createElement("strong"); parent.appendChild(host); }
            (r.text.match(/\s+|\S+/g) || []).forEach(function (token) {
                if (/^\s+$/.test(token)) { host.appendChild(document.createTextNode(" ")); return; }
                var span = document.createElement("span");
                span.className = "speech-word";
                span.textContent = token;
                host.appendChild(span);
                words.push(span);
                speech.offsets.push(speech.text.length);
                speech.text += token + " ";
            });
        });
    }

    // Ends a spoken unit with punctuation so the voice pauses between headings, bullets and cells.
    function endUnit(speech, mark) {
        if (!speech.text) { return; }
        var trimmed = speech.text.replace(/\s+$/, "");
        if (!/[.!?:;,]$/.test(trimmed)) { trimmed += mark; }
        speech.text = trimmed + " ";
    }

    function render(container, blocks) {
        var words = [];
        var speech = { text: "", offsets: [] };
        container.textContent = "";
        container.classList.add("mg-ai");

        blocks.forEach(function (b) {
            var el;
            if (b.type === "h" || b.type === "p") {
                el = document.createElement(b.type === "h" ? "h4" : "p");
                appendRuns(el, b.runs, words, speech);
                endUnit(speech, ".");
            } else if (b.type === "list") {
                el = document.createElement(b.ordered ? "ol" : "ul");
                b.items.forEach(function (item) {
                    var li = document.createElement("li");
                    appendRuns(li, item, words, speech);
                    endUnit(speech, ".");
                    el.appendChild(li);
                });
            } else if (b.type === "table") {
                var wrap = document.createElement("div");
                wrap.className = "mg-ai-table";
                el = document.createElement("table");
                b.rows.forEach(function (row, idx) {
                    var tr = document.createElement("tr");
                    row.forEach(function (cell) {
                        var td = document.createElement(idx === 0 ? "th" : "td");
                        appendRuns(td, cell, words, speech);
                        endUnit(speech, ",");
                        tr.appendChild(td);
                    });
                    endUnit(speech, ".");
                    el.appendChild(tr);
                });
                wrap.appendChild(el);
                el = wrap;
            }
            if (el) { container.appendChild(el); }
        });

        return { words: words, speech: speech };
    }

    
    // Speech
    

    function createSpeech(words, speech, ui) {
        var synth = global.speechSynthesis;
        var supported = Boolean(synth) && "SpeechSynthesisUtterance" in global;
        var state = "idle";                 // idle | speaking | paused
        var runId = 0;
        var current = -1;
        var voices = [];
        var chunks = [];
        var timer = null;

        function setText(message) { if (ui.statusText) { ui.statusText.textContent = message; } }

        function scrollParent(node) {
            for (var p = node.parentElement; p && p !== document.body; p = p.parentElement) {
                var oy = getComputedStyle(p).overflowY;
                if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight + 2) { return p; }
            }
            return null;
        }

        function scrollInto(word) {
            if (!word) { return; }
            var box = scrollParent(word);
            var w = word.getBoundingClientRect();
            if (box) {
                var b = box.getBoundingClientRect();
                if (w.top < b.top + 24 || w.bottom > b.bottom - 24) {
                    box.scrollTop += (w.top - b.top) - box.clientHeight / 3;
                }
            } else if (w.top < 90 || w.bottom > window.innerHeight - 90) {
                window.scrollBy({ top: w.top - window.innerHeight / 3, behavior: "smooth" });
            }
        }

        function mark(index) {
            if (index === current || !words[index]) { return; }
            if (words[current]) { words[current].classList.remove("current"); }
            current = index;
            words[index].classList.add("current");
            scrollInto(words[index]);
            if (ui.progressBar && words.length > 1) {
                ui.progressBar.style.width = Math.round(index / (words.length - 1) * 100) + "%";
            }
        }

        function clearMark() {
            if (words[current]) { words[current].classList.remove("current"); }
            current = -1;
            if (ui.progressBar) { ui.progressBar.style.width = "0%"; }
        }

        function wordAt(charIndex) {
            var lo = 0, hi = speech.offsets.length - 1, ans = 0;
            while (lo <= hi) {
                var mid = (lo + hi) >> 1;
                if (speech.offsets[mid] <= charIndex) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
            }
            return ans;
        }

        function paint() {
            var speaking = state === "speaking";
            if (ui.container) { ui.container.classList.toggle("is-speaking", speaking); }
            if (ui.progress) { ui.progress.classList.toggle("active", speaking); }
            if (ui.toggle) {
                var icon = ui.toggle.querySelector("i");
                if (icon) { icon.className = "fas " + (speaking ? "fa-pause" : "fa-play"); }
                ui.toggle.classList.toggle("is-speaking", speaking);
                ui.toggle.setAttribute("aria-label", speaking ? "Pause reading" : state === "paused" ? "Resume reading" : "Read response aloud");
                ui.toggle.title = ui.toggle.getAttribute("aria-label");
            }
            if (ui.play) { ui.play.disabled = speaking; }
            if (ui.pause) { ui.pause.disabled = !speaking; }
            if (ui.stop) { ui.stop.disabled = state === "idle"; }
        }

        function loadVoices() { voices = synth.getVoices() || []; }

        function pickVoice() {
            var order = ["en-in", "en-gb", "en-us", "en-au"];
            for (var i = 0; i < order.length; i++) {
                for (var j = 0; j < voices.length; j++) {
                    if ((voices[j].lang || "").toLowerCase().replace("_", "-") === order[i]) { return voices[j]; }
                }
            }
            return voices.filter(function (v) { return /^en/i.test(v.lang || ""); })[0] || null;
        }

        var RATE = 0.9;                     // a little slower than normal speech
        var msPerWeight = 1000 / (15 * RATE);   // learned from the voice while it reads
        var boundariesWork = false;         // true once the voice reports word positions

        // Split the text into short pieces (a sentence or less) starting at a given word,
        // so the highlight can re-sync at every piece even when the voice gives no word events.
        function buildChunks(fromWord) {
            var text = speech.text, out = [];
            var start = fromWord > 0 ? speech.offsets[Math.min(fromWord, speech.offsets.length - 1)] : 0;
            while (start < text.length) {
                var end = Math.min(start + 150, text.length);
                if (end < text.length) {
                    var cut = Math.max(text.lastIndexOf(". ", end), text.lastIndexOf("? ", end), text.lastIndexOf("! ", end),
                                       text.lastIndexOf(": ", end), text.lastIndexOf(", ", end));
                    end = cut > start + 30 ? cut + 2 : (text.lastIndexOf(" ", end) > start ? text.lastIndexOf(" ", end) + 1 : end);
                }
                out.push({ start: start, text: text.slice(start, end) });
                start = end;
            }
            return out;
        }

        // How long each word takes, relative to the others: longer words and words before a pause take more time.
        function weightOf(index) {
            var from = speech.offsets[index];
            var to = index + 1 < speech.offsets.length ? speech.offsets[index + 1] : speech.text.length;
            var piece = speech.text.slice(from, to).trim();
            var w = piece.length + 1;
            if (/[.!?]$/.test(piece)) { w += 7; } else if (/[,;:]$/.test(piece)) { w += 3; }
            return w;
        }

        function stopTimer() {
            if (timer) { clearTimeout(timer); timer = null; }
        }

        // Without word events, move the highlight on a schedule that is learned from the voice itself.
        function scheduleHighlight(first, last, id, startedAt) {
            var weights = [], total = 0;
            for (var i = first; i <= last; i++) { var w = weightOf(i); weights.push(w); total += w; }
            var elapsedWeight = 0, k = 0;
            function tick() {
                if (id !== runId || boundariesWork || state !== "speaking") { return; }
                var due = (performance.now() - startedAt) / msPerWeight;
                while (k < weights.length - 1 && elapsedWeight + weights[k] <= due) { elapsedWeight += weights[k]; k++; }
                mark(first + k);
                timer = setTimeout(tick, 90);
            }
            tick();
            return total;
        }

        function speakChunk(index, id) {
            if (id !== runId) { return; }
            if (index >= chunks.length) {
                state = "idle"; ui.resumeAt = 0; clearMark(); paint(); setText("Finished reading."); return;
            }
            var chunk = chunks[index];
            var first = wordAt(chunk.start);
            var last = Math.max(first, (index + 1 < chunks.length ? wordAt(chunks[index + 1].start) : words.length) - 1);
            var utter = new SpeechSynthesisUtterance(chunk.text);
            var voice = pickVoice();
            utter.lang = voice ? voice.lang : "en-IN";
            if (voice) { utter.voice = voice; }
            utter.rate = RATE;
            var startedAt = 0, totalWeight = 0;

            utter.onstart = function () {
                if (id !== runId) { return; }
                startedAt = performance.now();
                mark(first);
                stopTimer();
                if (!boundariesWork) { totalWeight = scheduleHighlight(first, last, id, startedAt); }
            };
            utter.onboundary = function (e) {
                if (id !== runId || typeof e.charIndex !== "number") { return; }
                if (e.name && e.name !== "word") { return; }
                boundariesWork = true; stopTimer();
                mark(wordAt(chunk.start + e.charIndex));
            };
            utter.onend = function () {
                if (id !== runId) { return; }
                stopTimer();
                if (startedAt && totalWeight) {         // learn how fast this voice really is
                    var measured = (performance.now() - startedAt) / totalWeight;
                    msPerWeight = msPerWeight * 0.4 + measured * 0.6;
                }
                mark(last);
                speakChunk(index + 1, id);
            };
            utter.onerror = function (e) {
                if (id !== runId || (e && (e.error === "canceled" || e.error === "interrupted"))) { return; }
                stopTimer(); state = "idle"; clearMark(); paint(); setText("Could not read this aloud.");
            };
            synth.speak(utter);
        }

        // Start reading at a word (0 = the beginning).
        function start(fromWord) {
            if (!supported || !speech.text) { return; }
            runId++; stopTimer();
            var id = runId;
            synth.cancel();
            chunks = buildChunks(fromWord);
            state = "speaking"; paint(); setText("Reading aloud…");
            if (fromWord > 0) { mark(fromWord); } else { clearMark(); }
            // Some browsers drop a speak() that comes straight after cancel(), so wait a moment.
            setTimeout(function () { if (id === runId) { speakChunk(0, id); } }, 80);
        }

        // Pause keeps the highlight where it is and remembers the word, so Resume continues from there.
        function pause() {
            if (state !== "speaking") { return; }
            ui.resumeAt = Math.max(current, 0);
            runId++; stopTimer(); synth.cancel();
            state = "paused"; paint(); setText("Paused.");
        }

        function resume() { start(ui.resumeAt || 0); }

        // Stop ends the reading, clears the highlight, and the next Play begins from the first word.
        function stop() {
            runId++; if (supported) { synth.cancel(); }
            stopTimer(); state = "idle"; ui.resumeAt = 0; clearMark(); paint(); setText("Listen to this response");
        }

        function toggle() {
            if (state === "speaking") { pause(); } else if (state === "paused") { resume(); } else { start(0); }
        }

        if (!supported) {
            [ui.toggle, ui.restart, ui.play, ui.pause, ui.stop].forEach(function (b) { if (b) { b.disabled = true; } });
            setText("Read-aloud is not supported in this browser.");
            return { stop: stop };
        }

        loadVoices();
        if (synth.addEventListener) { synth.addEventListener("voiceschanged", loadVoices); }
        if (ui.toggle) { ui.toggle.addEventListener("click", toggle); }
        if (ui.restart) { ui.restart.addEventListener("click", function () { start(0); }); }
        if (ui.play) { ui.play.addEventListener("click", function () { if (state === "paused") { resume(); } else { start(0); } }); }
        if (ui.pause) { ui.pause.addEventListener("click", pause); }
        if (ui.stop) { ui.stop.addEventListener("click", stop); }
        global.addEventListener("pagehide", stop);
        global.addEventListener("beforeunload", stop);
        document.addEventListener("visibilitychange", function () { if (document.hidden && state === "speaking") { pause(); } });

        paint();
        return { stop: stop };
    }

    
    // Documents (PDF via print, Word via .doc)
    

    var DOC_CSS = [
        "@page { size: A4; margin: 16mm 16mm 18mm; @bottom-center { content: counter(page) ' / ' counter(pages); font: 9pt Calibri, Arial, sans-serif; color: #7a8794; } }",
        "* { box-sizing: border-box; }",
        "body { margin: 0; font-family: Calibri, 'Segoe UI', Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.55; color: #1b2430; -webkit-print-color-adjust: exact; print-color-adjust: exact; }",
        ".top { width: 100%; border-collapse: collapse; border-bottom: 2.5pt solid #1f6f9f; margin-bottom: 14pt; }",
        ".top td { padding: 0 0 8pt; vertical-align: bottom; }",
        ".brand { font-size: 17pt; font-weight: 700; letter-spacing: 2pt; color: #0b2a44; }",
        ".brand small { display: block; font-size: 8.5pt; font-weight: 400; letter-spacing: 1pt; color: #5d7388; }",
        ".date { text-align: right; font-size: 9.5pt; color: #5d7388; }",
        ".qbox { margin: 14pt 0 4pt; padding: 8pt 11pt; border: 1pt solid #b9d9ea; border-left: 3pt solid #1f6f9f; background: #f1f8fc; }",
        ".qbox .ql { margin: 0 0 3pt; font-size: 8pt; font-weight: 700; letter-spacing: 1.4pt; text-transform: uppercase; color: #1f6f9f; }",
        ".qbox .qt { margin: 0; font-size: 11pt; color: #111; }",
        ".kind { margin: 0; font-size: 9pt; font-weight: 700; letter-spacing: 1.6pt; text-transform: uppercase; color: #1f6f9f; }",
        "h1 { margin: 2pt 0 4pt; font-size: 22pt; line-height: 1.2; color: #0b2a44; }",
        ".sub { margin: 0 0 12pt; font-size: 11pt; color: #5d7388; }",
        "h2 { margin: 18pt 0 7pt; padding-bottom: 3pt; font-size: 12.5pt; letter-spacing: .6pt; text-transform: uppercase; color: #0b2a44; border-bottom: .75pt solid #c9d6e2; page-break-after: avoid; }",
        "table.grid { width: 100%; border-collapse: collapse; margin: 0 0 6pt; }",
        "table.grid th, table.grid td { padding: 5pt 8pt; border: .75pt solid #d3dde7; text-align: left; vertical-align: top; font-size: 10.5pt; }",
        "table.grid th { background: #eaf2f9; color: #0b2a44; font-weight: 700; }",
        "table.grid td:first-child { width: 32%; font-weight: 600; color: #334558; }",
        "table.grid tr { page-break-inside: avoid; }",
        ".answer h3 { margin: 12pt 0 3pt; font-size: 11.5pt; color: #1f6f9f; page-break-after: avoid; }",
        ".answer p { margin: 0 0 6pt; }",
        ".answer ul, .answer ol { margin: 0 0 8pt; padding-left: 18pt; }",
        ".answer li { margin: 0 0 3pt; }",
        ".answer table { width: 100%; border-collapse: collapse; margin: 4pt 0 8pt; }",
        ".answer th, .answer td { padding: 4pt 7pt; border: .75pt solid #d3dde7; font-size: 10.5pt; text-align: left; }",
        ".answer th { background: #eaf2f9; }",
        ".note { margin-top: 20pt; padding-top: 8pt; border-top: .75pt solid #c9d6e2; font-size: 8.5pt; color: #6b7c8c; }"
    ].join("\n");

    function tableHtml(t) {
        var head = t.head && t.head.length
            ? "<tr>" + t.head.map(function (h) { return "<th>" + escapeHtml(h) + "</th>"; }).join("") + "</tr>" : "";
        var rows = t.rows.map(function (r) {
            return "<tr>" + r.map(function (c) { return "<td>" + escapeHtml(c) + "</td>"; }).join("") + "</tr>";
        }).join("");
        return (t.title ? "<h2>" + escapeHtml(t.title) + "</h2>" : "") + '<table class="grid">' + head + rows + "</table>";
    }

    function buildDocument(spec, forWord) {
        var date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
        var blocks = parse(spec.answer || "");
        var meta = (spec.meta || []).filter(function (m) { return m[1]; });
        var wordNs = forWord
            ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"'
            : "";
        var wordHead = forWord
            ? "<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->"
            : "";

        return "<!DOCTYPE html><html lang=\"en\"" + wordNs + "><head><meta charset=\"utf-8\"><title>" + escapeHtml(spec.fileTitle || spec.title) + "</title>" + wordHead +
            "<style>" + DOC_CSS + "</style></head><body>" +
            '<table class="top"><tr><td class="brand">MOTO GENIE<small>Car &amp; bike intelligence</small></td><td class="date">' + escapeHtml(date) + "</td></tr></table>" +
            '<p class="kind">' + escapeHtml(spec.kind || "AI Report") + "</p>" +
            "<h1>" + escapeHtml(spec.title || "Moto Genie report") + "</h1>" +
            (spec.subtitle ? '<p class="sub">' + escapeHtml(spec.subtitle) + "</p>" : "") +
            (meta.length ? tableHtml({ title: "Summary", rows: meta }) : "") +
            (spec.tables || []).filter(function (t) { return t.rows && t.rows.length; }).map(tableHtml).join("") +
            (spec.question ? '<div class="qbox"><p class="ql">Question</p><p class="qt">' + escapeHtml(spec.question) + "</p></div>" : "") +
            "<h2>" + escapeHtml(spec.answerTitle || "Moto Genie answer") + '</h2><div class="answer">' + blocksToHtml(blocks, "h3") + "</div>" +
            '<p class="note">Generated by Moto Genie AI on ' + escapeHtml(date) + ". Answers are AI-generated from Moto Genie’s dataset; please verify important details before buying.</p>" +
            "</body></html>";
    }

    function safeName(name) {
        return String(name || "Moto Genie").replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Moto Genie";
    }

    function printDocument(spec) {
        var html = buildDocument(spec, false);
        var frame = document.createElement("iframe");
        var oldTitle = document.title;
        frame.setAttribute("aria-hidden", "true");
        frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;";

        function cleanup() {
            document.title = oldTitle;
            setTimeout(function () { if (frame.parentNode) { frame.parentNode.removeChild(frame); } }, 500);
        }

        frame.onload = function () {
            var win = frame.contentWindow;
            if (!win) { cleanup(); return; }
            document.title = safeName(spec.fileTitle || spec.title);          // becomes the suggested PDF file name
            win.onafterprint = cleanup;
            setTimeout(function () {
                try { win.focus(); win.print(); } catch (e) { cleanup(); }
                setTimeout(cleanup, 60000);
            }, 250);
        };
        frame.srcdoc = html;
        document.body.appendChild(frame);
    }

    function downloadWord(spec) {
        var blob = new Blob(["﻿", buildDocument(spec, true)], { type: "application/msword;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = safeName(spec.fileTitle || spec.title) + ".doc";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }

    
    // Small DOM helpers for pages
    

    function text(el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; }

    // [[label, value], ...] from label/value pairs such as .detail-item.
    function pairs(root, itemSelector, labelSelector, valueSelector) {
        var out = [];
        (root || document).querySelectorAll(itemSelector).forEach(function (item) {
            var label = text(item.querySelector(labelSelector));
            var value = text(item.querySelector(valueSelector));
            if (label && value) { out.push([label, value]); }
        });
        return out;
    }

    // "Yamaha" + "Yamaha FZ" -> "Yamaha FZ" (models often already start with the company).
    function vehicleName(company, model) {
        var c = String(company || "").trim();
        var m = String(model || "").trim();
        if (c && m.toLowerCase().indexOf(c.toLowerCase()) !== -1) { return m; }
        return (c + " " + m).trim();
    }

    // Rows of cells from a table-like block (div rows with child cells).
    function rowsOf(root, rowSelector) {
        var out = [];
        (root || document).querySelectorAll(rowSelector).forEach(function (row) {
            var cells = Array.prototype.map.call(row.children, text);
            if (cells.some(Boolean)) { out.push(cells); }
        });
        return out;
    }

    
    // Public: attach to a page
    

    function attach(opts) {
        var el = opts.response;
        if (!el || el.getAttribute("data-mg-ready")) { return null; }

        var raw = (el.getAttribute("data-response") || el.textContent || "").trim();
        if (!raw) { return null; }
        el.setAttribute("data-mg-ready", "1");

        var rendered = render(el, parse(raw));
        var ui = {
            container: el,
            scroller: opts.scroller || el.closest(".ai-response-scroll") || el,
            toggle: opts.toggle, restart: opts.restart, play: opts.play, pause: opts.pause, stop: opts.stop,
            statusText: opts.statusText, progress: opts.progress, progressBar: opts.progressBar
        };
        var speaker = createSpeech(rendered.words, rendered.speech, ui);

        function spec() {
            var s = opts.document ? opts.document() : {};
            s.answer = raw;
            return s;
        }
        if (opts.print) { opts.print.addEventListener("click", function () { printDocument(spec()); }); }
        if (opts.doc) { opts.doc.addEventListener("click", function () { downloadWord(spec()); }); }
        return speaker;
    }

    global.MotoAI = {
        attach: attach,
        parse: parse,
        toHtml: toHtml,
        printDocument: printDocument,
        downloadWord: downloadWord,
        helpers: { question: function () { var q = document.querySelector(".ai-question-text"); return q ? text(q) : ""; }, text: text, pairs: pairs, rowsOf: rowsOf, vehicleName: vehicleName }
    };
})(window);
