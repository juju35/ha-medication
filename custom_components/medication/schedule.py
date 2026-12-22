"""When a medicine is due: pure functions, without Home Assistant's state."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from typing import Any

from .const import (
    CONF_AMOUNT,
    CONF_BOX,
    CONF_DAYS,
    CONF_DOSE,
    CONF_END,
    CONF_FORM,
    CONF_LOW_DAYS,
    CONF_NOTE,
    CONF_PAUSED,
    CONF_START,
    CONF_TIMES,
    DAYS,
    DEFAULT_LOW_DAYS,
    MAX_PROJECTION,
)


def parse_time(value: str) -> time | None:
    """« 8:00 » or « 08:00:00 » as a time of day, None when it is not one."""
    parts = str(value).strip().replace("h", ":").rstrip(":").split(":")
    try:
        hour = int(parts[0])
        minute = int(parts[1]) if len(parts) > 1 else 0
        return time(hour, minute)
    except ValueError:
        return None


@dataclass(frozen=True, slots=True)
class Medicine:
    """One medicine of a person, as configured."""

    id: str
    name: str
    form: str
    dose: str
    amount: float
    times: tuple[str, ...]
    days: frozenset[int]
    start: date | None
    end: date | None
    note: str
    box: float | None
    low_days: int
    paused: bool

    @classmethod
    def from_data(cls, medicine_id: str, name: str, data: dict[str, Any]) -> Medicine:
        """Read a config subentry."""
        times = sorted({t.strftime("%H:%M") for t in map(parse_time, data.get(CONF_TIMES) or []) if t})
        days = frozenset(DAYS.index(d) for d in data.get(CONF_DAYS) or DAYS if d in DAYS)
        start, end = data.get(CONF_START), data.get(CONF_END)
        return cls(
            id=medicine_id,
            name=name,
            form=data.get(CONF_FORM) or "other",
            dose=data.get(CONF_DOSE) or "",
            amount=float(data.get(CONF_AMOUNT) or 1),
            times=tuple(times),
            days=days,
            start=date.fromisoformat(start) if start else None,
            end=date.fromisoformat(end) if end else None,
            note=data.get(CONF_NOTE) or "",
            box=float(data[CONF_BOX]) if data.get(CONF_BOX) else None,
            low_days=int(data.get(CONF_LOW_DAYS, DEFAULT_LOW_DAYS)),
            paused=bool(data.get(CONF_PAUSED)),
        )

    @property
    def plan(self) -> str:
        """When it is taken, as one text: a new one starts a new schedule."""
        return "|".join(
            (",".join(self.times), ",".join(map(str, sorted(self.days))), str(self.start), str(self.paused))
        )

    def on(self, day: date) -> bool:
        """Whether the medicine is taken that day."""
        if self.paused or day.weekday() not in self.days:
            return False
        return not ((self.start and day < self.start) or (self.end and day > self.end))


@dataclass(frozen=True, slots=True)
class Slot:
    """One dose to take: a medicine at a time of a day."""

    medicine: str
    day: date
    at: str
    due: datetime

    @property
    def key(self) -> str:
        """The dose's id, the same across restarts."""
        return slot_key(self.medicine, self.day, self.at)


def slot_key(medicine: str, day: date, at: str) -> str:
    """The id of a dose."""
    return f"{medicine}|{day.isoformat()}|{at}"


def due_at(day: date, at: str, tz: tzinfo) -> datetime:
    """The moment of a local time of day; an hour the clocks skip in spring is moved past the gap."""
    local = datetime.combine(day, time.fromisoformat(at), tz)
    return local.astimezone(UTC).astimezone(tz)


def slots(medicine: Medicine, first: date, last: date, tz: tzinfo) -> Iterator[Slot]:
    """The doses of a medicine from `first` to `last`, both included, in order."""
    day = first
    while day <= last:
        if medicine.on(day):
            for at in medicine.times:
                yield Slot(medicine.id, day, at, due_at(day, at, tz))
        day += timedelta(days=1)


def runs_out(medicine: Medicine, stock: float, today: date, open_today: int) -> date | None:
    """The first day the stock does not cover, None when it lasts past the projection or the end of the treatment.

    `open_today`: how many doses are still to take today.
    """
    if medicine.amount <= 0 or not medicine.times:
        return None
    left = stock
    for i in range(MAX_PROJECTION):
        day = today + timedelta(days=i)
        if medicine.end and day > medicine.end:
            return None
        count = open_today if i == 0 else len(medicine.times) if medicine.on(day) else 0
        left -= count * medicine.amount
        # A rounding error of quarter tablets must not cost a day.
        if left < -1e-6:
            return day
    return None
