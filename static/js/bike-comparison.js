document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    const $ = (selector, parent = document) =>
        parent.querySelector(selector);

    const $$ = (selector, parent = document) =>
        Array.from(parent.querySelectorAll(selector));

    const comparisonForm = $("#bikeComparisonForm");
    const company1Input = $("#company1");
    const company2Input = $("#company2");
    const model1Input = $("#model1");
    const model2Input = $("#model2");
    const requirementsInput = $("#user_requirements");
    const companyModelsElement = $("#companyModelsData");
    const loader = $("#loader");
    const comparisonResults = $("#comparisonResults");
    const submitButton = $("#compareSubmit");

    let companyModels = {};

    const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches;

    try {
        companyModels = JSON.parse(
            companyModelsElement?.textContent || "{}"
        );
    } catch (error) {
        console.error(
            "Moto Genie: Failed to parse company model data.",
            error
        );
        companyModels = {};
    }

    let aiSpeaker = null;

    initialize();

    function initialize() {
        initializeAOS();
        initializeVehicleInputs();
        initializeRequirementChips();
        initializeTabs();
        initializeMetricBars();
        initializePerformanceBars();
        initializeMatchBars();
        initializeAiResponse();
        initializeValidation();
        initializeInputFocus();
        initializeResultAnimations();

        updateModels(
            company1Input,
            model1Input,
            "models1"
        );

        updateModels(
            company2Input,
            model2Input,
            "models2"
        );

        updateVehiclePreview(1);
        updateVehiclePreview(2);

        comparisonForm?.addEventListener(
            "submit",
            handleFormSubmit
        );

        window.addEventListener(
            "pageshow",
            handlePageShow
        );

        window.addEventListener(
            "pagehide",
            () => {
                if (aiSpeaker) {
                    aiSpeaker.stop();
                }
            }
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
            disable: reducedMotion
        });

        window.addEventListener(
            "load",
            () => {
                setTimeout(() => {
                    AOS?.refreshHard();
                }, 250);
            },
            { once: true }
        );
    }

    function initializeVehicleInputs() {
        [
            {
                company: company1Input,
                model: model1Input,
                datalist: "models1",
                vehicle: 1
            },
            {
                company: company2Input,
                model: model2Input,
                datalist: "models2",
                vehicle: 2
            }
        ].forEach(
            ({
                company,
                model,
                datalist,
                vehicle
            }) => {
                if (!company || !model) {
                    return;
                }

                company.addEventListener(
                    "input",
                    () => {
                        updateModels(
                            company,
                            model,
                            datalist
                        );

                        validateModelForCompany(
                            company,
                            model
                        );

                        updateVehiclePreview(
                            vehicle
                        );

                        clearValidationError(
                            company
                        );
                    }
                );

                company.addEventListener(
                    "change",
                    () => {
                        updateModels(
                            company,
                            model,
                            datalist
                        );

                        validateModelForCompany(
                            company,
                            model
                        );

                        updateVehiclePreview(
                            vehicle
                        );
                    }
                );

                model.addEventListener(
                    "input",
                    () => {
                        updateVehiclePreview(
                            vehicle
                        );

                        clearValidationError(
                            model
                        );
                    }
                );

                model.addEventListener(
                    "change",
                    () => {
                        validateModelForCompany(
                            company,
                            model
                        );

                        updateVehiclePreview(
                            vehicle
                        );
                    }
                );
            }
        );
    }

    function updateModels(
        companyInput,
        modelInput,
        datalistId
    ) {
        if (
            !companyInput ||
            !modelInput
        ) {
            return;
        }

        const datalist = $(
            `#${datalistId}`
        );

        if (!datalist) {
            return;
        }

        const company =
            companyInput.value.trim();

        const previousModel =
            modelInput.value.trim();

        const companyKey =
            company
                ? findCompanyKey(company) || ""
                : "";

        // Rebuild only when the matched company changes so the open
        // suggestion popup is not destroyed on every keystroke/focus.
        if (datalist.dataset.company === companyKey) {
            return;
        }

        datalist.dataset.company = companyKey;
        datalist.innerHTML = "";

        if (!company) {
            modelInput.value = "";
            return;
        }

        if (!companyKey) {
            return;
        }

        const models =
            Array.isArray(
                companyModels[companyKey]
            )
                ? companyModels[companyKey]
                : [];

        const modelNames =
            models
                .map(getModelName)
                .filter(Boolean);

        modelNames.forEach(
            (modelName) => {
                const option =
                    document.createElement(
                        "option"
                    );

                option.value =
                    modelName;

                datalist.appendChild(
                    option
                );
            }
        );

        if (
            previousModel &&
            modelNames.some(
                (model) =>
                    normalize(model) ===
                    normalize(previousModel)
            )
        ) {
            modelInput.value =
                previousModel;
        } else if (
            previousModel
        ) {
            modelInput.value = "";
        }
    }

    function getModelName(model) {
        if (
            typeof model ===
            "string"
        ) {
            return model.trim();
        }

        if (
            model &&
            typeof model ===
            "object"
        ) {
            return String(
                model.name ||
                model.model ||
                model.title ||
                ""
            ).trim();
        }

        return "";
    }

    function findCompanyKey(company) {
        const normalized =
            normalize(company);

        return Object.keys(
            companyModels || {}
        ).find(
            (key) =>
                normalize(key) ===
                normalized
        );
    }

    function getCompanyModels(company) {
        const key =
            findCompanyKey(company);

        if (!key) {
            return [];
        }

        return (
            companyModels[key] || []
        )
            .map(getModelName)
            .filter(Boolean);
    }

    function isValidModelForCompany(
        company,
        model
    ) {
        if (
            !company ||
            !model
        ) {
            return false;
        }

        return getCompanyModels(
            company
        ).some(
            (item) =>
                normalize(item) ===
                normalize(model)
        );
    }

    function validateModelForCompany(
        companyInput,
        modelInput
    ) {
        if (
            !companyInput ||
            !modelInput ||
            !modelInput.value.trim()
        ) {
            return true;
        }

        const valid =
            isValidModelForCompany(
                companyInput.value,
                modelInput.value
            );

        if (!valid) {
            showValidationError(
                modelInput
            );
            return false;
        }

        clearValidationError(
            modelInput
        );

        return true;
    }

    function updateVehiclePreview(
        vehicle
    ) {
        const preview = $(
            `#vehiclePreview${vehicle}`
        );

        if (!preview) {
            return;
        }

        const companyInput =
            vehicle === 1
                ? company1Input
                : company2Input;

        const modelInput =
            vehicle === 1
                ? model1Input
                : model2Input;

        if (
            !companyInput ||
            !modelInput
        ) {
            return;
        }

        const company =
            companyInput.value.trim();

        const model =
            modelInput.value.trim();

        const strong = $(
            "strong",
            preview
        );

        const label = $(
            "span",
            preview
        );

        if (strong) {
            if (model) {
                strong.textContent =
                    company
                        ? `${company} ${model}`
                        : model;
            } else {
                strong.textContent =
                    "Select a car";
            }
        }

        if (label) {
            label.textContent =
                vehicle === 1
                    ? "YOUR FIRST CHOICE"
                    : "YOUR SECOND CHOICE";
        }

        preview.classList.toggle(
            "has-selection",
            Boolean(
                company &&
                model &&
                isValidModelForCompany(
                    company,
                    model
                )
            )
        );
    }

    function initializeRequirementChips() {
        const chips =
            $$(".requirement-chip");

        if (!chips.length) {
            return;
        }

        chips.forEach((chip) => {
            chip.addEventListener(
                "click",
                () => {
                    if (!requirementsInput) {
                        return;
                    }

                    const value =
                        chip.dataset.requirement ||
                        chip.textContent.trim();

                    if (!value) {
                        return;
                    }

                    const requirements =
                        getRequirements();

                    const index =
                        requirements.findIndex(
                            (item) =>
                                normalize(
                                    item
                                ) ===
                                normalize(
                                    value
                                )
                        );

                    if (index >= 0) {
                        requirements.splice(
                            index,
                            1
                        );

                        chip.classList.remove(
                            "active"
                        );
                    } else {
                        requirements.push(
                            value
                        );

                        chip.classList.add(
                            "active"
                        );
                    }

                    requirementsInput.value =
                        requirements.join(
                            ", "
                        );

                    requirementsInput.dispatchEvent(
                        new Event(
                            "input",
                            {
                                bubbles: true
                            }
                        )
                    );
                }
            );
        });

        syncRequirementChips();

        requirementsInput?.addEventListener(
            "input",
            syncRequirementChips
        );
    }

    function getRequirements() {
        if (!requirementsInput) {
            return [];
        }

        return requirementsInput.value
            .split(",")
            .map((item) =>
                item.trim()
            )
            .filter(Boolean);
    }

    function syncRequirementChips() {
        if (!requirementsInput) {
            return;
        }

        const requirements =
            getRequirements().map(
                normalize
            );

        $$(".requirement-chip").forEach(
            (chip) => {
                const value =
                    normalize(
                        chip.dataset
                            .requirement ||
                        chip.textContent
                    );

                chip.classList.toggle(
                    "active",
                    requirements.includes(
                        value
                    )
                );
            }
        );
    }

    function initializeTabs() {
        const tabs =
            $$(".comparison-tab");

        const contents =
            $$(".comparison-tab-content");

        if (!tabs.length) {
            return;
        }

        tabs.forEach((tab) => {
            tab.addEventListener(
                "click",
                () => {
                    activateTab(
                        tab,
                        tabs,
                        contents
                    );
                }
            );
        });

        const activeTab =
            $(".comparison-tab.active") ||
            tabs[0];

        if (activeTab) {
            activateTab(
                activeTab,
                tabs,
                contents,
                false
            );
        }
    }

    function activateTab(
        activeTab,
        tabs,
        contents,
        animate = true
    ) {
        const target =
            activeTab.dataset.tab;

        if (!target) {
            return;
        }

        tabs.forEach((tab) => {
            const active =
                tab === activeTab;

            tab.classList.toggle(
                "active",
                active
            );

            tab.setAttribute(
                "aria-selected",
                String(active)
            );

            tab.setAttribute(
                "tabindex",
                active ? "0" : "-1"
            );
        });

        contents.forEach(
            (content) => {
                const active =
                    content.id === target;

                content.classList.toggle(
                    "active",
                    active
                );

                content.hidden =
                    !active;
            }
        );

        const content =
            document.getElementById(
                target
            );

        if (
            content &&
            animate
        ) {
            animateBarsInside(
                content
            );
        }
    }

    function initializeMetricBars() {
        const cards =
            $$(".metric-card[data-value1][data-value2]");

        cards.forEach((card) => {
            const value1 =
                parseNumber(
                    card.dataset.value1
                );

            const value2 =
                parseNumber(
                    card.dataset.value2
                );

            if (
                value1 === null ||
                value2 === null
            ) {
                return;
            }

            const bars =
                $$(".comparison-bar span", card);

            if (bars.length < 2) {
                return;
            }

            const max =
                Math.max(
                    value1,
                    value2,
                    1
                );

            const width1 =
                (value1 / max) * 100;

            const width2 =
                (value2 / max) * 100;

            setBarWidth(
                bars[0],
                width1
            );

            setBarWidth(
                bars[1],
                width2
            );
        });
    }

    function initializePerformanceBars() {
        $$(".performance-card").forEach(
            (card) => {
                const fill =
                    $(".performance-fill", card);

                if (!fill) {
                    return;
                }

                let value =
                    parseNumber(
                        fill.dataset.value
                    );

                if (
                    value === null
                ) {
                    value =
                        parseNumber(
                            fill.getAttribute(
                                "data-width"
                            )
                        );
                }

                if (
                    value === null
                ) {
                    return;
                }

                setBarWidth(
                    fill,
                    value
                );
            }
        );
    }

    function initializeMatchBars() {
        const barOne =
            $("#matchBarOne");

        const barTwo =
            $("#matchBarTwo");

        if (!barOne && !barTwo) {
            return;
        }

        const valueOne =
            parseNumber(
                barOne?.dataset.value
            );

        const valueTwo =
            parseNumber(
                barTwo?.dataset.value
            );

        if (
            valueOne !== null ||
            valueTwo !== null
        ) {
            setBarWidth(
                barOne,
                valueOne ?? 50
            );

            setBarWidth(
                barTwo,
                valueTwo ?? 50
            );

            return;
        }

        calculateRequirementMatch(
            barOne,
            barTwo
        );
    }

    function calculateRequirementMatch(
        barOne,
        barTwo
    ) {
        if (
            !barOne &&
            !barTwo
        ) {
            return;
        }

        const requirements =
            getRequirements();

        if (!requirements.length) {
            setBarWidth(
                barOne,
                50
            );

            setBarWidth(
                barTwo,
                50
            );

            return;
        }

        const textOne =
            getVehicleDataText(1);

        const textTwo =
            getVehicleDataText(2);

        let scoreOne = 0;
        let scoreTwo = 0;

        requirements.forEach(
            (requirement) => {
                const words =
                    normalize(
                        requirement
                    )
                        .split(
                            /\s+/
                        )
                        .filter(
                            (word) =>
                                word.length >
                                2
                        );

                if (
                    words.some(
                        (word) =>
                            textOne.includes(
                                word
                            )
                    )
                ) {
                    scoreOne++;
                }

                if (
                    words.some(
                        (word) =>
                            textTwo.includes(
                                word
                            )
                    )
                ) {
                    scoreTwo++;
                }
            }
        );

        if (
            scoreOne === 0 &&
            scoreTwo === 0
        ) {
            setBarWidth(
                barOne,
                50
            );

            setBarWidth(
                barTwo,
                50
            );

            return;
        }

        const total =
            scoreOne +
            scoreTwo;

        setBarWidth(
            barOne,
            (scoreOne / total) * 100
        );

        setBarWidth(
            barTwo,
            (scoreTwo / total) * 100
        );
    }

    function getVehicleDataText(
        vehicle
    ) {
        const company =
            vehicle === 1
                ? company1Input?.value
                : company2Input?.value;

        const model =
            vehicle === 1
                ? model1Input?.value
                : model2Input?.value;

        return normalize(
            `${company || ""} ${model || ""}`
        );
    }

    function initializeAiResponse() {
        if (!window.MotoAI) {
            return;
        }

        const byId = (id) => document.getElementById(id);
        const helpers = window.MotoAI.helpers;

        aiSpeaker = window.MotoAI.attach({
            response: byId("comparisonAiResponse"),
            play: byId("comparisonSpeechPlay"),
            pause: byId("comparisonSpeechPause"),
            stop: byId("comparisonSpeechStop"),
            statusText: byId("comparisonSpeechStatus"),
            print: byId("comparisonPrintBtn"),
            doc: byId("comparisonDocBtn"),
            document: () => {
                const first = helpers.vehicleName(company1Input.value, model1Input.value) || "Bike 1";

                const second = helpers.vehicleName(company2Input.value, model2Input.value) || "Bike 2";

                const rows = helpers.rowsOf(
                    document,
                    "#specifications .spec-row"
                );

                return {
                    kind: "Bike Comparison",
                    title: first + " vs " + second,
                    fileTitle: first + " vs " + second + " - Moto Genie",
                    subtitle: "Side-by-side comparison and AI verdict",
                    meta: [
                        ["Bike 1", first],
                        ["Bike 2", second],
                        ["Your requirements", requirementsInput ? requirementsInput.value.trim() : ""]
                    ],
                    tables: [{
                        title: "Specifications",
                        head: rows.length ? rows[0] : [],
                        rows: rows.slice(1)
                    }],
                    answerTitle: "AI comparison"
                };
            }
        });
    }

    function initializeValidation() {
        [
            company1Input,
            model1Input,
            company2Input,
            model2Input,
            requirementsInput
        ].forEach((input) => {
            if (!input) {
                return;
            }

            input.addEventListener(
                "blur",
                () => {
                    if (
                        !input.value.trim()
                    ) {
                        showValidationError(
                            input
                        );
                    }
                }
            );
        });
    }

    function handleFormSubmit(event) {
        if (!validateForm()) {
            event.preventDefault();
            return;
        }

        showLoader();

        setSubmitState(
            submitButton,
            true
        );
    }

    function validateForm() {
        let valid = true;

        const requiredFields = [
            company1Input,
            model1Input,
            company2Input,
            model2Input,
            requirementsInput
        ];

        requiredFields.forEach(
            (field) => {
                if (!field) {
                    return;
                }

                if (!field.value.trim()) {
                    showValidationError(
                        field
                    );

                    valid = false;
                } else {
                    clearValidationError(
                        field
                    );
                }
            }
        );

        if (
            company1Input &&
            model1Input &&
            !isValidModelForCompany(
                company1Input.value,
                model1Input.value
            )
        ) {
            showValidationError(
                model1Input
            );

            showInlineError(
                "Please select a valid first car model."
            );

            valid = false;
        }

        if (
            company2Input &&
            model2Input &&
            !isValidModelForCompany(
                company2Input.value,
                model2Input.value
            )
        ) {
            showValidationError(
                model2Input
            );

            showInlineError(
                "Please select a valid second car model."
            );

            valid = false;
        }

        if (
            company1Input &&
            company2Input &&
            model1Input &&
            model2Input
        ) {
            const sameCompany =
                normalize(
                    company1Input.value
                ) ===
                normalize(
                    company2Input.value
                );

            const sameModel =
                normalize(
                    model1Input.value
                ) ===
                normalize(
                    model2Input.value
                );

            if (
                sameCompany &&
                sameModel
            ) {
                showValidationError(
                    model2Input
                );

                showInlineError(
                    "Please select two different cars to compare."
                );

                valid = false;
            }
        }

        return valid;
    }

    function showValidationError(input) {
        if (!input) {
            return;
        }

        input.classList.add(
            "is-invalid"
        );

        input.setAttribute(
            "aria-invalid",
            "true"
        );

        input
            .closest(
                ".comparison-field, .requirements-field"
            )
            ?.classList.add(
                "has-error"
            );
    }

    function clearValidationError(input) {
        if (!input) {
            return;
        }

        input.classList.remove(
            "is-invalid"
        );

        input.setAttribute(
            "aria-invalid",
            "false"
        );

        input
            .closest(
                ".comparison-field, .requirements-field"
            )
            ?.classList.remove(
                "has-error"
            );
    }

    function showInlineError(message) {
        let error =
            $("#comparisonInlineError");

        if (!error) {
            error =
                document.createElement(
                    "div"
                );

            error.id =
                "comparisonInlineError";

            error.className =
                "comparison-error";

            comparisonForm?.prepend(
                error
            );
        }

        error.innerHTML = `
            <i class="fas fa-circle-exclamation"></i>
            <span>${escapeHTML(
                message
            )}</span>
        `;

        error.classList.add(
            "is-visible"
        );

        clearTimeout(
            error._hideTimer
        );

        error._hideTimer =
            setTimeout(() => {
                error.classList.remove(
                    "is-visible"
                );
            }, 4000);
    }

    function setSubmitState(
        button,
        loading
    ) {
        if (!button) {
            return;
        }

        const small =
            $(".compare-submit-text small", button);

        const strong =
            $(".compare-submit-text strong", button);

        if (
            !button.dataset.defaultSmall
        ) {
            button.dataset.defaultSmall =
                small?.textContent ||
                "RUN ANALYSIS";
        }

        if (
            !button.dataset.defaultStrong
        ) {
            button.dataset.defaultStrong =
                strong?.textContent ||
                "Compare Cars";
        }

        button.disabled =
            loading;

        button.classList.toggle(
            "is-loading",
            loading
        );

        button.setAttribute(
            "aria-busy",
            String(loading)
        );

        if (loading) {
            if (small) {
                small.textContent =
                    "PLEASE WAIT";
            }

            if (strong) {
                strong.textContent =
                    "Comparing Cars...";
            }
        } else {
            if (small) {
                small.textContent =
                    button.dataset.defaultSmall;
            }

            if (strong) {
                strong.textContent =
                    button.dataset.defaultStrong;
            }
        }
    }

    function initializeInputFocus() {
        $$(".comparison-input, .requirements-input")
            .forEach((input) => {
                input.addEventListener(
                    "focus",
                    () => {
                        input
                            .closest(
                                ".comparison-field, .requirements-field"
                            )
                            ?.classList.add(
                                "is-focused"
                            );
                    }
                );

                input.addEventListener(
                    "blur",
                    () => {
                        input
                            .closest(
                                ".comparison-field, .requirements-field"
                            )
                            ?.classList.remove(
                                "is-focused"
                            );
                    }
                );
            });
    }

    function initializeResultAnimations() {
        if (!comparisonResults) {
            return;
        }

        const cards =
            $$(".metric-card, .performance-card, .fuel-card, .match-card", comparisonResults);

        cards.forEach(
            (card, index) => {
                card.style.setProperty(
                    "--comparison-delay",
                    `${Math.min(
                        index * 60,
                        360
                    )}ms`
                );
            }
        );

        if (reducedMotion) {
            return;
        }

        requestAnimationFrame(
            () => {
                initializeMetricBars();
                initializePerformanceBars();
                initializeMatchBars();
            }
        );
    }

    function animateBarsInside(container) {
        if (!container) {
            return;
        }

        requestAnimationFrame(() => {
            initializeMetricBarsInside(
                container
            );

            $$(".performance-fill", container)
                .forEach((bar) => {
                    const value =
                        parseNumber(
                            bar.dataset.value ??
                            bar.dataset.width
                        );

                    if (
                        value !== null
                    ) {
                        setBarWidth(
                            bar,
                            value
                        );
                    }
                });
        });
    }

    function initializeMetricBarsInside(
        container
    ) {
        $$(".metric-card[data-value1][data-value2]", container)
            .forEach((card) => {
                const value1 =
                    parseNumber(
                        card.dataset.value1
                    );

                const value2 =
                    parseNumber(
                        card.dataset.value2
                    );

                if (
                    value1 === null ||
                    value2 === null
                ) {
                    return;
                }

                const bars =
                    $$(".comparison-bar span", card);

                if (bars.length < 2) {
                    return;
                }

                const max =
                    Math.max(
                        value1,
                        value2,
                        1
                    );

                setBarWidth(
                    bars[0],
                    (value1 / max) * 100
                );

                setBarWidth(
                    bars[1],
                    (value2 / max) * 100
                );
            });
    }

    function setBarWidth(
        bar,
        width
    ) {
        if (!bar) {
            return;
        }

        const numeric =
            parseFloat(
                String(width)
                    .replace(
                        "%",
                        ""
                    )
                    .trim()
            );

        if (
            !Number.isFinite(
                numeric
            )
        ) {
            return;
        }

        const safe =
            Math.max(
                0,
                Math.min(
                    100,
                    numeric
                )
            );

        bar.dataset.width =
            String(safe);

        if (reducedMotion) {
            bar.style.width =
                `${safe}%`;

            return;
        }

        bar.style.width =
            "0%";

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                bar.style.width =
                    `${safe}%`;
            });
        });
    }

    function getVehicleName(vehicle) {
        const company =
            vehicle === 1
                ? company1Input?.value.trim()
                : company2Input?.value.trim();

        const model =
            vehicle === 1
                ? model1Input?.value.trim()
                : model2Input?.value.trim();

        return [
            company,
            model
        ]
            .filter(Boolean)
            .join(" ");
    }

    function parseNumber(value) {
        if (
            value === undefined ||
            value === null ||
            value === ""
        ) {
            return null;
        }

        const match =
            String(value).match(
                /-?\d+(?:\.\d+)?/
            );

        if (!match) {
            return null;
        }

        const number =
            Number(match[0]);

        return Number.isFinite(
            number
        )
            ? number
            : null;
    }

    function normalize(value) {
        return String(
            value || ""
        )
            .trim()
            .toLowerCase()
            .replace(
                /[\s_-]+/g,
                " "
            );
    }

    function escapeHTML(value) {
        return String(value)
            .replace(
                /&/g,
                "&amp;"
            )
            .replace(
                /</g,
                "&lt;"
            )
            .replace(
                />/g,
                "&gt;"
            )
            .replace(
                /"/g,
                "&quot;"
            )
            .replace(
                /'/g,
                "&#039;"
            );
    }

    function showLoader() {
        if (!loader) {
            return;
        }

        loader.classList.add(
            "active"
        );

        loader.setAttribute(
            "aria-hidden",
            "false"
        );

        loader.style.display =
            "flex";

        document.body.classList.add(
            "comparison-loading"
        );
    }

    function hideLoader() {
        if (!loader) {
            return;
        }

        loader.classList.remove(
            "active"
        );

        loader.setAttribute(
            "aria-hidden",
            "true"
        );

        loader.style.display =
            "none";

        document.body.classList.remove(
            "comparison-loading"
        );
    }

    function handlePageShow() {
        hideLoader();

        setSubmitState(
            submitButton,
            false
        );

        updateVehiclePreview(1);
        updateVehiclePreview(2);

        if (comparisonResults) {
            initializeMetricBars();
            initializePerformanceBars();
            initializeMatchBars();
        }
    }
});