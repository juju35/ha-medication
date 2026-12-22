"""A person and their medicines, shared by the tests."""

from __future__ import annotations

from types import MappingProxyType
from typing import Any

from homeassistant.config_entries import ConfigSubentry
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.medication.const import DAYS, DOMAIN

# Ids are fixed, so that the stored doses of a test can name them.
IRON = "iron-id"
MAGNESIUM = "magnesium-id"


def medicine(name: str, subentry_id: str, **data: Any) -> ConfigSubentry:
    """A medicine as the flow stores it."""
    values = {"form": "tablet", "times": ["08:00"], "days": list(DAYS), "amount": 1, "low_days": 10, **data}
    return ConfigSubentry(
        data=MappingProxyType(values), subentry_id=subentry_id, subentry_type="medicine", title=name, unique_id=None
    )


def person(*medicines: ConfigSubentry, name: str = "Alex", entry_id: str = "alex", grace: int = 60) -> MockConfigEntry:
    """A person's entry, with its medicines."""
    return MockConfigEntry(
        domain=DOMAIN,
        title=name,
        entry_id=entry_id,
        data={"kind": "person", "grace": grace},
        subentries_data=[
            {
                "data": dict(m.data),
                "subentry_id": m.subentry_id,
                "subentry_type": m.subentry_type,
                "title": m.title,
                "unique_id": None,
            }
            for m in medicines
        ],
    )


async def setup(hass: HomeAssistant, entry: MockConfigEntry) -> Any:
    """Add the entry and load it; returns its manager."""
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data
