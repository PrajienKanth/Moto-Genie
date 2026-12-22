/* Moto Genie voice input: adds a microphone button inside the question box
   on the car/bike specification pages and the car/bike comparison pages. */
(function () {
    "use strict";

    if (window.MotoVoice) { return; }

    var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    function attach(textarea) {
        if (!textarea || textarea.dataset.voiceReady) { return; }
        textarea.dataset.voiceReady = "1";

        // Wrap only the textarea, so the button is placed against the box itself.
        var field = document.createElement("div");
        field.className = "mg-voice-field";
        textarea.parentNode.insertBefore(field, textarea);
        field.appendChild(textarea);

        var button = document.createElement("button");
        button.type = "button";
        button.className = "mg-mic";
        button.innerHTML = '<i class="fas fa-microphone" aria-hidden="true"></i>';
        field.appendChild(button);

        var status = document.createElement("div");
        status.className = "mg-mic-status";
        status.setAttribute("aria-live", "polite");
        field.parentNode.insertBefore(status, field.nextSibling);

        function setStatus(message, active) {
            status.textContent = message || "";
            status.classList.toggle("is-visible", Boolean(message));
            status.classList.toggle("is-listening", Boolean(active));
        }

        function setIdle() {
            button.classList.remove("is-listening");
            button.innerHTML = '<i class="fas fa-microphone" aria-hidden="true"></i>';
            button.title = button.ariaLabel = "Start voice input";
        }

        setIdle();

        if (!SpeechRecognition) {
            button.disabled = true;
            button.title = "Voice input is not supported in this browser. Try Chrome or Edge.";
            return;
        }

        var recognition = new SpeechRecognition();
        recognition.lang = "en-IN";
        recognition.continuous = false;
        recognition.interimResults = true;

        var listening = false;
        var baseText = "";

        function joined(base, extra) {
            extra = (extra || "").trim();
            if (!extra) { return base; }
            return base && !/\s$/.test(base) ? base + " " + extra : base + extra;
        }

        recognition.onstart = function () {
            listening = true;
            baseText = textarea.value;
            button.classList.add("is-listening");
            button.innerHTML = '<i class="fas fa-stop" aria-hidden="true"></i>';
            button.title = button.ariaLabel = "Stop voice input";
            setStatus("Listening... speak now", true);
        };

        recognition.onresult = function (event) {
            var finalText = "";
            var interim = "";
            for (var i = event.resultIndex; i < event.results.length; i++) {
                var piece = event.results[i][0].transcript;
                if (event.results[i].isFinal) { finalText += piece; } else { interim += piece; }
            }
            if (finalText) {
                baseText = joined(baseText, finalText);
                textarea.value = baseText;
            } else if (interim) {
                textarea.value = joined(baseText, interim);
            }
            textarea.dispatchEvent(new Event("input", { bubbles: true }));
        };

        recognition.onerror = function (event) {
            var messages = {
                "not-allowed": "Microphone is blocked. Allow microphone access and try again.",
                "service-not-allowed": "Microphone is blocked. Allow microphone access and try again.",
                "audio-capture": "No microphone found.",
                "no-speech": "I did not hear anything. Try again.",
                "network": "Voice input needs an internet connection.",
                "aborted": ""
            };
            setStatus(messages.hasOwnProperty(event.error) ? messages[event.error] : "Voice input failed. Try again.", false);
        };

        recognition.onend = function () {
            listening = false;
            setIdle();
            if (status.classList.contains("is-listening")) { setStatus("", false); }
        };

        button.addEventListener("click", function () {
            if (listening) { recognition.stop(); return; }
            try { recognition.start(); } catch (error) { setStatus("Voice input could not start.", false); }
        });
    }

    function init() {
        ["user_query", "user_requirements"].forEach(function (id) {
            attach(document.getElementById(id));
        });
    }

    window.MotoVoice = { attach: attach };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
