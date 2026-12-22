"""Smart helpers for the chat assistant.

What it does, without calling the AI model:
  * detect what the user wants (recommend / compare / specs / fuel cost),
  * pick a few matching vehicles from our own datasets,
  * build links that open the right service page with the fields already filled.

The AI model is still used for ordinary questions (see /chat in app.py).
"""
import math
import re

# Intent detection

FUEL_RE = re.compile(
    r"fuel\s*(cost|calculator|expense|budget)|(trip|travel|journey|drive)\s*cost|cost\s*of\s*(a\s*)?"
    r"(trip|travel|journey|fuel|petrol|diesel)|(petrol|diesel|fuel)\s*(cost|expense)|"
    r"calculate.{0,20}(fuel|petrol|diesel|trip)|how much.{0,25}(petrol|diesel|fuel)", re.I)
COMPARE_RE = re.compile(r"\bcompar(e|ing|ison)\b|\bvs\.?\b|\bversus\b|difference between|\bbetter than\b", re.I)
RECOMMEND_RE = re.compile(
    r"recommend|suggest|\bbest\b|which (one|bike|car|scooter)|good (bike|car|scooter)|suitable|"
    r"should i (buy|get|take)|\bideal\b|options? for|looking for|(i )?(need|want) (a|an)\b|top \d+", re.I)
OPEN_RE = re.compile(r"\b(open|take me|go to|navigate|show me the|bring me)\b", re.I)

USE_CASES = [
    ("hill", r"hill|mountain|off[- ]?road|trail|rough|ghat|himalaya|trek|offroad|adventure"),
    ("touring", r"tour|long (ride|trip|drive|distance)|highway|road ?trip|cross[- ]country"),
    ("sport", r"sport|fast|speed|perform|track|racing|quick|powerful"),
    ("family", r"family|kids|spacious|space|seven|7 seat|passenger|luggage"),
    ("mileage", r"mileage|economy|economical|efficient|fuel[- ]?saving|save fuel|low running"),
    ("city", r"city|commut|daily|office|traffic|college|school|short"),
    ("scooter", r"scooter|ladies|girls?|women"),
    ("electric", r"electric|\bev\b|battery"),
    ("beginner", r"beginner|first (bike|car)|learner|new rider"),
]


def detect_vehicle_type(text):
    t = (text or "").lower()
    bike = re.search(r"\b(bikes?|motorcycles?|scooters?|scooterettes?|mopeds?|two[- ]?wheelers?|rider|riding)\b", t)
    car = re.search(r"\b(cars?|sedans?|suvs?|hatchbacks?|coupes?|mpvs?|wagons?|vans?|trucks?|four[- ]?wheelers?)\b", t)
    if bike and not car:
        return "bike"
    if car and not bike:
        return "car"
    return None


def detect_use_case(text):
    t = (text or "").lower()
    for name, pattern in USE_CASES:
        if re.search(pattern, t):
            return name
    return None


def parse_budget(text):
    """Return a budget in rupees ('under 1.5 lakh', 'below 80000', '2 lakh')."""
    t = (text or "").lower().replace(",", "")
    m = re.search(r"(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l\b)", t)
    if m:
        return float(m.group(1)) * 100000
    m = re.search(r"(\d+(?:\.\d+)?)\s*(k|thousand)\b", t)
    if m:
        return float(m.group(1)) * 1000
    m = re.search(r"(?:under|below|within|budget|upto|up to|less than|max)\D{0,8}(\d{5,8})", t)
    if m:
        return float(m.group(1))
    return None


def detect_fuel_type(text):
    t = (text or "").lower()
    for key in ("diesel", "electric", "petrol", "gas", "cng", "lpg"):
        if key in t:
            return "gas" if key in ("cng", "lpg") else key
    return None


def fuel_numbers(text):
    """Pull km / mileage / price out of a sentence when the user gave them."""
    t = (text or "").lower().replace(",", "")
    out = {}
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:km|kms|kilometers|kilometres)\b(?!\s*/)", t)
    if m:
        out["distance"] = m.group(1)
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:km\s*/\s*l|kmpl|kpl)", t)
    if m:
        out["efficiency"] = m.group(1)
    m = re.search(r"(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rupees|rs)\b", t)
    if m:
        out["price"] = m.group(1) or m.group(2)
    return out


# Vehicle name matching

def _norm(text):
    return re.sub(r"[^a-z0-9]+", " ", str(text).lower()).strip()


def _strip_company(model, company):
    m, c = str(model), str(company)
    for _ in range(2):                        # "ALFA ROMEO 2023 Alfa Romeo Stelvio"
        m = re.sub(r"^\s*\d{4}\s+", "", m)
        if m.lower().startswith(c.lower()):
            m = m[len(c):]
    return m.strip()


def _short_name(model, company):
    """Model name without company, (2017-2020) ranges, (E90) codes or a leading year."""
    return re.sub(r"\s*\([^)]*\)", "", _strip_company(model, company)).strip()


class Finder:
    """Finds vehicle names written in a chat message."""

    def __init__(self, cars_df, bikes_df):
        self.entries = []          # (key, type, company, model, rank)
        self._index(cars_df, "car", "Company", "Model")
        self._index(bikes_df, "bike", "company_name", "model")
        self.entries.sort(key=lambda e: -len(e[0]))

    def _index(self, df, kind, ccol, mcol):
        if df is None or df.empty or not {ccol, mcol}.issubset(df.columns):
            return
        seen = {}
        for company, model in df[[ccol, mcol]].dropna().drop_duplicates().itertuples(index=False):
            company, model = str(company).strip(), str(model).strip()
            short = _short_name(model, company)
            years = re.findall(r"\d{4}|present", model.lower())
            rank = 9999 if "present" in years else (max(int(y) for y in years) if years else 0)   # newest wins
            key = _norm(f"{company} {short}")
            if len(key) < 4:
                continue
            old = seen.get((kind, key))
            if old is None or rank > old[4]:
                seen[(kind, key)] = (key, kind, company, model, rank)
        self.entries.extend(seen.values())

    def find(self, text, limit=2):
        padded = f" {_norm(text)} "
        found, used = [], padded
        for key, kind, company, model, _ in self.entries:
            needle = f" {key} "
            if needle in used:
                found.append({"type": kind, "company": company, "model": model})
                used = used.replace(needle, " ", 1)
                if len(found) >= limit:
                    break
        return found


# Number parsing for the datasets

def _num(text, pattern=r"\d+(?:\.\d+)?"):
    m = re.search(pattern, str(text).replace(",", ""))
    return float(m.group(0)) if m else None


def _price(text):
    nums = re.findall(r"\d[\d,]*", str(text))
    if not nums:
        return None
    return float(nums[0].replace(",", ""))


def _text(value):
    value = str(value or "").strip()
    return "" if value.lower() == "nan" else value


def _bike_facts(row):
    power = _num(row.get("Maximum Power"))
    raw_power = str(row.get("Maximum Power"))
    if power is not None and re.search(r"\d\s*kw(h)?\b", raw_power, re.I):
        power *= 1.34
    elif power is not None and re.search(r"\d\s*w(att)?s?\b", raw_power, re.I):
        power /= 745.7
    return {
        "body": _text(row.get("Body Type")),
        "fuel": str(row.get("Fuel Type") or "").strip(),
        "cc": _num(row.get("Displacement")),
        "power": power if power and power < 400 else None,
        "clear": _num(row.get("Ground Clearance")),
        "weight": _num(row.get("Kerb/Wet Weight")),
        "tank": _num(row.get("Fuel Tank Capacity")),
        "price": _price(row.get("price")),
    }


def _car_facts(row):
    clear = None
    m = re.search(r"\((\d+)\s*mm\)", str(row.get("Ground Clearance")))
    if m:
        clear = float(m.group(1))
    if clear and not 80 <= clear <= 400:
        clear = None                       # bad value in the data
    power = _num(row.get("Power(BHP)")) or _num(row.get("Power(HP)"))
    cargo = None
    m = re.search(r"\((\d+)\s*L\)", str(row.get("Cargo Volume")))
    if m:
        cargo = float(m.group(1))
    l100 = None
    m = re.search(r"\((\d+(?:\.\d+)?)\s*L/100", str(row.get("Combined mpg")))
    if m:
        l100 = float(m.group(1))
    years = re.findall(r"\d{4}", str(row.get("Production years")))
    return {
        "body": _text(row.get("Body style")),
        "segment": _text(row.get("Segment")),
        "fuel": str(row.get("Fuel") or "").strip(),
        "drive": str(row.get("Drive Type") or "").strip(),
        "cc": _num(row.get("Displacement")),
        "power": power,
        "clear": clear,
        "cargo": cargo,
        "l100": l100,
        "last_year": int(years[-1]) if years else 0,
    }


# Scoring

def _clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def _score_bike(f, use, budget):
    body = f["body"].lower()
    s = 0.0
    scooter = "scooter" in body or "moped" in body
    if f["fuel"].lower().startswith("electric") and use != "electric":
        s -= 2
    if use == "hill":
        s += 5 if "adventure" in body else 1.5 if "touring" in body else 0
        s += 3 * _clamp(((f["clear"] or 0) - 150) / 60)
        s += 2 * _clamp(((f["power"] or 0) - 10) / 12)
        s -= 3 if (f["power"] or 0) > 60 else 0            # too heavy and wild for a hill trip
        s += 1 if f["cc"] and 150 <= f["cc"] <= 500 else 0
        s -= 6 if scooter or "sport" in body or "superbike" in body else 0
    elif use == "touring":
        s += 5 if "touring" in body else 4 if "adventure" in body else 2 if "cruiser" in body else 0
        s += 2 * _clamp(((f["tank"] or 0) - 10) / 8) + 2 * _clamp(((f["power"] or 0) - 12) / 25)
        s -= 6 if scooter else 0
    elif use == "sport":
        s += 4 if any(k in body for k in ("sport", "superbike")) else 2 if "naked" in body else 0
        s += 4 * _clamp((f["power"] or 0) / 60)
        s -= 6 if scooter else 0
    elif use == "scooter":
        s += 6 if scooter else -6
        s += 1 * _clamp((f["power"] or 0) / 12)
    elif use == "electric":
        s += 8 if f["fuel"].lower().startswith("electric") else -8
    elif use == "mileage":
        s += 3 if "commuter" in body else 1 if scooter else 0
        s += 3 * _clamp((150 - (f["cc"] or 150)) / 70)
        s -= 3 if f["fuel"].lower().startswith("electric") else 0
    elif use == "beginner":
        s += 2 if "commuter" in body or "naked" in body or scooter else 0
        s += 2 * _clamp((200 - (f["cc"] or 200)) / 100) + 1 * _clamp((160 - (f["weight"] or 160)) / 60)
        s -= 4 if "superbike" in body else 0
    else:  # city / default
        s += 3 if "commuter" in body else 2 if scooter or "naked" in body else 0
        s += 2 * _clamp((160 - (f["cc"] or 160)) / 80) + 1 * _clamp((130 - (f["weight"] or 130)) / 60)
        s -= 3 if "superbike" in body or "sport" in body else 0
    if budget and f["price"]:
        s += 2 if f["price"] <= budget else -6
    elif budget and not f["price"]:
        s -= 1
    return s


EXOTIC = ("aston martin", "ferrari", "lamborghini", "mclaren", "bentley", "rolls", "maserati", "bugatti",
          "lotus", "koenigsegg", "pagani", "artega", "morgan", "caterham", "ariel", "noble", "spyker", "zenvo")


def _score_car(f, use, fuel, company=""):
    body = (f["body"] + " " + f["segment"]).lower()
    s = 0.0
    if use not in ("sport",):
        s -= 6 if any(x in company.lower() for x in EXOTIC) else 0
        s -= 2 if (f["power"] or 0) > 350 else 0
    suv = "suv" in body or "sports utility" in body
    if use == "hill":
        s += 5 if suv else 1 if "truck" in body else 0
        s += 3 * _clamp(((f["clear"] or 0) - 150) / 70)
        s += 2 if "all wheel" in f["drive"].lower() or "4x4" in f["drive"].lower() else 0
        s += 1 * _clamp(((f["power"] or 0) - 100) / 100)
    elif use == "family":
        s += 4 if suv or "van" in body or "mpv" in body else 1 if "wagon" in body else 0
        s += 3 * _clamp((f["cargo"] or 0) / 500)
    elif use == "touring":
        s += 3 if suv or "wagon" in body or "sedan" in body or "large" in body else 0
        s += 2 * _clamp(((f["power"] or 0) - 100) / 120) + 1 * _clamp((10 - (f["l100"] or 10)) / 5)
    elif use == "sport":
        s += 4 if any(k in body for k in ("coup", "convertible", "sport")) else 0
        s += 5 * _clamp((f["power"] or 0) / 450)
    elif use == "electric":
        s += 8 if str(f["fuel"]).lower().startswith(("electr", "ev")) else -8
    elif use in ("mileage", "city", "beginner", "scooter"):
        s += 3 if "hatch" in body or "compact" in body or "mini" in body else 0
        s += 4 * _clamp((9 - (f["l100"] or 9)) / 5)
        s -= 2 if (f["power"] or 0) > 250 else 0
    else:
        s += 2 if suv or "hatch" in body else 0
        s += 2 * _clamp((9 - (f["l100"] or 9)) / 5)
    if fuel and fuel in str(f["fuel"]).lower():
        s += 2
    s += 1.5 * _clamp((f["last_year"] - 2005) / 18)      # favour newer models
    return s


# Recommendation

USE_LABEL = {
    "hill": "a hill trip", "touring": "long touring", "sport": "performance",
    "family": "family use", "mileage": "good mileage", "city": "city riding",
    "scooter": "scooters", "electric": "electric rides", "beginner": "beginners",
}


_facts_cache = {}


def _cached(kind, df, builder):
    """Parse the dataset once (the data never changes while the app runs)."""
    key = (kind, id(df), len(df))
    if key not in _facts_cache:
        _facts_cache[key] = [(row, builder(row)) for row in df.to_dict("records")]
    return _facts_cache[key]


def recommend(vehicle_type, use, cars_df, bikes_df, budget=None, fuel=None, count=3):
    """Return up to `count` dicts: type, company, model, facts text."""
    picks = []
    if vehicle_type == "bike":
        df = bikes_df
        if df is None or df.empty:
            return picks
        rows = df[df["status"].astype(str).str.lower().isin(["available", ""]) | df["status"].isna()]
        scored = []
        for row, f in _cached("bike", rows, _bike_facts):
            scored.append((_score_bike(f, use, budget), row, f))
        scored.sort(key=lambda t: -t[0])
        per_company = {}
        for score, row, f in scored:
            company = str(row["company_name"])
            if per_company.get(company, 0) >= 1:
                continue
            per_company[company] = 1
            bits = [f["body"]]
            if f["cc"]:
                bits.append(f"{f['cc']:g} cc")
            if f["power"]:
                bits.append(f"{f['power']:g} HP")
            if f["clear"] and use in ("hill", "touring", None):
                bits.append(f"{f['clear']:g} mm clearance")
            if f["price"]:
                bits.append(f"about ₹{f['price']:,.0f}")
            picks.append({"type": "bike", "company": company, "model": str(row["model"]),
                          "facts": ", ".join(b for b in bits if b)})
            if len(picks) >= count:
                break
    else:
        df = cars_df
        if df is None or df.empty:
            return picks
        scored = []
        for row, f in _cached("car", df, _car_facts):
            if f["last_year"] and f["last_year"] < 2012:
                continue
            scored.append((_score_car(f, use, fuel, str(row["Company"])), row, f))
        scored.sort(key=lambda t: -t[0])
        seen = set()
        for score, row, f in scored:
            company = str(row["Company"])
            if company in seen:
                continue
            seen.add(company)
            bits = [re.sub(r"\s*\(.*", "", f["body"])]
            if f["power"]:
                bits.append(f"{f['power']:g} BHP")
            if f["clear"]:
                bits.append(f"{f['clear']:g} mm clearance")
            if f["drive"]:
                bits.append(f["drive"].replace(" Wheel Drive", "WD").replace("All", "A").replace("Front", "F").replace("Rear", "R"))
            picks.append({"type": "car", "company": company, "model": str(row["Model"]),
                          "facts": ", ".join(b for b in bits if b)})
            if len(picks) >= count:
                break
    return picks


# Page links (the service pages read these query parameters and fill the form)

def _q(params):
    from urllib.parse import urlencode
    return urlencode({k: v for k, v in params.items() if v not in (None, "")})


def spec_url(item):
    page = "/car_specification" if item["type"] == "car" else "/bike_specification"
    return f"{page}?{_q({'company': item['company'], 'model': item['model']})}"


def compare_url(kind, a=None, b=None):
    page = "/car_comparison" if kind == "car" else "/bike_comparison"
    params = {}
    if a:
        params.update({"company1": a["company"], "model1": a["model"]})
    if b:
        params.update({"company2": b["company"], "model2": b["model"]})
    return f"{page}?{_q(params)}" if params else page


def fuel_url(fuel=None, numbers=None):
    params = {"fuel": fuel}
    params.update(numbers or {})
    return f"/fuel_cost?{_q(params)}" if any(params.values()) else "/fuel_cost"


def display_name(item):
    """Readable name: no repeated company and no (2017-2020) range."""
    name = _short_name(item["model"], item["company"])
    company = item["company"].title() if item["company"].isupper() and len(item["company"]) > 3 else item["company"]
    return f"{company} {name}".strip()


# Main entry: decide what to do with a message

def plan(message, finder, cars_df, bikes_df, last_type=None):
    """Return None for a normal AI answer, or a dict with `text`, `actions`, `navigate`."""
    text = message.strip()
    lowered = text.lower()
    kind = detect_vehicle_type(text) or last_type
    named = finder.find(text, limit=2)
    if named and not detect_vehicle_type(text):
        kind = named[0]["type"]

    # 1. Fuel cost
    if FUEL_RE.search(lowered):
        url = fuel_url(detect_fuel_type(text), fuel_numbers(text))
        return {
            "intent": "fuel",
            "text": "I can work that out for you. The Fuel Cost calculator needs your mileage, distance and fuel price.",
            "actions": [{"label": "Open Fuel Cost calculator", "url": url, "primary": True}],
            "navigate": url if OPEN_RE.search(lowered) or fuel_numbers(text) else None,
            "vehicle_type": kind,
        }

    # 2. Comparison
    if COMPARE_RE.search(lowered):
        kind = (named[0]["type"] if named else kind) or "car"
        pair = [n for n in named if n["type"] == kind]
        if len(pair) == 2:
            url = compare_url(kind, pair[0], pair[1])
            return {
                "intent": "compare", "ai": True, "vehicle_type": kind,
                "actions": [{"label": f"Open {kind.title()} Comparison", "url": url, "primary": True}],
                "navigate": url,
            }
        page = compare_url(kind, pair[0] if pair else None)
        label = f"Open {kind.title()} Comparison"
        return {
            "intent": "compare",
            "text": "Tell me both models and I will compare them, or pick them in the comparison page.",
            "actions": [{"label": label, "url": page, "primary": True}],
            "navigate": page if OPEN_RE.search(lowered) else None,
            "vehicle_type": kind,
        }

    # 3. Recommendation
    if RECOMMEND_RE.search(lowered) and not (named and not detect_use_case(text)):
        kind = kind or "bike"
        use = detect_use_case(text)
        budget = parse_budget(text) if kind == "bike" else None
        picks = recommend(kind, use, cars_df, bikes_df, budget=budget, fuel=detect_fuel_type(text))
        if picks:
            label = USE_LABEL.get(use, "everyday use")
            lines = [f"For {label}, these {kind}s suit well:"]
            lines += [f"- {display_name(p)}: {p['facts']}" for p in picks]
            tail = "Tap a name to see its full specs"
            if len(picks) >= 2:
                tail += " or compare the top two"
            lines.append(tail + ".")
            if not use:
                lines.append("Tell me your use (city, touring, hills) or budget for sharper picks.")
            actions = [{"label": display_name(p), "url": spec_url(p)} for p in picks]
            if len(picks) >= 2:
                actions.append({"label": "Compare top 2", "url": compare_url(kind, picks[0], picks[1])})
            actions[0]["primary"] = True
            return {"intent": "recommend", "text": "\n".join(lines), "actions": actions,
                    "navigate": None, "vehicle_type": kind, "picks": picks}

    # 4. A named vehicle: answer normally and add a shortcut to its spec page
    if named:
        return {"intent": "spec", "ai": True, "vehicle_type": named[0]["type"],
                "actions": [{"label": f"Open {display_name(named[0])} specs", "url": spec_url(named[0]), "primary": True}],
                "navigate": spec_url(named[0]) if OPEN_RE.search(lowered) else None}
    return None
