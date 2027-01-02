"""The doses followed over time: due, taken, skipped, missed, undone, the stock, and what survives a restart."""

from datetime import date, datetime, timedelta

import pytest
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_capture_events, async_fire_time_changed

from custom_components.medication.const import DOMAIN
from custom_components.medication.schedule import Medicine, due_at, parse_time, runs_out, slots

from .common import IRON, MAGNESIUM, medicine, person, setup


@pytest.fixture(autouse=True)
async def paris(hass, freezer):
    """Tuesday 22 December 2026, 07:00 in Paris."""
    await hass.config.async_set_time_zone("Europe/Paris")
    freezer.move_to("2026-12-22T06:00:00+00:00")


async def go(hass, freezer, when: str) -> None:
    """Move the clock to a local time, one minute tick on the way."""
    freezer.move_to(datetime.fromisoformat(when).replace(tzinfo=dt_util.get_default_time_zone()))
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()


def status(manager, key):
    return next(d["status"] for d in manager.snapshot()["doses"] if f"{d['medicine']}|{d['date']}|{d['time']}" == key)


def test_times_are_read_as_people_write_them():
    assert [parse_time(v).strftime("%H:%M") for v in ("8:00", "08:00:00", "8h30", "20h")] == [
        "08:00",
        "08:00",
        "08:30",
        "20:00",
    ]
    assert parse_time("25:00") is None
    assert parse_time("noon") is None


def test_days_and_dates_limit_the_doses():
    med = Medicine.from_data("m", "M", {"times": ["20:00", "08:00"], "days": ["mon", "wed"], "end": "2026-12-28"})
    found = [(s.day.isoformat(), s.at) for s in slots(med, date(2026, 12, 21), date(2027, 1, 3), dt_util.UTC)]
    assert found == [
        ("2026-12-21", "08:00"),
        ("2026-12-21", "20:00"),
        ("2026-12-23", "08:00"),
        ("2026-12-23", "20:00"),
        ("2026-12-28", "08:00"),
        ("2026-12-28", "20:00"),
    ]


def test_an_hour_skipped_in_spring_is_moved_past_the_gap():
    tz = dt_util.get_time_zone("Europe/Paris")
    assert due_at(date(2027, 3, 28), "02:30", tz).strftime("%H:%M") == "03:30"


def test_the_stock_covers_whole_days():
    med = Medicine.from_data("m", "M", {"times": ["08:00", "20:00"]})
    today = date(2026, 12, 22)
    assert runs_out(med, 18, today, 2) == date(2026, 12, 31)
    assert runs_out(med, 18, today, 1) == date(2026, 12, 31)
    assert runs_out(med, 0, today, 1) == today
    assert runs_out(med, 1000, today, 2) is None, "further than a year"
    ending = Medicine.from_data("m", "M", {"times": ["08:00"], "end": "2026-12-25"})
    assert runs_out(ending, 4, today, 1) is None, "enough until the last day"


async def test_a_dose_becomes_due_then_missed(hass, freezer):
    due, missed = (async_capture_events(hass, f"medication_{e}") for e in ("due", "missed"))
    manager = await setup(hass, person(medicine("Iron", IRON, dose="1 capsule", note="with the meal")))
    key = f"{IRON}|2026-12-22|08:00"
    assert status(manager, key) == "later"
    assert manager.day_state(dt_util.now()) == "upcoming"
    await go(hass, freezer, "2026-12-22T08:00:00")
    assert status(manager, key) == "due"
    assert [e.data["medicine"] for e in due] == ["Iron"]
    assert due[0].data["note"] == "with the meal"
    await go(hass, freezer, "2026-12-22T08:30:00")
    assert len(due) == 1, "reported once"
    await go(hass, freezer, "2026-12-22T09:00:00")
    assert status(manager, key) == "missed"
    assert manager.day_state(dt_util.now()) == "missed"
    assert [(e.data["person"], e.data["date"], e.data["time"]) for e in missed] == [("Alex", "2026-12-22", "08:00")]


async def test_taking_counts_the_stock_once_and_undo_gives_it_back(hass, freezer):
    manager = await setup(hass, person(medicine("Iron", IRON, stock=10, amount=2)))
    iron = manager.medicines[IRON]
    await go(hass, freezer, "2026-12-22T08:05:00")
    manager.async_take(iron)
    assert manager.stock(IRON) == 8
    assert manager.day_state(dt_util.now()) == "done"
    with pytest.raises(ServiceValidationError):
        manager.async_take(iron)
    with pytest.raises(ServiceValidationError):
        manager.async_take(iron, date(2026, 12, 22), "08:00")
    assert manager.stock(IRON) == 8, "never counted twice"
    # The time corrected: the stock does not move.
    manager.async_take(iron, date(2026, 12, 22), "08:00", dt_util.now() - timedelta(minutes=4))
    assert manager.stock(IRON) == 8
    assert manager.snapshot()["doses"][0]["at"].startswith("2026-12-22T08:01")
    manager.async_undo(iron)
    assert manager.stock(IRON) == 10
    assert status(manager, f"{IRON}|2026-12-22|08:00") == "due"


async def test_an_empty_stock_gives_back_only_what_it_gave(hass, freezer):
    manager = await setup(hass, person(medicine("Iron", IRON, stock=1, amount=2)))
    await go(hass, freezer, "2026-12-22T08:05:00")
    manager.async_take(manager.medicines[IRON])
    assert manager.stock(IRON) == 0
    manager.async_undo(manager.medicines[IRON])
    assert manager.stock(IRON) == 1


async def test_skipped_after_taken_gives_the_stock_back(hass, freezer):
    manager = await setup(hass, person(medicine("Iron", IRON, stock=5)))
    iron = manager.medicines[IRON]
    manager.async_take(iron)
    manager.async_skip(iron, date(2026, 12, 22), "08:00")
    assert manager.stock(IRON) == 5
    assert manager.adherence(dt_util.now()) == (0, 1)


async def test_a_missed_dose_can_be_taken_late_and_undone(hass, freezer):
    manager = await setup(hass, person(medicine("Iron", IRON, stock=5)))
    iron = manager.medicines[IRON]
    await go(hass, freezer, "2026-12-22T10:00:00")
    manager.async_take(iron)
    assert status(manager, f"{IRON}|2026-12-22|08:00") == "taken"
    missed = async_capture_events(hass, "medication_missed")
    manager.async_undo(iron)
    assert status(manager, f"{IRON}|2026-12-22|08:00") == "missed"
    await go(hass, freezer, "2026-12-22T10:01:00")
    assert not missed, "not reported a second time"


async def test_nothing_taken_in_the_future(hass):
    manager = await setup(hass, person(medicine("Iron", IRON)))
    with pytest.raises(ServiceValidationError):
        manager.async_take(manager.medicines[IRON], taken_at=dt_util.now() + timedelta(hours=1))


async def test_doses_before_the_medicine_was_added_are_not_expected(hass, freezer):
    freezer.move_to("2026-12-22T11:00:00+00:00")
    manager = await setup(hass, person(medicine("Iron", IRON, times=["08:00", "20:00"])))
    assert next((d["date"], d["time"]) for d in manager.snapshot()["doses"]) == ("2026-12-22", "20:00")
    assert manager.day_state(dt_util.now()) == "upcoming"


async def test_a_restart_keeps_the_doses_and_catches_up(hass, freezer):
    entry = person(medicine("Iron", IRON, stock=20, times=["08:00", "20:00"]))
    manager = await setup(hass, entry)
    await go(hass, freezer, "2026-12-22T08:05:00")
    manager.async_take(manager.medicines[IRON])
    missed = async_capture_events(hass, "medication_missed")
    assert await hass.config_entries.async_unload(entry.entry_id)
    freezer.move_to("2026-12-23T07:20:00+00:00")
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    manager = entry.runtime_data
    assert manager.stock(IRON) == 19, "the stock typed first is not read again"
    assert status(manager, f"{IRON}|2026-12-22|08:00") == "taken"
    assert status(manager, f"{IRON}|2026-12-22|20:00") == "missed"
    assert status(manager, f"{IRON}|2026-12-23|08:00") == "due"
    assert [(e.data["date"], e.data["time"]) for e in missed] == [("2026-12-22", "20:00")]


async def test_a_long_stop_does_not_report_a_pile_of_doses(hass, freezer):
    entry = person(medicine("Iron", IRON))
    await setup(hass, entry)
    missed = async_capture_events(hass, "medication_missed")
    assert await hass.config_entries.async_unload(entry.entry_id)
    freezer.move_to("2027-01-20T12:00:00+00:00")
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert not missed
    assert all(d["status"] != "missed" for d in entry.runtime_data.snapshot()["doses"])


async def test_low_stock_is_reported_once_until_refilled(hass, freezer):
    low = async_capture_events(hass, "medication_low_stock")
    manager = await setup(hass, person(medicine("Magnesium", MAGNESIUM, stock=11, box=30)))
    magnesium = manager.medicines[MAGNESIUM]
    assert not low
    manager.async_take(magnesium)
    assert not low, "eleven days left"
    await go(hass, freezer, "2026-12-23T08:01:00")
    manager.async_take(magnesium)
    assert [(e.data["days_left"], e.data["until"]) for e in low] == [(10, "2027-01-02")]
    manager.async_refill(magnesium)
    assert manager.stock(MAGNESIUM) == 39
    assert not manager.snapshot()["medicines"][0]["low"]
    manager.async_set_stock(magnesium, 2)
    assert len(low) == 2, "low again after a refill"


async def test_a_refill_needs_a_quantity(hass):
    manager = await setup(hass, person(medicine("Iron", IRON)))
    with pytest.raises(ServiceValidationError):
        manager.async_refill(manager.medicines[IRON])
    manager.async_refill(manager.medicines[IRON], 12)
    assert manager.stock(IRON) == 12


async def test_a_schedule_changed_keeps_the_recorded_doses(hass, freezer):
    entry = person(medicine("Iron", IRON))
    manager = await setup(hass, entry)
    await go(hass, freezer, "2026-12-22T08:05:00")
    manager.async_take(manager.medicines[IRON])
    subentry = entry.subentries[IRON]
    hass.config_entries.async_update_subentry(entry, subentry, data={**subentry.data, "times": ["12:00"]})
    await hass.async_block_till_done()
    manager = entry.runtime_data
    today = [(d["time"], d["status"]) for d in manager.snapshot()["doses"] if d["date"] == "2026-12-22"]
    assert today == [("08:00", "taken"), ("12:00", "later")]


async def test_old_doses_are_dropped(hass, freezer, hass_storage):
    hass_storage[f"{DOMAIN}.alex"] = {
        "version": 1,
        "key": f"{DOMAIN}.alex",
        "data": {
            "doses": {
                f"{IRON}|2026-08-01|08:00": {"status": "taken", "at": "2026-08-01T08:00:00+02:00"},
                f"{IRON}|2026-12-20|08:00": {"status": "taken", "at": "2026-12-20T08:00:00+01:00"},
            },
            "stock": {},
            "since": {IRON: "2026-07-01T00:00:00+02:00"},
            "low": [],
            "checked": "2026-12-22T06:59:00+01:00",
        },
    }
    manager = await setup(hass, person(medicine("Iron", IRON)))
    assert manager.adherence(dt_util.now()) == (1, 1)
    assert list(manager._doses) == [f"{IRON}|2026-12-20|08:00"]


async def test_a_paused_medicine_expects_nothing(hass):
    manager = await setup(hass, person(medicine("Iron", IRON, paused=True, stock=5)))
    assert manager.day_state(dt_util.now()) == "nothing"
    assert manager.next_slot(dt_util.now()) is None
    assert manager.snapshot()["medicines"][0]["days_left"] is None


async def test_a_second_tap_does_not_record_tonight_s_dose(hass, freezer):
    freezer.move_to("2026-12-22T06:00:00+00:00")
    manager = await setup(hass, person(medicine("Iron", IRON, times=["08:00", "20:00"], stock=10)))
    freezer.move_to("2026-12-22T07:05:00+00:00")
    manager.async_take(manager.medicines[IRON])
    with pytest.raises(ServiceValidationError):
        manager.async_take(manager.medicines[IRON])
    assert manager.stock(IRON) == 9


async def test_the_dose_due_now_comes_before_one_missed(hass, freezer):
    freezer.move_to("2026-12-22T06:00:00+00:00")
    manager = await setup(hass, person(medicine("Iron", IRON, times=["08:00", "20:00"])))
    freezer.move_to("2026-12-22T19:05:00+00:00")
    manager.async_take(manager.medicines[IRON])
    assert [d["status"] for d in manager.snapshot()["doses"] if d["date"] == "2026-12-22"] == ["missed", "taken"]


async def test_a_new_schedule_expects_nothing_from_before(hass, freezer):
    freezer.move_to("2026-12-22T06:00:00+00:00")
    entry = person(medicine("Iron", IRON, times=["08:00"]))
    manager = await setup(hass, entry)
    freezer.move_to("2026-12-22T07:05:00+00:00")
    manager.async_take(manager.medicines[IRON])
    freezer.move_to("2026-12-22T14:00:00+00:00")
    subentry = entry.subentries[IRON]
    hass.config_entries.async_update_subentry(
        entry, subentry, data={**subentry.data, "times": ["07:00", "08:00", "12:00", "20:00"]}
    )
    await hass.async_block_till_done()
    manager = entry.runtime_data
    today = [(s.at, status) for s, status in manager.today(dt_util.now())]
    assert today == [("08:00", "taken"), ("20:00", "later")]


async def test_a_pause_leaves_no_missed_dose_behind(hass, freezer):
    freezer.move_to("2026-12-20T06:00:00+00:00")
    entry = person(medicine("Iron", IRON, times=["08:00"], paused=True))
    await setup(hass, entry)
    freezer.move_to("2026-12-22T14:00:00+00:00")
    subentry = entry.subentries[IRON]
    hass.config_entries.async_update_subentry(entry, subentry, data={**subentry.data, "paused": False})
    await hass.async_block_till_done()
    assert [d["status"] for d in entry.runtime_data.snapshot()["doses"] if d["date"] <= "2026-12-22"] == []


@pytest.mark.parametrize(
    ("start", "at", "check"),
    [
        ("2027-03-28T00:45:00Z", "01:50", "2027-03-28T01:01:00Z"),
        ("2027-10-31T00:35:00Z", "02:40", "2027-10-31T01:10:00Z"),
    ],
)
async def test_grace_tracks_elapsed_minutes_across_clock_changes(hass, freezer, start, at, check):
    freezer.move_to(start)
    manager = await setup(hass, person(medicine("Iron", IRON, times=[at])))
    freezer.move_to(check)
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()
    assert status(manager, f"{IRON}|{start[:10]}|{at}") == "due"
