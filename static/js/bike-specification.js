document.addEventListener("DOMContentLoaded", function () {
    "use strict";

    if (typeof AOS !== "undefined") {
        AOS.init({
            duration: 800,
            easing: "ease-out-cubic",
            once: true,
            offset: 70,
            disable: false
        });
    }

    const form = document.getElementById("bikeSpecForm");
    const companyInput = document.getElementById("company");
    const modelInput = document.getElementById("model");
    const modelsList = document.getElementById("models");
    const submitButton =
        document.getElementById("bikeSubmit") ||
        document.querySelector(".spec-submit-button");
    const loader = document.getElementById("loader");

    const companyModelsElement =
        document.getElementById("companyModelsData");

    // The template exposes the data as window.bikeCompanyModels.
    let companyModels = window.bikeCompanyModels || {};

    if (companyModelsElement) {
        try {
            companyModels = JSON.parse(
                companyModelsElement.textContent.trim()
            );
        } catch (error) {
            console.error(
                "Unable to read company/model data:",
                error
            );
        }
    }

    function escapeHtml(value) {
        const div = document.createElement("div");
        div.textContent = value ?? "";
        return div.innerHTML;
    }

    function updateModels() {
        if (!companyInput || !modelInput || !modelsList) {
            return;
        }

        const typedCompany =
            companyInput.value.trim();

        const selectedCompany =
            Object.keys(companyModels).find(
                function (key) {
                    return key.trim().toLowerCase() ===
                        typedCompany.toLowerCase();
                }
            ) || "";

        // Rebuild only when the matched company changes; otherwise the
        // open suggestion popup closes and the chosen model is wiped.
        if (modelsList.dataset.company === selectedCompany) {
            return;
        }

        modelsList.dataset.company = selectedCompany;
        modelsList.innerHTML = "";
        modelInput.value = "";
        modelInput.placeholder = "Type or select model";

        const models =
            Array.isArray(companyModels[selectedCompany])
                ? companyModels[selectedCompany]
                : [];

        models.forEach(function (model) {
            const option =
                document.createElement("option");

            option.value = model;
            modelsList.appendChild(option);
        });

        if (!models.length && typedCompany) {
            modelInput.placeholder =
                "Select a valid company first";
        }
    }

    if (companyInput) {
        companyInput.addEventListener(
            "input",
            updateModels
        );

        companyInput.addEventListener(
            "change",
            updateModels
        );
    }

    function setLoadingState(loading) {
        if (loader) {
            loader.classList.toggle(
                "active",
                loading
            );
        }

        if (!submitButton) {
            return;
        }

        submitButton.disabled = loading;
        submitButton.classList.toggle(
            "loading",
            loading
        );

        const submitText =
            submitButton.querySelector(
                ".bike-submit-text strong"
            ) ||
            submitButton.querySelector(
                "strong"
            );

        if (submitText) {
            if (loading) {
                if (!submitButton.dataset.originalText) {
                    submitButton.dataset.originalText =
                        submitText.textContent;
                }

                submitText.textContent =
                    "Analyzing...";
            } else if (
                submitButton.dataset.originalText
            ) {
                submitText.textContent =
                    submitButton.dataset.originalText;
            }
        }
    }

    if (form) {
        form.addEventListener(
            "submit",
            function () {
                setLoadingState(true);
            }
        );
    }

    /*
     * Modal handling
     */

    const modalSelectors = [
        "#bikeSpecModal",
        "#bikeSpecificationModal",
        "#specificationModal",
        "#bikeDetailsModal",
        "#detailsModal",
        ".bike-spec-modal",
        ".bike-specification-modal",
        ".specification-modal"
    ];

    function getModal() {
        for (const selector of modalSelectors) {
            const modal =
                document.querySelector(selector);

            if (modal) {
                return modal;
            }
        }

        return null;
    }

    const modal = getModal();

    function openModal() {
        const currentModal = getModal();

        if (!currentModal) {
            return;
        }

        currentModal.classList.add("active");
        currentModal.classList.add("show");
        currentModal.setAttribute(
            "aria-hidden",
            "false"
        );

        if (
            currentModal.style.display === "none"
        ) {
            currentModal.style.display = "flex";
        }

        document.body.classList.add(
            "modal-open"
        );

        document.body.style.overflow = "hidden";
    }

    function closeModal() {
        const currentModal = getModal();

        if (!currentModal) {
            return;
        }

        currentModal.classList.remove("active");
        currentModal.classList.remove("show");
        currentModal.setAttribute(
            "aria-hidden",
            "true"
        );

        document.body.classList.remove(
            "modal-open"
        );

        document.body.style.removeProperty(
            "overflow"
        );

        if (
            currentModal.dataset.defaultDisplay ===
            "none"
        ) {
            currentModal.style.display = "none";
        }
    }

    if (modal) {
        modal.dataset.defaultDisplay =
            window.getComputedStyle(modal).display;

        if (
            modal.getAttribute("aria-hidden") === null
        ) {
            modal.setAttribute(
                "aria-hidden",
                "true"
            );
        }
    }

    const modalCloseSelectors = [
        "[data-modal-close]",
        "[data-close-modal]",
        ".modal-close",
        ".modal-close-button",
        ".close-modal",
        ".bike-modal-close",
        ".spec-modal-close",
        ".btn-close"
    ];

    modalCloseSelectors.forEach(function (selector) {
        document
            .querySelectorAll(selector)
            .forEach(function (button) {
                button.addEventListener(
                    "click",
                    function (event) {
                        event.preventDefault();
                        closeModal();
                    }
                );
            });
    });

    if (modal) {
        modal.addEventListener(
            "click",
            function (event) {
                if (event.target === modal) {
                    closeModal();
                }
            }
        );
    }

    document.addEventListener(
        "keydown",
        function (event) {
            if (event.key === "Escape") {
                closeModal();
            }
        }
    );

    /*
     * Open the modal when results are available.
     */

    function openResultsModalIfAvailable() {
        const currentModal = getModal();

        if (!currentModal) {
            return;
        }

        const details =
            document.querySelector(
                ".bike-details-section"
            );

        const response =
            document.querySelector(
                ".ai-response-section"
            );

        if (details || response) {
            openModal();
        }
    }

    /*
     * Some Flask responses reveal the result after
     * navigation/reload. Check after the page is ready.
     */

    window.setTimeout(
        openResultsModalIfAvailable,
        250
    );

    /*
     * AI response: clean formatting, read-aloud, PDF and DOC export.
     */

    const aiSpeaker = window.MotoAI
        ? window.MotoAI.attach({
            response: document.getElementById("ai-response-text"),
            play: document.getElementById("speech-play"),
            pause: document.getElementById("speech-pause"),
            stop: document.getElementById("speech-stop"),
            statusText: document.querySelector("#speech-status span"),
            progress: document.getElementById("speech-progress"),
            progressBar: document.getElementById("speech-progress-bar"),
            print: document.getElementById("printPdfButton"),
            doc: document.getElementById("printDocButton"),
            document: function () {
                const helpers = window.MotoAI.helpers;
                const details = helpers.pairs(
                    document,
                    ".detail-item",
                    "span",
                    "strong"
                );
                const lookup = {};

                details.forEach(function (pair) {
                    lookup[pair[0].toLowerCase()] = pair[1];
                });

                const name = helpers.vehicleName(
                    lookup.company,
                    lookup.model
                ) || "Bike specification";

                return {
                    kind: "Bike Specification",
                    title: name,
                    fileTitle: name + " - Moto Genie",
                    subtitle: "Specification summary and AI answer",
                    meta: [],
                    tables: [{ title: "Vehicle details", rows: details }],
                    answerTitle: "Moto Genie answer"
                };
            }
        })
        : null;

    /*
     * Modal/result detection after browser navigation.
     */

    function refreshResultState() {
        const resultSection =
            document.querySelector(
                ".bike-details-section"
            );

        const aiSection =
            document.querySelector(
                ".ai-response-section"
            );

        if (
            resultSection ||
            aiSection
        ) {
            setLoadingState(false);
        }
    }

    refreshResultState();

    /*
     * Initial company → model state
     */

    if (
        companyInput &&
        companyInput.value.trim()
    ) {
        updateModels();
    }

    /*
     * Stop speech when leaving the page.
     */

    window.addEventListener(
        "beforeunload",
        function () {
            if (aiSpeaker) {
                aiSpeaker.stop();
            }
        }
    );
});