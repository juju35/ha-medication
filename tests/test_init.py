"""Set up and removed, the entities, the actions, the card's command and the diagnostics."""

import json
from datetime import timedelta

import pytest
from homeassistant.core import Context
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockUser, async_fire_time_changed

from custom_components.medication.const import DOMAIN
from custom_components.medication.diagnostics import async_get_config_entry_diagnostics

from .common import IRON, MAGNESIUM, medicine, person, setup


@pytest.fixture(autouse=True)
async def paris(hass, freezer):
    """Tuesday 22 December 2026, 07:00 in Paris."""
    await hass.config.async_set_time_zone("Europe/Paris")
    freezer.move_to("2026-12-22T06:00:00+00:00")


async def test_entities_follow_the_doses(hass, freezer):
    await setup(hass, person(medicine("Iron", IRON, dose="1 capsule", times=["08:00", "20:00"], stock=20)))
    assert hass.states.get("sensor.alex_status").state == "upcoming"
    assert hass.states.get("sensor.alex_next_dose").state == "2026-12-22T07:00:00+00:00"
    assert hass.states.get("sensor.alex_next_dose").attributes["medicine"] == "Iron"
    assert hass.states.get("sensor.alex_taken_over_30_days").state == "unknown"
    freezer.tick(timedelta(hours=1, minutes=5))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()
    assert hass.states.get("sensor.alex_status").state == "due"
    await hass.services.async_call("button", "press", {"entity_id": "button.alex_iron_taken"}, blocking=True)
    assert hass.states.get("sensor.alex_status").state == "upcoming"
    assert hass.states.get("sensor.alex_taken_today").state == "1"
    assert hass.states.get("sensor.alex_taken_today").attributes["total"] == 2
    assert hass.states.get("number.alex_iron_stock").state == "19.0"
    assert hass.states.get("sensor.alex_iron_days_left").state == "10"
    await hass.services.async_call(
        "number", "set_value", {"entity_id": "number.alex_iron_stock", "value": 4}, blocking=True
    )
    assert hass.states.get("sensor.alex_iron_days_left").state == "2"


async def test_the_actions(hass):
    manager = await setup(hass, person(medicine("Iron", IRON, stock=10, box=30)))

    async def call(name, **data):
        await hass.services.async_call(DOMAIN, name, {"medicine": "iron", **data}, blocking=True)

    await call("take")
    assert manager.stock(IRON) == 9
    await call("take", date="2026-12-22", time="08:00:00", taken_at="2026-12-22 06:50:00")
    assert manager.snapshot()["doses"][0]["at"].startswith("2026-12-22T06:50")
    await call("undo")
    await call("skip", person="ALEX")
    assert manager.adherence(dt_util.now()) == (0, 1)
    await call("refill")
    await call("refill", quantity=5)
    assert manager.stock(IRON) == 45
    with pytest.raises(ServiceValidationError):
        await call("take", date="2026-12-22", time="09:00:00")
    with pytest.raises(ServiceValidationError):
        await call("take", person="Nobody")
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "take", {"medicine": "Zinc"}, blocking=True)


async def test_two_people_with_the_same_medicine(hass):
    alex = await setup(hass, person(medicine("Iron", IRON, stock=10)))
    sam = await setup(hass, person(medicine("Iron", "sam-iron", stock=10), name="Sam", entry_id="sam"))
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "take", {"medicine": "Iron"}, blocking=True)
    await hass.services.async_call(DOMAIN, "take", {"medicine": "Iron", "person": "Sam"}, blocking=True)
    assert (alex.stock(IRON), sam.stock("sam-iron")) == (10, 9)


async def test_the_card_gets_every_change(hass, hass_ws_client):
    manager = await setup(hass, person(medicine("Iron", IRON, stock=10)))
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "medication/subscribe"})
    assert (await client.receive_json())["success"]
    first = (await client.receive_json())["event"]["people"]
    assert [(p["name"], p["medicines"][0]["name"], p["doses"][0]["status"]) for p in first] == [
        ("Alex", "Iron", "later")
    ]
    manager.async_take(manager.medicines[IRON])
    people = (await client.receive_json())["event"]["people"]
    assert people[0]["doses"][0]["status"] == "taken"
    # Someone added afterwards shows up too.
    await setup(hass, person(name="Sam", entry_id="sam"))
    people = (await client.receive_json())["event"]["people"]
    assert [p["name"] for p in people] == ["Alex", "Sam"]


async def test_a_minute_without_a_change_sends_nothing(hass, freezer, hass_ws_client):
    await setup(hass, person(medicine("Iron", IRON)))
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "medication/subscribe"})
    await client.receive_json()
    await client.receive_json()
    freezer.tick(timedelta(minutes=1))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()
    await client.send_json_auto_id({"type": "ping"})
    assert (await client.receive_json())["type"] == "pong"


async def test_a_medicine_removed_takes_its_entities_along(hass):
    entry = person(medicine("Iron", IRON), medicine("Magnesium", MAGNESIUM))
    await setup(hass, entry)
    registry = er.async_get(hass)
    assert registry.async_get("button.alex_magnesium_taken")
    hass.config_entries.async_remove_subentry(entry, MAGNESIUM)
    await hass.async_block_till_done()
    assert not registry.async_get("button.alex_magnesium_taken")
    assert registry.async_get("button.alex_iron_taken")
    assert registry.async_get("sensor.alex_status")


async def test_removing_a_person_deletes_their_doses(hass, hass_storage):
    entry = person(medicine("Iron", IRON))
    await setup(hass, entry)
    await hass.config_entries.async_unload(entry.entry_id)
    assert f"{DOMAIN}.alex" in hass_storage
    await hass.config_entries.async_remove(entry.entry_id)
    assert f"{DOMAIN}.alex" not in hass_storage


async def test_diagnostics_name_nobody(hass):
    entry = person(medicine("Iron", IRON, note="with the meal", dose="1 capsule"))
    await setup(hass, entry)
    text = json.dumps(await async_get_config_entry_diagnostics(hass, entry))
    for private in ("Alex", "Iron", "with the meal", "1 capsule", IRON):
        assert private not in text
    assert "medicine_1" in text


async def test_a_person_kept_to_some_users(hass, hass_ws_client, hass_admin_user, hass_read_only_user):
    alex, sam = person(medicine("Iron", IRON)), person(medicine("Magnesium", MAGNESIUM), name="Sam", entry_id="sam")
    await setup(hass, alex)
    await setup(hass, sam)
    hass.config_entries.async_update_entry(alex, data={**alex.data, "users": [hass_admin_user.id]})
    await hass.async_block_till_done()

    async def take(user, name="Iron"):
        context = Context(user_id=user and user.id)
        await hass.services.async_call(DOMAIN, "take", {"medicine": name}, blocking=True, context=context)

    with pytest.raises(ServiceValidationError):
        await take(hass_read_only_user)
    await take(hass_read_only_user, "Magnesium")
    button = er.async_get(hass).async_get_entity_id("button", DOMAIN, f"{IRON}_take")
    user = MockUser(name="Other", groups=hass_admin_user.groups[:0]).add_to_hass(hass)
    user.mock_policy({"entities": True})
    with pytest.raises(Unauthorized):
        await hass.services.async_call(
            "button", "press", {"entity_id": button}, blocking=True, context=Context(user_id=user.id)
        )
    await take(None)

    client = await hass_ws_client(hass)

    async def seen():
        await client.send_json_auto_id({"type": "medication/subscribe"})
        assert (await client.receive_json())["success"]
        return [shown["name"] for shown in (await client.receive_json())["event"]["people"]]

    hass_admin_user.groups = []
    assert await seen() == ["Alex", "Sam"], "named in the setting"
    hass.config_entries.async_update_entry(alex, data={**alex.data, "users": [hass_read_only_user.id]})
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    assert await seen() == ["Sam"]
