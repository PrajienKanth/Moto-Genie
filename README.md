<div align="center">

<img src="static/images/logo.png" alt="Moto Genie logo" width="150">

# Moto Genie

**Your AI guide for cars and bikes. Ask, compare, calculate.**

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.x-000000?logo=flask&logoColor=white)
![Gemini](https://img.shields.io/badge/Google%20Gemini-AI-4285F4?logo=google&logoColor=white)
![Render](https://img.shields.io/badge/Deployed%20on-Render-46E3B7?logo=render&logoColor=white)

[Live Demo](#live-demo) · [Features](#features) · [Screenshots](#screenshots) · [Installation](#installation) · [Author](#author)

</div>

---

## About the Project

Moto Genie is an AI assistant for cars and bikes. You pick a vehicle, ask a question in plain language and get a
short, clear answer based on a local dataset of about 29,700 car variants and 760 bikes.

The app finds the most relevant records with TF-IDF retrieval (RAG) and sends them to Google Gemini, which answers
using only that data. If a fact is missing, it says so instead of guessing.
To save tokens, only the dataset fields related to the question (for example fuel fields for a fuel question) are sent to Gemini. If the dataset does not cover the question (for example "is this bike good for mountains?"), Gemini answers from its own knowledge and says so.

The datasets are in the `data/` folder and were cleaned in `data/dataset_cleaning.ipynb`:

- **Cars** (29,790 to 29,695 rows): 95 duplicate rows removed, 10 year-only model names rebuilt, 21 company typos fixed
- **Bikes** (760 rows): cooling, gears, body type and Yes/No columns standardised, 165 missing fuel types filled only where the row proves it

To re-run the cleaning, open the notebook inside the `data/` folder and run all cells. It reads `data/raw/` and rewrites the two cleaned CSVs.

## Live Demo

Deployed on Render: **https://moto-genie-q48w.onrender.com**

On the free plan the app sleeps after a period of inactivity, so the first request can take around a minute.

## Features

### Car services
- **Car Specification:** pick a company and model, ask anything in plain language and get a short, clear answer
- **Car Comparison:** compare two cars for your needs, with a side-by-side details table

### Bike services
- **Bike Specification:** the same easy flow for 760 bikes and scooters
- **Bike Comparison:** compare two bikes with a side-by-side table

### For all vehicles
- **AI Assistant:** floating chat on every page. Say "recommend a bike for a hill trip" and it suggests bikes from the dataset with buttons that open the matching page, already filled in. It opens the comparison page for "compare X and Y" and the calculator for trip-cost questions
- **Fuel Cost Calculator:** trip cost from distance, mileage and fuel price, with round-trip cost and a price-rise estimate

### Experience
- **Read aloud:** Play, Pause and Stop, with the current word highlighted
- **Voice input:** microphone inside the question box
- **PDF and Word export:** report-style document with your question, named after the vehicle (for example `2024 BMW X5.pdf`)
- **Searchable dropdowns:** type "bmw" and BMW shows first
- **Responsive design:** works from phones to 4K screens, with one shared navbar

## Technologies Used

| Area | Tools |
| --- | --- |
| Backend | Python, Flask |
| Data and retrieval | pandas, NumPy, scikit-learn (TF-IDF) |
| AI | Google Gemini (`google-genai`) |
| Frontend | HTML (Jinja), CSS, JavaScript |
| Deployment | gunicorn |

## Installation

You need Python 3.10 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/PrajienKanth/Moto-Genie.git
cd Moto-Genie

python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate

pip install -r requirements.txt
cp .env.example .env
```

Open `.env` and set:

```
GENAI_API_KEY=your_gemini_api_key
FLASK_SECRET_KEY=your_secret_key
```

Generate a secret key with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

## How to Run

```bash
python app.py
```

Open http://127.0.0.1:5000 in your browser.

For production:

```bash
gunicorn app:app --workers 2 --timeout 120
```

### Deploy on Render

1. Push the project to GitHub.
2. On Render, create a **New Web Service** and connect the repository.
3. Use these settings:

| Setting | Value |
| --- | --- |
| Runtime | Python 3 |
| Build command | `pip install -r requirements.txt` |
| Start command | `gunicorn app:app --workers 1 --timeout 120` |

4. Add environment variables: `GENAI_API_KEY`, `FLASK_SECRET_KEY` and `SESSION_COOKIE_SECURE=1`.

Use one worker on small plans. Each worker builds its own search index (about 300 MB of memory), and the free plan has
512 MB. If the service restarts with an out-of-memory error, upgrade the plan.

## Project Structure

```
Moto-Genie/
├── app.py                  # Routes, prompts, Gemini calls, chat API
├── rag.py                  # TF-IDF retriever
├── assistant.py            # chat assistant: intent, recommendations, page links
├── data/
│   ├── cars-dataset.csv        # Cleaned car data
│   ├── bike_data.csv           # Cleaned bike data
│   ├── dataset_cleaning.ipynb  # Notebook that cleaned the datasets
│   └── raw/                    # Original, uncleaned files
├── screenshots/            # README images
├── requirements.txt
├── .env.example
├── templates/              # HTML pages and chat widget
└── static/
    ├── css/
    ├── js/
    └── images/
```

## Screenshots

### Home

![Home](screenshots/home.png)

### Car Features

| Car Specification | Car Comparison |
| --- | --- |
| ![Car Specification](screenshots/car-specification.png) | ![Car Comparison](screenshots/car-comparison.png) |
| Ask about any car and get a short answer from the dataset. | Compare two cars side by side for your needs. |

### Bike Features

| Bike Specification | Bike Comparison |
| --- | --- |
| ![Bike Specification](screenshots/bike-specification.png) | ![Bike Comparison](screenshots/bike-comparison.png) |
| Ask about any bike or scooter. | Compare two bikes with a clear details table. |

### Tools for All Vehicles

| AI Assistant | Fuel Cost Calculator |
| --- | --- |
| ![AI Assistant](screenshots/ai-assistant.png) | ![Fuel Cost Calculator](screenshots/fuel-cost.png) |
| Recommends vehicles and opens the right page with details filled in. | Shows trip cost, round-trip cost and a price-rise estimate. |

Add your screenshots to a `screenshots/` folder using the file names above.

## Future Enhancements

- Trim selector, so answers use one exact variant
- Embedding-based retrieval for better matching of unusual questions
- Car price data
- Live petrol/diesel price API and distance API, so the fuel calculator fills the price and distance automatically
- User accounts and saved comparisons
- Shared rate limiting with Redis for multi-server deployment

## Author

**Prajienkanth B**
B.Tech in Artificial Intelligence and Data Science
