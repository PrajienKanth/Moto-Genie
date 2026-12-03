document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    const form = document.getElementById("carSpecForm");
    const companyInput = document.getElementById("company");
    const modelInput = document.getElementById("model");
    const modelList = document.getElementById("models");
    const queryInput = document.getElementById("user_query");

    const voiceButton = document.getElementById("voice-input-button");
    const voiceStatus = document.getElementById("voice-input-status");

    const responseText = document.getElementById("aiResponseText");
    const loader = document.getElementById("loader");

    const companyModels =
        window.carCompanyModels &&
            typeof window.carCompanyModels === "object"
            ? window.carCompanyModels
            : {};

    let recognition = null;
    let isListening = false;
    let manuallyStoppedRecognition = false;

    const recognitionSupported =
        "SpeechRecognition" in window ||
        "webkitSpeechRecognition" in window;

    let aiSpeaker = null;

    init();

    function init() {
        initializeModelList();
        initializeVoiceRecognition();
        initializeResponse();
        initializeForm();
        initializeLoader();
        initializeAOS();

        window.addEventListener("beforeunload", cleanup);
    }

    function normalize(value) {
        return String(value || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ");
    }

    function initializeModelList() {
        if (!companyInput || !modelInput || !modelList) {
            return;
        }

        populateModels(companyInput.value);

        companyInput.addEventListener("input", () => {
            populateModels(companyInput.value);

            const currentModel = modelInput.value.trim();

            if (
                currentModel &&
                !getModelsForCompany(companyInput.value).some(
                    model =>
                        normalize(model) ===
                        normalize(currentModel)
                )
            ) {
                modelInput.value = "";
            }
        });

        companyInput.addEventListener("change", () => {
            populateModels(companyInput.value);
        });

        modelInput.addEventListener("focus", () => {
            populateModels(companyInput.value);
        });
    }

    function findCompanyKey(company) {
        const normalized = normalize(company);

        if (!normalized) {
            return null;
        }

        return (
            Object.keys(companyModels).find(
                key => normalize(key) === normalized
            ) || null
        );
    }

    function getModelsForCompany(company) {
        const key = findCompanyKey(company);

        if (!key || !Array.isArray(companyModels[key])) {
            return [];
        }

        return companyModels[key]
            .filter(Boolean)
            .map(String)
            .sort((a, b) =>
                a.localeCompare(b, undefined, {
                    sensitivity: "base"
                })
            );
    }

    function populateModels(company) {
        if (!modelList) {
            return;
        }

        // Rebuild only when the matched company changes; replacing <option>s
        // while the browser's suggestion popup is open makes it vanish.
        const companyKey = findCompanyKey(company) || "";

        if (modelList.dataset.company === companyKey) {
            return;
        }

        modelList.dataset.company = companyKey;
        modelList.innerHTML = "";

        getModelsForCompany(company).forEach(model => {
            const option = document.createElement("option");
            option.value = model;
            modelList.appendChild(option);
        });
    }

    function initializeVoiceRecognition() {
        if (!voiceButton || !queryInput) {
            return;
        }

        if (!recognitionSupported) {
            voiceButton.disabled = true;
            voiceButton.classList.add("unsupported");

            updateVoiceStatus(
                "Voice recognition is not supported in this browser.",
                false
            );

            return;
        }

        const SpeechRecognition =
            window.SpeechRecognition ||
            window.webkitSpeechRecognition;

        try {
            recognition = new SpeechRecognition();
        } catch (error) {
            console.error(
                "Unable to create speech recognition:",
                error
            );

            voiceButton.disabled = true;

            updateVoiceStatus(
                "Voice recognition could not be initialized.",
                false
            );

            return;
        }

        recognition.lang = "en-IN";
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        voiceButton.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();

            if (isListening) {
                stopVoiceRecognition();
            } else {
                startVoiceRecognition();
            }
        });

        recognition.onstart = () => {
            isListening = true;
            manuallyStoppedRecognition = false;

            voiceButton.classList.add("is-listening");

            const icon = voiceButton.querySelector("i");

            if (icon) {
                icon.className = "fas fa-stop";
            }

            voiceButton.setAttribute(
                "aria-label",
                "Stop voice recognition"
            );

            voiceButton.setAttribute(
                "title",
                "Stop voice recognition"
            );

            updateVoiceStatus(
                "Listening... speak your question.",
                true
            );
        };

        recognition.onresult = event => {
            let finalTranscript = "";
            let interimTranscript = "";

            for (
                let i = event.resultIndex;
                i < event.results.length;
                i++
            ) {
                const result = event.results[i];

                if (!result || !result[0]) {
                    continue;
                }

                const transcript =
                    result[0].transcript || "";

                if (result.isFinal) {
                    finalTranscript += transcript;
                } else {
                    interimTranscript += transcript;
                }
            }

            if (finalTranscript.trim()) {
                appendVoiceText(finalTranscript);
            }

            if (interimTranscript.trim()) {
                updateVoiceStatus(
                    `Listening: ${interimTranscript.trim()}`,
                    true
                );
            }
        };

        recognition.onerror = event => {
            console.error(
                "Speech recognition error:",
                event.error
            );

            isListening = false;

            resetVoiceButton();

            let message =
                "Voice recognition could not be completed.";

            switch (event.error) {
                case "not-allowed":
                case "service-not-allowed":
                    message =
                        "Microphone permission was denied. Allow microphone access and try again.";
                    break;

                case "audio-capture":
                    message =
                        "No microphone was detected.";
                    break;

                case "no-speech":
                    message =
                        "No speech detected. Please try again.";
                    break;

                case "network":
                    message =
                        "Voice recognition requires a network connection.";
                    break;

                case "aborted":
                    message =
                        "Voice input stopped.";
                    break;
            }

            updateVoiceStatus(message, false);
        };

        recognition.onend = () => {
            isListening = false;

            resetVoiceButton();

            if (manuallyStoppedRecognition) {
                updateVoiceStatus(
                    "Voice input stopped.",
                    false
                );
            } else {
                updateVoiceStatus(
                    "Voice input complete.",
                    false
                );
            }

            manuallyStoppedRecognition = false;
        };
    }

    function startVoiceRecognition() {
        if (!recognition || isListening) {
            return;
        }

        if (aiSpeaker) {
            aiSpeaker.stop();
        }

        manuallyStoppedRecognition = false;

        try {
            recognition.start();
        } catch (error) {
            if (error.name === "InvalidStateError") {
                return;
            }

            console.error(
                "Unable to start voice recognition:",
                error
            );

            updateVoiceStatus(
                "Voice input could not be started.",
                false
            );
        }
    }

    function stopVoiceRecognition() {
        if (!recognition || !isListening) {
            return;
        }

        manuallyStoppedRecognition = true;

        try {
            recognition.stop();
        } catch (error) {
            console.warn(
                "Unable to stop voice recognition:",
                error
            );

            isListening = false;
            resetVoiceButton();
        }
    }

    function resetVoiceButton() {
        if (!voiceButton) {
            return;
        }

        voiceButton.classList.remove("is-listening");

        voiceButton.setAttribute(
            "aria-label",
            "Start voice input"
        );

        voiceButton.setAttribute(
            "title",
            "Voice input"
        );

        const icon = voiceButton.querySelector("i");

        if (icon) {
            icon.className = "fas fa-microphone";
        }
    }

    function appendVoiceText(text) {
        if (!queryInput) {
            return;
        }

        const cleanText = String(text || "")
            .replace(/\s+/g, " ")
            .trim();

        if (!cleanText) {
            return;
        }

        const existingText =
            queryInput.value.trim();

        queryInput.value = existingText
            ? `${existingText} ${cleanText}`
            : cleanText;

        queryInput.dispatchEvent(
            new Event("input", {
                bubbles: true
            })
        );

        queryInput.focus();

        try {
            const length = queryInput.value.length;

            queryInput.setSelectionRange(
                length,
                length
            );
        } catch (error) {
            // Selection API may not be available.
        }
    }

    function updateVoiceStatus(message, listening) {
        if (!voiceStatus) {
            return;
        }

        voiceStatus.classList.toggle(
            "listening",
            Boolean(listening)
        );

        const icon = voiceStatus.querySelector("i");
        const text = voiceStatus.querySelector("span");

        if (text) {
            text.textContent = message;
        } else {
            voiceStatus.textContent = message;
        }

        if (icon) {
            icon.className = listening
                ? "fas fa-microphone"
                : "fas fa-microphone-lines";
        }
    }

    function initializeResponse() {
        if (!responseText || !window.MotoAI) {
            return;
        }

        const $ = id => document.getElementById(id);
        const helpers = window.MotoAI.helpers;

        aiSpeaker = window.MotoAI.attach({
            response: responseText,
            toggle: $("speechToggle"),
            restart: $("speechRestart"),
            statusText: $("speechStatusText"),
            progress: $("speechProgress"),
            print: $("printPdfButton"),
            doc: $("printDocButton"),
            document: () => {
                const details = helpers.pairs(
                    document,
                    ".detail-item",
                    "span",
                    "strong"
                );

                const lookup = {};

                details.forEach(([label, value]) => {
                    lookup[label.toLowerCase()] = value;
                });

                const name = helpers.vehicleName(
                    lookup.company,
                    lookup.model
                ) || "Car specification";

                return {
                    kind: "Car Specification",
                    title: name,
                    fileTitle: `${name} - Moto Genie`,
                    subtitle: "Specification summary and AI answer",
                    meta: [
                        ["Question asked", queryInput ? queryInput.value.trim() : ""]
                    ],
                    tables: [{ title: "Vehicle details", rows: details }],
                    answerTitle: "Moto Genie answer"
                };
            }
        });
    }

    function initializeForm() {
        if (!form) {
            return;
        }

        form.addEventListener("submit", event => {
            if (!validateForm()) {
                event.preventDefault();
                return;
            }

            if (aiSpeaker) {
                aiSpeaker.stop();
            }

            if (recognition && isListening) {
                manuallyStoppedRecognition = true;

                try {
                    recognition.stop();
                } catch (error) {
                    console.warn(
                        "Unable to stop recognition:",
                        error
                    );
                }
            }

            showResponseLoader();
        });
    }

    function validateForm() {
        let valid = true;

        if (
            companyInput &&
            !companyInput.value.trim()
        ) {
            valid = false;
            focusField(companyInput);
        }

        if (
            valid &&
            modelInput &&
            !modelInput.value.trim()
        ) {
            valid = false;
            focusField(modelInput);
        }

        if (
            valid &&
            queryInput &&
            !queryInput.value.trim()
        ) {
            valid = false;
            focusField(queryInput);
        }

        if (!valid) {
            showValidationFeedback();
        }

        return valid;
    }

    function focusField(field) {
        if (!field) {
            return;
        }

        field.focus();

        field.classList.add(
            "validation-shake"
        );

        window.setTimeout(() => {
            field.classList.remove(
                "validation-shake"
            );
        }, 450);
    }

    function showValidationFeedback() {
        if (!form) {
            return;
        }

        const formCard =
            form.closest(".spec-form-card");

        if (!formCard) {
            return;
        }

        let error =
            formCard.querySelector(
                ".client-validation-error"
            );

        if (!error) {
            error =
                document.createElement("div");

            error.className =
                "spec-error client-validation-error";

            error.innerHTML = `
                <i class="fas fa-circle-exclamation"></i>
                <span>
                    Please complete all required fields.
                </span>
            `;

            const header =
                formCard.querySelector(
                    ".spec-form-header"
                );

            if (header) {
                header.after(error);
            } else {
                formCard.prepend(error);
            }
        }

        window.clearTimeout(
            error._removeTimer
        );

        error._removeTimer =
            window.setTimeout(() => {
                if (error.parentNode) {
                    error.remove();
                }
            }, 3000);
    }

    function initializeLoader() {
        if (!loader) {
            return;
        }

        loader.classList.remove("active");

        loader.setAttribute(
            "aria-hidden",
            "true"
        );
    }

    function showResponseLoader() {
        if (!loader) {
            return;
        }

        loader.classList.add("active");

        loader.style.display = "flex";

        loader.setAttribute(
            "aria-hidden",
            "false"
        );
    }

    function initializeAOS() {
        if (typeof AOS === "undefined") {
            return;
        }

        AOS.init({
            duration: 700,
            easing: "ease-out-cubic",
            once: true,
            mirror: false,
            offset: 60,
            disable: false
        });

        window.addEventListener(
            "load",
            () => {
                window.setTimeout(() => {
                    document
                        .querySelectorAll("[data-aos]")
                        .forEach(element => {
                            element.classList.add(
                                "aos-animate"
                            );
                        });

                    if (
                        typeof AOS !==
                        "undefined"
                    ) {
                        AOS.refresh();
                    }
                }, 250);
            },
            {
                once: true
            }
        );
    }

    function cleanup() {
        if (aiSpeaker) {
            aiSpeaker.stop();
        }

        if (recognition && isListening) {
            try {
                recognition.stop();
            } catch (error) {
                console.warn(error);
            }
        }
    }
});
