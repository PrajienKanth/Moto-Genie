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

    @staticmethod
    def format_context(results: List[Dict[str, Any]]) -> str:
        if not results:
            return "No relevant vehicle records were retrieved from the Moto Genie datasets."

        blocks = []
        for number, result in enumerate(results, start=1):
            vehicle_type = result["type"].upper()
            score = result.get("score", 0)
            fields = "\n".join(
                f"  {key}: {value}" for key, value in result["data"].items()
            )
            blocks.append(
                f"RETRIEVED RECORD {number} ({vehicle_type}, relevance={score}):\n"
                f"{fields}"
            )
        return "\n\n".join(blocks)
