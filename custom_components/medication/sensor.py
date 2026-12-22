"""Sensors: the person's day, their next dose, the doses taken, and how long each stock lasts."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import DAY_STATES, STATUS_TAKEN
from .entity import MedicationEntity
from .manager import MedicationConfigEntry, MedicationManager


@dataclass(frozen=True, kw_only=True)
class PersonSensorDescription(SensorEntityDescription):
    """A sensor of a person."""

    value: Callable[[MedicationManager, datetime], Any]
    attributes: Callable[[MedicationManager, datetime], dict[str, Any]] | None = None


def _next(manager: MedicationManager, now: datetime) -> dict[str, Any]:
    slot = manager.next_slot(now)
    if slot is None:
        return {}
    medicine = manager.medicines[slot.medicine]
    return {"medicine": medicine.name, "dose": medicine.dose, "note": medicine.note}


def _adherence(manager: MedicationManager, now: datetime) -> int | None:
    taken, total = manager.adherence(now)
    return round(100 * taken / total) if total else None


PERSON_SENSORS = (
    PersonSensorDescription(
        key="status",
        device_class=SensorDeviceClass.ENUM,
        options=list(DAY_STATES),
        value=lambda m, now: m.day_state(now),
    ),
    PersonSensorDescription(
        key="next_dose",
        device_class=SensorDeviceClass.TIMESTAMP,
        value=lambda m, now: slot.due if (slot := m.next_slot(now)) else None,
        attributes=_next,
    ),
    PersonSensorDescription(
        key="taken_today",
        state_class=SensorStateClass.MEASUREMENT,
        value=lambda m, now: sum(1 for _, status in m.today(now) if status == STATUS_TAKEN),
        attributes=lambda m, now: {"total": len(m.today(now))},
    ),
    PersonSensorDescription(
        key="adherence",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        value=_adherence,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: MedicationConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Add the person's sensors and one per medicine."""
    manager = entry.runtime_data
    async_add_entities(
        [
            *(PersonSensor(manager, description) for description in PERSON_SENSORS),
            *(DaysLeftSensor(manager, "days_left", medicine) for medicine in manager.medicines.values()),
        ]
    )


class PersonSensor(MedicationEntity, SensorEntity):
    """What the person's day looks like."""

    entity_description: PersonSensorDescription

    def __init__(self, manager: MedicationManager, description: PersonSensorDescription) -> None:
        super().__init__(manager, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> Any:
        return self.entity_description.value(self.manager, dt_util.now())

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        attributes = self.entity_description.attributes
        return attributes(self.manager, dt_util.now()) if attributes else None


class DaysLeftSensor(MedicationEntity, SensorEntity):
    """How many days a medicine's stock covers."""

    _attr_device_class = SensorDeviceClass.DURATION
    _attr_native_unit_of_measurement = UnitOfTime.DAYS
    _attr_suggested_display_precision = 0

    @property
    def native_value(self) -> int | None:
        assert self.medicine is not None
        days = self.manager.days_left(self.medicine, dt_util.now())
        return days[0] if days else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        assert self.medicine is not None
        days = self.manager.days_left(self.medicine, dt_util.now())
        return {"until": days[1].isoformat()} if days else None
