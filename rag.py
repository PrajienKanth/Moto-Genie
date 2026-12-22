"""Lightweight RAG retrieval for Moto Genie vehicle datasets.

The retriever converts each car/bike row into a searchable text document,
creates a TF-IDF vector index, and returns the most relevant rows for a
user query. Gemini is then given only the retrieved context to generate the
answer.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


class VehicleRAG:
    """A local TF-IDF retriever over the Moto Genie vehicle datasets."""

    def __init__(self, cars_df: pd.DataFrame, bikes_df: pd.DataFrame):
        self.documents: List[str] = []
        self.metadata: List[Dict[str, Any]] = []
        self.vectorizer = TfidfVectorizer(
            lowercase=True,
            ngram_range=(1, 2),
            sublinear_tf=True,
            dtype=np.float32,
        )
        self.matrix = None
        self._build_index(cars_df, bikes_df)

    @staticmethod
    def _clean_value(value: Any) -> str:
        if pd.isna(value):
            return "N/A"
        return str(value).strip()

    # Columns that identify a car; the TF-IDF index only needs these (the full
    # record is still what gets sent to the model as context).
    CAR_INDEX_COLUMNS = (
        "Company", "Model", "Serie", "Body style", "Segment", "Fuel",
        "Cylinders", "Displacement", "Drive Type", "Gearbox",
        "Specification summary",
    )

    @staticmethod
    def _clean_record(raw: Dict[str, Any]) -> Dict[str, Any]:
        """Drop empty/NaN fields from a raw row dict."""
        record: Dict[str, Any] = {}
        for key, value in raw.items():
            if value is None or (isinstance(value, float) and value != value):
                continue
            if isinstance(value, str):
                value = value.strip()
                if not value or value.lower() == "nan":
                    continue
            record[key] = value
        return record

    @staticmethod
    def _record_to_document(record: Dict[str, Any], vehicle_type: str, columns=None) -> str:
        keys = columns if columns else record.keys()
        parts = [f"Vehicle type: {vehicle_type}"]
        parts.extend(f"{key}: {record[key]}" for key in keys if key in record)
        return " | ".join(parts)

    def _add_rows(self, df: pd.DataFrame, vehicle_type: str, columns=None) -> None:
        if df.empty:
            return
        for raw in df.to_dict("records"):
            record = self._clean_record(raw)
            self.documents.append(self._record_to_document(record, vehicle_type, columns))
            self.metadata.append({"type": vehicle_type, "data": record})

    def _build_index(self, cars_df: pd.DataFrame, bikes_df: pd.DataFrame) -> None:
        self._add_rows(cars_df, "car", self.CAR_INDEX_COLUMNS)
        self._add_rows(bikes_df, "bike")

        if self.documents:
            self.matrix = self.vectorizer.fit_transform(self.documents)

    def retrieve(
        self,
        query: str,
        top_k: int = 6,
        vehicle_type: Optional[str] = None,
        min_score: float = 0.03,
    ) -> List[Dict[str, Any]]:
        """Return relevant records with optional type filtering and a relevance floor."""
        if not query or self.matrix is None:
            return []

        query_vector = self.vectorizer.transform([query])
        scores = cosine_similarity(query_vector, self.matrix).ravel()

        candidate_indices = range(len(self.metadata))
        if vehicle_type:
            normalized_type = vehicle_type.strip().lower()
            candidate_indices = [
                index for index, item in enumerate(self.metadata)
                if str(item.get("type", "")).strip().lower() == normalized_type
            ]

        ranked = sorted(
            candidate_indices,
            key=lambda index: float(scores[index]),
            reverse=True,
        )

        results: List[Dict[str, Any]] = []
        for index in ranked:
            score = float(scores[index])
            if score < max(0.0, min_score):
                break
            item = dict(self.metadata[index])
            item["score"] = round(score, 4)
            results.append(item)
            if len(results) >= max(1, top_k):
                break

        return results

    # Fields that are always sent, so the model knows which vehicle each record is.
    ALWAYS_FIELDS = (
        "Model", "Serie", "Company", "Production years", "Specification summary",
        "company_name", "model", "price", "status",
    )

    # Question words -> the dataset fields that can answer them (car and bike columns).
    FIELD_GROUPS = (
        (r"fuel|petrol|diesel|electric|hybrid|\bev\b|battery",
         ("Fuel", "Fuel Type", "Fuel System", "Power pack", "Nominal Capacity", "Maximum Capacity")),
        (r"mileage|mpg|kmpl|economy|efficien|consum|range|emission|co2|run cost|running cost",
         ("Combined mpg", "City mpg", "Highway mpg", "High mpg", "Extra high mpg", "Medium mpg", "Low mpg",
          "CO2 Emissions", "CO2 Emissions (Combined)", "EV Range", "Fuel capacity", "Fuel Tank Capacity")),
        (r"tank|capacity",
         ("Fuel capacity", "Fuel Tank Capacity", "Cargo Volume", "Nominal Capacity", "Maximum Capacity")),
        (r"power|\bhp\b|bhp|torque|speed|fast|quick|accelerat|performance|engine|\bcc\b|displacement|cylinder|0-100|0-62|pickup",
         ("Cylinders", "Displacement", "Power(HP)", "Power(BHP)", "Power(KW)", "Torque(lb-ft)", "Torque(Nm)",
          "Top Speed", "Acceleration 0-62 Mph (0-100 kph)", "Electrical motor power", "Electrical motor torque",
          "Total maximum power", "Total maximum torque", "Top speed (electrical)",
          "Engine Description", "Maximum Power", "Maximum Torque", "Number of Cylinders", "Bore", "Stroke",
          "Cooling", "0-100 kmph")),
        (r"size|length|width|height|dimension|boot|cargo|space|weight|heavy|light|clearance|wheelbase|seat|turning|compact|family|luggage",
         ("Length", "Width", "Height", "Wheelbase", "Ground Clearance", "Turning circle",
          "Turning circle (curb to curb)", "Cargo Volume", "Unladen Weight", "Gross Weight Limit",
          "Front/rear Track", "Overall Length", "Overall Width", "Overall Height", "Seat Height",
          "Kerb/Wet Weight")),
        (r"brake|tire|tyre|wheel|suspension|safety|abs|stopping|comfort|ride|aerodynamic",
         ("Front brake", "Rear brake", "Tire Size", "Front Brake", "Rear Brake", "Front Suspension",
          "Rear Suspension", "Aerodynamics (Cd)", "Aerodynamics (frontal area)")),
        (r"gear|transmission|manual|automatic|\bdrive|awd|fwd|rwd|4x4|clutch",
         ("Drive Type", "Gearbox", "Number of Gears", "Clutch", "Gearbox Type")),
        (r"body|segment|suv|sedan|hatch|category|class|type of",
         ("Body style", "Segment", "Body Type")),
        (r"adventure|off.?road|mountain|hill|terrain|trail|rough|touring|tour|highway|long|city|commut|daily|beginner|learner|tall|short|rider|passenger|pillion|suitable|good for|best for",
         ("Ground Clearance", "Front Suspension", "Rear Suspension", "Kerb/Wet Weight", "Fuel Tank Capacity",
          "Seat Height", "Maximum Power", "Maximum Torque", "Displacement", "Body Type", "Wheelbase",
          "Number of Gears", "Front Brake", "Rear Brake",
          "Body style", "Segment", "Drive Type", "Unladen Weight", "Fuel capacity", "Cargo Volume",
          "Power(HP)", "Torque(Nm)", "Tire Size", "Combined mpg")),
        (r"feature|speedometer|tachometer|meter|clock|start|self",
         ("Speedometer", "Tachometer", "Trip Meter", "Clock", "Electric Start")),
    )

    # Used when the question matches none of the groups above (for example "tell me about it").
    KEY_FIELDS = (
        "Body style", "Segment", "Cylinders", "Displacement", "Power(HP)", "Torque(Nm)", "Fuel", "Top Speed",
        "Drive Type", "Gearbox", "Combined mpg",
        "Body Type", "Fuel Type", "Maximum Power", "Maximum Torque", "Number of Gears", "Kerb/Wet Weight",
        "Fuel Tank Capacity", "Ground Clearance", "Seat Height",
    )

    @classmethod
    def select_fields(cls, query: str = "") -> tuple:
        """Return (field names worth sending for this question, whether the question matched a topic)."""
        import re

        text = (query or "").lower()
        wanted: set = set()
        for pattern, fields in cls.FIELD_GROUPS:
            if re.search(r"\b(?:" + pattern + ")", text):
                wanted.update(fields)
        matched = bool(wanted)
        if not matched:
            wanted.update(cls.KEY_FIELDS)
        return wanted, matched

    @classmethod
    def format_context(cls, results: List[Dict[str, Any]], query: Optional[str] = None,
                       general_records: Optional[int] = None) -> str:
        """Compact context for the model.

        With a query, only the fields that can answer it are sent. When the question matches no topic
        (for example "tell me about it") and general_records is set, only that many records are sent.
        """
        if not results:
            return "No dataset record found for this vehicle."

        wanted, matched = (None, True) if query is None else cls.select_fields(query)
        if query is not None and not matched and general_records:
            results = results[:general_records]

        title_keys = set(cls.ALWAYS_FIELDS)
        blocks = []
        seen = set()
        for result in results:
            data = result["data"]
            name = " ".join(str(data[k]) for k in ("Model", "model") if k in data)
            company = str(data.get("Company") or data.get("company_name") or "")
            if company and company.lower() not in name.lower():
                name = f"{company} {name}"
            extra = [str(data[k]) for k in ("Specification summary", "Production years", "price", "status") if k in data]
            title = " | ".join([name] + extra)
            body = "; ".join(
                f"{key}: {value}" for key, value in data.items()
                if key not in title_keys and (wanted is None or key in wanted)
            )
            if (title.split(" | ")[0], body) in seen and not extra:
                continue
            blocks.append(f"- {title}\n  {body}" if body else f"- {title}")
        return "\n".join(blocks)
