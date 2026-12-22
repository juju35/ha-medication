"""Diagnostics: how the doses are followed, without any name (they are health data)."""

from __future__ import annotations

from collections import Counter
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .const import VERSION
from .manager import MedicationConfigEntry


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: MedicationConfigEntry) -> dict[str, Any]:
    """The schedule and the counts; the person, the medicines and the notes are left out."""
    snapshot = entry.runtime_data.snapshot()
    ids = {medicine["id"]: f"medicine_{i + 1}" for i, medicine in enumerate(snapshot["medicines"])}
    return {
        "version": VERSION,
        "now": dt_util.now().isoformat(),
        "kind": snapshot["kind"],
        "adherence": snapshot["adherence"],
        "statuses": Counter(dose["status"] for dose in snapshot["doses"]),
        "medicines": [
            {
                "id": ids[medicine["id"]],
                **{k: medicine[k] for k in ("form", "paused", "per_day", "stock", "box", "days_left", "low")},
            }
            for medicine in snapshot["medicines"]
        ],
        "doses": [{**dose, "medicine": ids[dose["medicine"]]} for dose in snapshot["doses"]],
    }
