"""Match the disease name the LLM wrote to a canonical name in the disease keyword list.

Keeping events on canonical names keeps the filters, the epi curve and duplicate
detection reliable: "bird flu" and "avian influenza" count as one disease.
"""
from __future__ import annotations

import re

from disease_keywords.models import DiseaseKeyword


def disease_names() -> list[str]:
    """The canonical names of the active disease list, for the moderator's picker."""
    return sorted(set(
        DiseaseKeyword.objects.filter(is_active=True).values_list("disease_name", flat=True)
    ))


def _vocabulary() -> list[tuple[str, str]]:
    """(lowercase term, canonical name) pairs, longest term first."""
    pairs: dict[str, str] = {}
    for name, keyword in DiseaseKeyword.objects.filter(is_active=True).values_list(
        "disease_name", "keyword",
    ):
        pairs.setdefault(name.strip().lower(), name)
        pairs.setdefault(keyword.strip().lower(), name)
    return sorted(pairs.items(), key=lambda pair: -len(pair[0]))


def canonical_disease(text: str, vocabulary: list[tuple[str, str]] | None = None) -> str:
    """The canonical disease name for this text, or "" when nothing in the list matches.

    An exact match (case-insensitive) on a disease name or keyword wins; otherwise the
    longest keyword found as a whole word inside the text ("highly pathogenic avian
    influenza H5N1" contains "avian influenza").
    """
    text = (text or "").strip().lower()
    if not text:
        return ""
    vocabulary = _vocabulary() if vocabulary is None else vocabulary
    for term, name in vocabulary:
        if term == text:
            return name
    for term, name in vocabulary:
        if len(term) >= 3 and re.search(rf"(?<!\w){re.escape(term)}(?!\w)", text):
            return name
    return ""
