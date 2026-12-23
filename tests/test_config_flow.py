"""The forms: a person, then their medicines."""

import pytest
from homeassistant.config_entries import SOURCE_RECONFIGURE, SOURCE_USER
from homeassistant.data_entry_flow import FlowResultType

from custom_components.medication.const import DAYS, DOMAIN

from .common import IRON, medicine, person, setup

PERSON = {"name": " Alex ", "kind": "person", "grace": 45}
MEDICINE = {
    "name": "Iron",
    "form": "capsule",
    "dose": "1 capsule ",
    "times": ["20:00", "8:00", "08:00"],
    "days": list(DAYS),
    "amount": 1,
    "low_days": 10,
    "stock": 30,
}


async def add_medicine(hass, entry):
    """Open the form of a new medicine."""
    return await hass.config_entries.subentries.async_init(
        (entry.entry_id, "medicine"), context={"source": SOURCE_USER}
    )


async def test_add_a_person(hass):
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    assert flow["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], PERSON)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Alex"
    assert result["data"] == {"kind": "person", "grace": 45}


@pytest.mark.parametrize(("name", "error"), [("  ", "no_name"), ("alex", "name_exists")])
async def test_a_person_needs_a_name_of_their_own(hass, name, error):
    await setup(hass, person())
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {**PERSON, "name": name})
    assert result["errors"] == {"name": error}


async def test_rename_a_person(hass):
    entry = person()
    await setup(hass, entry)
    flow = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_RECONFIGURE, "entry_id": entry.entry_id}
    )
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {**PERSON, "name": "Sam", "kind": "pet"})
    assert result["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    assert (entry.title, entry.data["kind"], entry.data["grace"]) == ("Sam", "pet", 45)
    assert entry.runtime_data.grace.total_seconds() == 45 * 60, "reloaded"


async def test_add_a_medicine(hass):
    entry = person()
    await setup(hass, entry)
    flow = await hass.config_entries.subentries.async_init(
        (entry.entry_id, "medicine"), context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.subentries.async_configure(flow["flow_id"], MEDICINE)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    (subentry,) = entry.subentries.values()
    assert subentry.title == "Iron"
    assert subentry.data["times"] == ["08:00", "20:00"], "sorted, once each"
    assert subentry.data["dose"] == "1 capsule"
    assert entry.runtime_data.stock(subentry.subentry_id) == 30, "reloaded with the medicine"


@pytest.mark.parametrize(
    ("changes", "errors"),
    [
        ({"times": ["8 o'clock"]}, {"times": "bad_time"}),
        ({"times": []}, {"times": "bad_time"}),
        ({"days": []}, {"days": "no_day"}),
        ({"name": "Zinc"}, {"name": "name_exists"}),
        ({"start": "2026-12-22", "end": "2026-12-20"}, {"end": "end_before_start"}),
    ],
)
async def test_a_medicine_is_checked(hass, changes, errors):
    entry = person(medicine("Zinc", "zinc-id"))
    await setup(hass, entry)
    flow = await hass.config_entries.subentries.async_init(
        (entry.entry_id, "medicine"), context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.subentries.async_configure(flow["flow_id"], {**MEDICINE, **changes})
    assert result["errors"] == errors
    result = await hass.config_entries.subentries.async_configure(flow["flow_id"], MEDICINE)
    assert result["type"] is FlowResultType.CREATE_ENTRY


async def test_change_a_medicine_keeps_its_stock(hass):
    entry = person(medicine("Iron", IRON, stock=12, note="with the meal"))
    await setup(hass, entry)
    flow = await hass.config_entries.subentries.async_init(
        (entry.entry_id, "medicine"), context={"source": SOURCE_RECONFIGURE, "subentry_id": IRON}
    )
    assert flow["type"] is FlowResultType.FORM
    values = {k: v for k, v in MEDICINE.items() if k != "stock"}
    result = await hass.config_entries.subentries.async_configure(
        flow["flow_id"], {**values, "name": "Iron forte", "paused": True}
    )
    assert result["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    subentry = entry.subentries[IRON]
    assert subentry.title == "Iron forte"
    assert "note" not in subentry.data, "a field emptied is gone"
    assert entry.runtime_data.stock(IRON) == 12
    assert entry.runtime_data.medicines[IRON].paused


async def test_the_users_a_person_is_kept_to(hass, hass_admin_user):
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {**PERSON, "users": [hass_admin_user.id]})
    assert result["data"]["users"] == [hass_admin_user.id]
    flow = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_RECONFIGURE, "entry_id": result["result"].entry_id}
    )
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {**PERSON, "users": []})
    assert result["reason"] == "reconfigure_successful"
    assert "users" not in hass.config_entries.async_entries(DOMAIN)[0].data, "open to everyone again"
