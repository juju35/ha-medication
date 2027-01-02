"""The doses of one person: what is due, taken, skipped or missed, and the stock, kept across restarts."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, TypedDict

from homeassistant.auth.models import User
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    ADHERENCE_DAYS,
    CONF_GRACE,
    CONF_KIND,
    CONF_STOCK,
    CONF_USERS,
    DAY_DONE,
    DAY_DUE,
    DAY_MISSED,
    DAY_NOTHING,
    DAY_UPCOMING,
    DEFAULT_GRACE,
    DOMAIN,
    EVENT_DUE,
    EVENT_LOW_STOCK,
    EVENT_MISSED,
    KEEP_DAYS,
    KIND_PERSON,
    MAX_GAP,
    STATUS_DUE,
    STATUS_LATER,
    STATUS_MISSED,
    STATUS_SKIPPED,
    STATUS_TAKEN,
    SUBENTRY_MEDICINE,
)
from .schedule import Medicine, Slot, due_at, runs_out, slot_key, slots

STORAGE_VERSION = 1
SAVE_DELAY = 1
# How long before its time a dose can be recorded without naming it.
EARLY = timedelta(hours=1)
# Which dose is recorded when none is named: the one due now, else one missed, else the next.
TO_RECORD = (STATUS_DUE, STATUS_MISSED, STATUS_LATER)

type MedicationConfigEntry = ConfigEntry[MedicationManager]


class Dose(TypedDict, total=False):
    """A recorded dose: its status, when it was recorded and what it took from the stock."""

    status: str
    at: str
    used: float


def store_for(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
    """The file of one person."""
    return Store(hass, STORAGE_VERSION, f"{DOMAIN}.{entry_id}", private=True)


class MedicationManager:
    """Follows the doses of a person, minute by minute."""

    def __init__(self, hass: HomeAssistant, entry: MedicationConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.grace = timedelta(minutes=int(entry.data.get(CONF_GRACE, DEFAULT_GRACE)))
        self.medicines: dict[str, Medicine] = {
            sub.subentry_id: Medicine.from_data(sub.subentry_id, sub.title, dict(sub.data))
            for sub in entry.subentries.values()
            if sub.subentry_type == SUBENTRY_MEDICINE
        }
        self._store = store_for(hass, entry.entry_id)
        self._doses: dict[str, Dose] = {}
        self._stock: dict[str, float] = {}
        # Since when each medicine is followed: its earlier doses were never expected.
        self._since: dict[str, datetime] = {}
        # The schedule each medicine was followed with.
        self._plans: dict[str, str] = {}
        # Medicines whose low stock was already reported.
        self._low: set[str] = set()
        self._checked: datetime | None = None
        self._listeners: list[CALLBACK_TYPE] = []

    # ── Life cycle ──────────────────────────────────────────────────────────

    async def async_load(self) -> None:
        """Read the stored doses and stock back, then catch up with the time Home Assistant was stopped."""
        data = await self._store.async_load() or {}
        self._doses = data.get("doses", {})
        self._stock = {k: float(v) for k, v in data.get("stock", {}).items() if k in self.medicines}
        self._since = {
            k: parsed
            for k, v in data.get("since", {}).items()
            if k in self.medicines and (parsed := dt_util.parse_datetime(v))
        }
        self._low = set(data.get("low", [])) & set(self.medicines)
        self._checked = dt_util.parse_datetime(data.get("checked") or "")
        now = dt_util.now()
        plans = data.get("plans", {})
        self._plans = {medicine.id: medicine.plan for medicine in self.medicines.values()}
        for sub in self.entry.subentries.values():
            if sub.subentry_id not in self.medicines:
                continue
            if sub.subentry_id in self._since:
                # Another schedule (times, days, a pause): what it would have asked for earlier was never expected.
                if plans.get(sub.subentry_id) != self._plans[sub.subentry_id]:
                    self._since[sub.subentry_id] = now
                continue
            self._since[sub.subentry_id] = now
            # The stock typed with the medicine is its first one only: from then on it is counted here.
            if sub.data.get(CONF_STOCK) is not None:
                self._stock[sub.subentry_id] = float(sub.data[CONF_STOCK])
        self._check(now)
        self._save()

    @callback
    def open_to(self, user: User | None) -> bool:
        """Whether a user may see and record this person's doses."""
        users = self.entry.data.get(CONF_USERS)
        return not users or (user is not None and (user.is_admin or user.id in users))

    @callback
    def async_start(self) -> CALLBACK_TYPE:
        """Look at the clock every minute; returns what stops it."""
        return async_track_time_change(self.hass, self._tick, second=0)

    async def async_flush(self) -> None:
        """Write what is pending now (the entry is unloaded)."""
        await self._store.async_save(self._data())

    @callback
    def async_listen(self, listener: CALLBACK_TYPE) -> CALLBACK_TYPE:
        """Call `listener` after each change; returns what removes it."""
        self._listeners.append(listener)

        @callback
        def remove() -> None:
            self._listeners.remove(listener)

        return remove

    @callback
    def _tick(self, now: datetime) -> None:
        if self._check(dt_util.as_local(now)):
            self._save()
        # Every minute: a dose becomes due and a day turns without anything recorded.
        self._notify()

    @callback
    def _notify(self) -> None:
        for listener in list(self._listeners):
            listener()

    @callback
    def _changed(self) -> None:
        self._save()
        self._notify()

    @callback
    def _save(self) -> None:
        self._store.async_delay_save(self._data, SAVE_DELAY)

    def _data(self) -> dict[str, Any]:
        return {
            "doses": self._doses,
            "stock": self._stock,
            "since": {k: v.isoformat() for k, v in self._since.items()},
            "plans": self._plans,
            "low": sorted(self._low),
            "checked": self._checked.isoformat() if self._checked else None,
        }

    # ── The clock ───────────────────────────────────────────────────────────

    def _slots(self, first: date, last: date) -> list[Slot]:
        """The doses expected from `first` to `last`; before a medicine was followed, only the recorded ones."""
        tz = dt_util.get_default_time_zone()
        found = [
            slot
            for medicine in self.medicines.values()
            for slot in slots(medicine, first, last, tz)
            if slot.due.timestamp() >= self._since[medicine.id].timestamp() or slot.key in self._doses
        ]
        return sorted(found, key=lambda s: (s.due.timestamp(), self.medicines[s.medicine].name))

    @callback
    def _check(self, now: datetime) -> bool:
        """Report the doses that became due or missed since the last look; True when something was recorded."""
        last = dt_util.as_utc(self._checked or now)
        current = dt_util.as_utc(now)
        if current - last > MAX_GAP:
            # A long stop: the doses in between are not expected, rather than all reported missed.
            self._since = dict.fromkeys(self._since, now)
        # A clock set back starts again from now.
        last = min(last, current)
        self._checked = now
        changed = False
        for slot in self._slots(dt_util.as_local(last - self.grace).date(), now.date()):
            if slot.key in self._doses:
                continue
            due = dt_util.as_utc(slot.due)
            if last - self.grace < due <= current - self.grace:
                self._doses[slot.key] = {"status": STATUS_MISSED, "at": now.isoformat()}
                self._fire(EVENT_MISSED, slot)
                changed = True
            elif last < due <= current:
                self._fire(EVENT_DUE, slot)
        if self._prune(now):
            changed = True
        if self._check_stock(now):
            changed = True
        return changed

    def _prune(self, now: datetime) -> bool:
        oldest = (now.date() - timedelta(days=KEEP_DAYS)).isoformat()
        old = [key for key in self._doses if key.split("|")[1] < oldest]
        for key in old:
            del self._doses[key]
        return bool(old)

    def _check_stock(self, now: datetime) -> bool:
        """Report each stock once when it runs low, and again only after it was filled up."""
        before = set(self._low)
        for medicine in self.medicines.values():
            days = self.days_left(medicine, now)
            low = days is not None and days[0] <= medicine.low_days
            if low and medicine.id not in self._low:
                self._low.add(medicine.id)
                self.hass.bus.async_fire(
                    EVENT_LOW_STOCK,
                    {
                        **self._about(medicine),
                        "stock": self._stock[medicine.id],
                        "days_left": days[0],
                        "until": days[1].isoformat(),
                    },
                )
            elif not low:
                self._low.discard(medicine.id)
        return before != self._low

    def _about(self, medicine: Medicine) -> dict[str, Any]:
        return {
            "config_entry_id": self.entry.entry_id,
            "person": self.entry.title,
            "medicine_id": medicine.id,
            "medicine": medicine.name,
        }

    @callback
    def _fire(self, event: str, slot: Slot) -> None:
        medicine = self.medicines[slot.medicine]
        self.hass.bus.async_fire(
            event,
            {
                **self._about(medicine),
                "dose": medicine.dose,
                "note": medicine.note,
                "date": slot.day.isoformat(),
                "time": slot.at,
            },
        )

    # ── Reading ─────────────────────────────────────────────────────────────

    def status(self, slot: Slot, now: datetime) -> str:
        """The status of an expected dose."""
        if dose := self._doses.get(slot.key):
            return dose["status"]
        elapsed = dt_util.as_utc(now) - dt_util.as_utc(slot.due)
        if elapsed < timedelta(0):
            return STATUS_LATER
        return STATUS_DUE if elapsed < self.grace else STATUS_MISSED

    def today(self, now: datetime) -> list[tuple[Slot, str]]:
        """Today's doses and their status."""
        return [(slot, self.status(slot, now)) for slot in self._slots(now.date(), now.date())]

    def day_state(self, now: datetime) -> str:
        """The person's day in one word."""
        found = {status for _, status in self.today(now)}
        if STATUS_MISSED in found:
            return DAY_MISSED
        if STATUS_DUE in found:
            return DAY_DUE
        if STATUS_LATER in found:
            return DAY_UPCOMING
        return DAY_DONE if found else DAY_NOTHING

    def next_slot(self, now: datetime) -> Slot | None:
        """The dose to take now, else the next one within a week."""
        for slot in self._slots(now.date(), now.date() + timedelta(days=7)):
            if self.status(slot, now) in (STATUS_DUE, STATUS_LATER):
                return slot
        return None

    def adherence(self, now: datetime) -> tuple[int, int]:
        """The doses taken and recorded over the last 30 days."""
        first = (now.date() - timedelta(days=ADHERENCE_DAYS - 1)).isoformat()
        found = [dose["status"] for key, dose in self._doses.items() if key.split("|")[1] >= first]
        return found.count(STATUS_TAKEN), len(found)

    def stock(self, medicine_id: str) -> float | None:
        """What is left of a medicine, None when its stock is not followed."""
        return self._stock.get(medicine_id)

    def days_left(self, medicine: Medicine, now: datetime) -> tuple[int, date] | None:
        """How many days the stock covers and the first day it does not; None when unknown or not running out."""
        stock = self._stock.get(medicine.id)
        if stock is None:
            return None
        waiting = sum(
            1
            for slot, status in self.today(now)
            if slot.medicine == medicine.id and status in (STATUS_DUE, STATUS_LATER)
        )
        day = runs_out(medicine, stock, now.date(), waiting)
        return None if day is None else ((day - now.date()).days, day)

    def snapshot(self) -> dict[str, Any]:
        """Everything the card shows of the person: this week's doses, the medicines and their stock."""
        now = dt_util.now()
        today = now.date()
        monday = today - timedelta(days=today.weekday())
        first = min(monday, today - timedelta(days=6))
        last = monday + timedelta(days=6)
        doses: dict[str, dict[str, Any]] = {}
        for slot in self._slots(first, last):
            doses[slot.key] = {
                "medicine": slot.medicine,
                "date": slot.day.isoformat(),
                "time": slot.at,
                "due": slot.due.isoformat(),
                "status": self.status(slot, now),
            }
        tz = dt_util.get_default_time_zone()
        for key, dose in self._doses.items():
            medicine, day, at = key.split("|")
            if medicine not in self.medicines or not first.isoformat() <= day <= last.isoformat():
                continue
            # Recorded, even when the schedule has changed since.
            doses[key] = {
                "medicine": medicine,
                "date": day,
                "time": at,
                "due": due_at(date.fromisoformat(day), at, tz).isoformat(),
                "status": dose["status"],
                "at": dose["at"],
            }
        taken, total = self.adherence(now)
        return {
            "id": self.entry.entry_id,
            "name": self.entry.title,
            "kind": self.entry.data.get(CONF_KIND, KIND_PERSON),
            "today": today.isoformat(),
            "week": monday.isoformat(),
            "adherence": {"taken": taken, "total": total},
            "medicines": [self._medicine(m, now) for m in self.medicines.values()],
            "doses": sorted(doses.values(), key=lambda d: (d["due"], d["medicine"])),
        }

    def _medicine(self, medicine: Medicine, now: datetime) -> dict[str, Any]:
        days = self.days_left(medicine, now)
        return {
            "id": medicine.id,
            "name": medicine.name,
            "form": medicine.form,
            "dose": medicine.dose,
            "note": medicine.note,
            "paused": medicine.paused,
            "per_day": len(medicine.times) * medicine.amount,
            "stock": self._stock.get(medicine.id),
            "box": medicine.box,
            "days_left": days[0] if days else None,
            "until": days[1].isoformat() if days else None,
            "low": medicine.id in self._low,
        }

    # ── Recording ───────────────────────────────────────────────────────────

    def find(self, wanted: str) -> Medicine | None:
        """A medicine by its id or its name."""
        if found := self.medicines.get(wanted):
            return found
        name = wanted.strip().casefold()
        return next((m for m in self.medicines.values() if m.name.casefold() == name), None)

    def _pick(self, medicine: Medicine, day: date | None, at: str | None, order: tuple[str, ...]) -> str:
        """The dose an action is about: the one named, else the day's first one by status, in the `order` given."""
        now = dt_util.now()
        found = [slot for slot in self._slots(day or now.date(), day or now.date()) if slot.medicine == medicine.id]
        if at is not None:
            key = slot_key(medicine.id, day or now.date(), at)
            # A dose recorded under a schedule changed since is found too.
            if key in self._doses or any(slot.key == key for slot in found):
                return key
            raise _error("no_dose", medicine)
        for wanted in order:
            for slot in found:
                # A second tap must not record tonight's dose: only one about to be due is taken ahead.
                early = dt_util.as_utc(slot.due) - dt_util.as_utc(now)
                if self.status(slot, now) == wanted and (wanted != STATUS_LATER or early <= EARLY):
                    return slot.key
        raise _error("no_dose", medicine)

    @callback
    def async_take(
        self, medicine: Medicine, day: date | None = None, at: str | None = None, taken_at: datetime | None = None
    ) -> None:
        """Record a dose as taken; on a dose already taken, only change its time."""
        key = self._pick(medicine, day, at, TO_RECORD)
        now = dt_util.now()
        moment = dt_util.as_local(taken_at) if taken_at else now
        if moment > now + timedelta(minutes=1):
            raise _error("in_future", medicine)
        old = self._doses.get(key)
        if old and old["status"] == STATUS_TAKEN:
            # A second tap, or two people at once: never counted twice.
            if taken_at is None:
                raise _error("already_taken", medicine)
            old["at"] = moment.isoformat()
            self._changed()
            return
        dose: Dose = {"status": STATUS_TAKEN, "at": moment.isoformat()}
        if medicine.id in self._stock:
            used = min(medicine.amount, self._stock[medicine.id])
            dose["used"] = used
            self._stock[medicine.id] = round(self._stock[medicine.id] - used, 4)
        self._doses[key] = dose
        self._check_stock(now)
        self._changed()

    @callback
    def async_skip(self, medicine: Medicine, day: date | None = None, at: str | None = None) -> None:
        """Record a dose as skipped on purpose."""
        key = self._pick(medicine, day, at, TO_RECORD)
        self._give_back(medicine, key)
        self._doses[key] = {"status": STATUS_SKIPPED, "at": dt_util.now().isoformat()}
        self._check_stock(dt_util.now())
        self._changed()

    @callback
    def async_undo(self, medicine: Medicine, day: date | None = None, at: str | None = None) -> None:
        """Forget what was recorded for a dose, and give back what it took from the stock."""
        if day is None and at is None:
            today = dt_util.now().date().isoformat()
            mine = [
                (dose["at"], key)
                for key, dose in self._doses.items()
                if key.startswith(f"{medicine.id}|{today}|") and dose["status"] != STATUS_MISSED
            ]
            if not mine:
                raise _error("nothing_recorded", medicine)
            key = max(mine)[1]
        else:
            key = self._pick(medicine, day, at, (STATUS_TAKEN, STATUS_SKIPPED))
            if key not in self._doses or self._doses[key]["status"] == STATUS_MISSED:
                raise _error("nothing_recorded", medicine)
        self._give_back(medicine, key)
        del self._doses[key]
        self._reopen(key)
        self._check_stock(dt_util.now())
        self._changed()

    def _reopen(self, key: str) -> None:
        """A dose undone after its grace period is missed again, without a second event."""
        _, day, at = key.split("|")
        now = dt_util.now()
        due = due_at(date.fromisoformat(day), at, dt_util.get_default_time_zone())
        if dt_util.as_utc(due) <= dt_util.as_utc(now) - self.grace:
            self._doses[key] = {"status": STATUS_MISSED, "at": now.isoformat()}

    def _give_back(self, medicine: Medicine, key: str) -> None:
        used = self._doses.get(key, {}).get("used")
        if used and medicine.id in self._stock:
            self._stock[medicine.id] = round(self._stock[medicine.id] + used, 4)

    @callback
    def async_refill(self, medicine: Medicine, quantity: float | None = None) -> None:
        """Add a box (or `quantity`) to the stock."""
        added = quantity if quantity is not None else medicine.box
        if not added:
            raise _error("no_box", medicine)
        self.async_set_stock(medicine, (self._stock.get(medicine.id) or 0) + added)

    @callback
    def async_set_stock(self, medicine: Medicine, value: float) -> None:
        """Correct the stock after counting it."""
        self._stock[medicine.id] = round(value, 4)
        self._check_stock(dt_util.now())
        self._changed()


def _error(key: str, medicine: Medicine) -> ServiceValidationError:
    return ServiceValidationError(
        translation_domain=DOMAIN, translation_key=key, translation_placeholders={"medicine": medicine.name}
    )
