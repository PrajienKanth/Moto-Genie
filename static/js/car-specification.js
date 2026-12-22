document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    const form = document.getElementById("carSpecForm");
    const companyInput = document.getElementById("company");
    const modelInput = document.getElementById("model");
    const modelList = document.getElementById("models");
    const queryInput = document.getElementById("user_query");


    const responseText = document.getElementById("aiResponseText");
    const loader = document.getElementById("loader");

    const companyModels =
        window.carCompanyModels &&
            typeof window.carCompanyModels === "object"
            ? window.carCompanyModels
            : {};

    let aiSpeaker = null;

    init();

    function init() {
        initializeModelList();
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

    function initializeResponse() {
        if (!responseText || !window.MotoAI) {
            return;
        }

        const $ = id => document.getElementById(id);
        const helpers = window.MotoAI.helpers;

        aiSpeaker = window.MotoAI.attach({
            response: responseText,
            play: $("speechPlay"),
            pause: $("speechPause"),
            stop: $("speechStop"),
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
                    fileTitle: `${name}`,
                    subtitle: "Specification summary and AI answer",
                    question: helpers.question(),
                    meta: [],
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
    }
});
