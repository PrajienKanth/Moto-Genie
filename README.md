# Moto Genie

**An AI vehicle assistant for cars and bikes.** Pick a vehicle, ask a question in plain language and get a
short, clear answer grounded in a local dataset. Compare two vehicles, calculate fuel cost, listen to the
answer, or download it as a PDF or Word document.

Built with Flask, a TF-IDF retriever (RAG) and Google Gemini.

> **Author:** Prajienkanth B · B.Tech Artificial Intelligence and Data Science

---

## Contents

1. [Features](#features)
2. [How it works](#how-it-works)
3. [Tech stack](#tech-stack)
4. [Quick start](#quick-start)
5. [Configuration](#configuration)
6. [Project structure](#project-structure)
7. [Pages and API](#pages-and-api)
8. [Using the app](#using-the-app)
9. [Datasets](#datasets)
10. [Security](#security)
11. [Testing](#testing)
12. [Deployment](#deployment)
13. [Known limitations](#known-limitations)
14. [Troubleshooting](#troubleshooting)

---

## Features

| Feature | Description |
| --- | --- |
| **Car and bike specifications** | Choose a company and model, ask anything, get an answer based on the dataset |
| **Comparison** | Compare two cars or two bikes against your own needs (budget, usage, priorities) |
| **Fuel-cost calculator** | Trip fuel cost from distance, mileage and fuel price |
| **Chat assistant** | Floating Moto Genie button on every page. Replies in 50 words or fewer, remembers the conversation |
| **Clean answers** | Headings, bullets and bold text. No stray asterisks or markdown symbols |
| **Read aloud** | Reads the answer sentence by sentence and highlights the current word. Pause and resume |
| **PDF and Word export** | Print-ready A4 document with header, specifications, answer and page numbers |
| **Simple dropdowns** | Type to filter companies and models by their first letters, A to Z, case-insensitive |
| **Responsive** | Phones, tablets, laptops and 2K / 4K screens, with no sideways scrolling |
| **Friendly failures** | Error pages (403, 404, 429, 500, 503) and retry states in chat |

## How it works

```mermaid
flowchart LR
    U[User question] --> F[Flask route]
    F --> R["rag.py<br/>TF-IDF retrieval"]
    D[(Car and bike CSV)] --> R
    R -->|matching records| P[Prompt builder]
    F --> P
    P --> G[Gemini API]
    G --> A[Answer]
    A --> UI["Formatted answer<br/>speech, PDF, DOC"]
```

1. **Retrieve.** At startup `rag.py` builds a TF-IDF index (unigrams and bigrams) over every car and bike
   record. For a selected vehicle, all variants of that exact model come first, then the closest matches.
2. **Prompt.** `app.py` builds a prompt from the rules, the retrieved records and the question. Records and
   chat history are labelled as data, so text inside them is never followed as instructions.
3. **Generate.** Gemini answers using only that context and says so when a fact is missing. Every question goes to
   Gemini; the vehicle details card on the spec pages comes straight from the dataset.
4. **Present.** `static/js/ai-response.js` converts the text into clean headings and lists, then powers read-aloud
   and the PDF / Word export.

Retrieval is keyword based (TF-IDF), not embeddings.

## Tech stack

| Layer | Tools |
| --- | --- |
| Backend | Python 3.10+, Flask |
| Data and retrieval | pandas, NumPy, scikit-learn (TF-IDF) |
| AI | Google Gemini through the `google-genai` SDK |
| Frontend | Jinja templates, CSS, vanilla JavaScript (no framework) |
| Production | gunicorn |

## Quick start

You need Python 3.10 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
# 1. Create a virtual environment
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Add your settings
cp .env.example .env                 # then edit .env

# 4. Run
python app.py                        # http://127.0.0.1:5000
```

Startup builds the search index and takes a few seconds. Without `GENAI_API_KEY` every page still loads, and AI
answers show a friendly error.

Create a secret key for `.env`:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

## Configuration

Set these in `.env` (loaded automatically) or as environment variables.

### Required

| Variable | Purpose |
| --- | --- |
| `GENAI_API_KEY` | Gemini API key |
| `FLASK_SECRET_KEY` | Signs the session cookie and chat CSRF token. Required in production. If it changes, or differs between workers, sessions are invalidated |

### Model and answer length

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Model ID |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Tried once if the main model is unknown or unavailable for your key |
| `GEMINI_ANSWER_TOKENS` | `300` | Target length of normal answers. A short, clear answer is requested; `0` removes the limit |
| `CHAT_ANSWER_WORDS` | `50` | Maximum words in a chat-widget answer. `0` uses the normal limit |
| `GEMINI_MAX_OUTPUT_TOKENS` | `300` | Hard cap on thinking plus answer. Minimum accepted value is 100 |
| `GEMINI_THINKING_LEVEL` | `minimal` | `minimal`, `low`, `medium` or `high`. Use `low` if your model rejects `minimal` |
| `GEMINI_TEMPERATURE` | `0.6` | Ignored automatically for `gemini-4-*` models |

Thinking tokens count toward `GEMINI_MAX_OUTPUT_TOKENS`. That is why thinking is `minimal` by default: it leaves
almost the whole 300 tokens for the answer. If an answer ever comes back empty because the cap was used up, the app
retries once with a larger cap (up to 1200). If it keeps happening, raise `GEMINI_MAX_OUTPUT_TOKENS`.

### Server

| Variable | Default | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_REQUESTS` | `20` | POST requests allowed per IP per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate-limit window |
| `SESSION_COOKIE_SECURE` | `0` | Set to `1` when serving over HTTPS |
| `FLASK_DEBUG` | `0` | `1` only for local debugging |

### Choosing a Gemini model

| Model ID | Notes |
| --- | --- |
| `gemini-3.6-flash` | Default. Fast and inexpensive, a good fit for chat |
| `gemini-3.5-flash-lite` | Default fallback. Lowest cost |
| `gemini-3.8-flash` | Latest stable Flash. Rejects `minimal` thinking, so set `GEMINI_THINKING_LEVEL=low` |
| `gemini-4-argon` | Newest. Paid only, ignores temperature, can be slower. Raise `GEMINI_MAX_OUTPUT_TOKENS` if you use it |

Model IDs and pricing change often. Check the [Gemini models page](https://ai.google.dev/gemini-api/docs/models).
If you see a warning about `thinking_level`, upgrade the SDK with `pip install -U google-genai`.

## Project structure

```
Moto-Genie/
├── app.py                  # Routes, prompts, Gemini calls, CSRF, rate limiter, chat API
├── rag.py                  # TF-IDF retriever over the car and bike datasets
├── cars-dataset.csv        # ~29.8k car variants
├── bike_data.csv           # 760 bikes
├── requirements.txt
├── .env.example            # Copy to .env
├── templates/
│   ├── index.html, about.html, car*.html, bike*.html, fuel_cost.html
│   ├── _chatbot.html       # Chat widget, included on the main pages
│   └── 403, 404, 429, 500, 503 .html
├── static/
│   ├── css/
│   │   ├── navbar.css, style.css, <page>.css
│   │   ├── chatbot.css, combobox.css
│   │   ├── ai-response.css # Formatted answer styles
│   │   └── responsive.css  # 2K / 4K scaling
│   ├── js/
│   │   ├── <page>.js       # One script per page
│   │   ├── ai-response.js  # Answer formatter, read-aloud, PDF and Word export
│   │   ├── chatbot.js      # Chat widget
│   │   └── combobox.js     # Searchable dropdown
│   └── images/
└── tests/test_app.py       # Unit tests (no API key or network needed)
```

## Pages and API

| Route | Method | Description |
| --- | --- | --- |
| `/` | GET | Home |
| `/about` | GET | About |
| `/car`, `/bike` | GET | Landing pages |
| `/car_specification`, `/bike_specification` | GET, POST | Ask about one vehicle |
| `/car_comparison`, `/bike_comparison` | GET, POST | Compare two vehicles |
| `/fuel_cost` | GET, POST | Fuel-cost calculator |
| `/chat` | POST (JSON) | Chat assistant. Body: `{"message": "..."}`. Needs the `X-CSRFToken` header |
| `/chat/reset` | POST | Clears this session's chat memory. Needs the `X-CSRFToken` header |

## Using the app

### Specification and comparison pages
1. Type or pick a company, then a model.
2. Ask your question (or, for comparisons, your requirements).
3. Read the answer, or use the buttons under it:
   - **Listen**: read aloud with the current word highlighted. Pause remembers the position.
   - **PDF**: opens the browser print dialog. Choose *Save as PDF*.
   - **DOC**: downloads a Word file.

The exported document is laid out like a report: Moto Genie header and date, a summary table, the vehicle
specifications (or the side-by-side comparison table), the answer, and a footer with page numbers.

### Chat assistant
- The round Moto Genie button sits at the bottom-right. It animates with an orbit ring and a short hello bubble,
  and honours the *reduce motion* setting.
- Answers are limited to 50 words. Follow-up questions work because the conversation is kept for 30 minutes.
- Starter chips are in `templates/_chatbot.html`. Any element with `data-open-chat` opens the assistant.
- Failed requests show **Try again**. Requests time out after 45 seconds.

### Dropdowns
- **Type to filter:** the list shows names that start with what you typed, A to Z, ignoring case. `b` or `B`
  lists BENTLEY, BMW, BRISTOL and so on. Typing `bmw` shows BMW first.
- **Fallback:** if nothing starts with the text, it tries a word that starts with it, then a match anywhere, so
  `3 series` still finds BMW 3 Series.
- **Click or tap** an empty or already chosen field to see the full A to Z list.
- **Keys:** `Up`, `Down`, `Enter`, `Esc`.
- **Small and zoom-safe:** a compact list that scrolls inside itself, flips above the field when there is no room
  below, and lines up correctly on 2K and 4K screens.

## Datasets

| File | Rows | Notes |
| --- | --- | --- |
| `cars-dataset.csv` | 29,790 | One row per engine or trim variant, so a model such as *Volvo S80* appears many times. No price column |
| `bike_data.csv` | 760 | Includes price (often a range), status and fuel type |

Many columns are sparse and some values contain typos. When a fact is missing, the assistant is told to say it is
not available instead of guessing. To use your own data, keep the same column names or adjust the mappings in
`app.py` and `rag.py`.

## Security

- **CSRF:** chat endpoints require a per-session token in the `X-CSRFToken` header.
- **Rate limiting:** an in-memory limiter caps POST requests per IP.
- **Input limits:** free text and vehicle names are length-capped before reaching a prompt.
- **Prompt-injection guard:** retrieved records and chat history are labelled as data.
- **Safe rendering:** model output is escaped before it is shown, spoken or exported, so it cannot inject markup.
- **No error leakage:** users see friendly messages; details stay in the server log.
- **Cookies:** `HttpOnly`, `SameSite=Lax`, and `Secure` when `SESSION_COOKIE_SECURE=1`.
- **Secrets:** `.env` is git-ignored. Never commit your API key.

## Testing

```bash
python -m unittest discover tests
```

The tests stub the Gemini SDK, so they need no key or network. They cover page loading, both comparison prompts,
trim-variant retrieval, chat validation, CSRF, reset, rate limiting, model selection and fallback, token-budget
handling, answer-length instructions and the fuel-cost calculator.

## Deployment

```bash
gunicorn app:app --workers 2 --timeout 120
```

Before going live:

1. Set one fixed `FLASK_SECRET_KEY`, shared by every worker.
2. Set `SESSION_COOKIE_SECURE=1` and serve over HTTPS.
3. The rate limiter keeps counters in memory per worker. For several workers or servers, use a shared store such
   as Redis (for example Flask-Limiter).
4. Each worker builds its own search index (about 300 MB of memory), so size the instance accordingly.
5. Keep `FLASK_DEBUG` off.
6. Static files are served with a `?v=<modified time>` suffix, so browsers pick up CSS and JS changes immediately even though they are cached.

## Known limitations

- There is no trim picker yet. The assistant is given all variants of the chosen car model.
- Retrieval finds records by similarity, so it cannot rank the whole dataset. Questions such as "cheapest" or
  "most powerful" are answered from the closest records, not computed over everything.
- Cars have no price data.
- Retrieval is keyword based. Unusual phrasing can miss; embeddings would improve it.
- The datasets are static snapshots and may be out of date.
- Model availability depends on your key and region. If the main model is rejected, the app retries once with
  `GEMINI_FALLBACK_MODEL`.
- The PDF button uses the browser's print dialog, so the final file name and margins depend on the browser.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Generic AI error | `GENAI_API_KEY` missing or invalid, or the model is not available to your key. Check the server log |
| Error mentioning `thinking_level` or `minimal` | Your model does not accept `minimal`. Set `GEMINI_THINKING_LEVEL=low` |
| Empty answers or "token budget" errors | Thinking used the whole cap. Raise `GEMINI_MAX_OUTPUT_TOKENS` or lower `GEMINI_THINKING_LEVEL`. An old `.env` may hold an outdated value |
| Chat says "Your session expired" | CSRF token no longer matches. Refresh the page. In production use one fixed `FLASK_SECRET_KEY` |
| 429 "too many requests" | Slow down, or raise `RATE_LIMIT_REQUESTS` |
| Startup is slow | The index is built on boot, which takes a few seconds |
| Dropdown shows no models | Pick a company first. Models load per company |
| Icons, fonts or animations missing | Some libraries load from CDNs. Check your internet access |
| Speech button does nothing | Your browser has no speech voices installed. Try Chrome or Edge |
