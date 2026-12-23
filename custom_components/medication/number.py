"""The stock of each medicine, corrected by hand after counting it."""

from __future__ import annotations

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import MedicationEntity
from .manager import MedicationConfigEntry


async def async_setup_entry(
    hass: HomeAssistant, entry: MedicationConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Add one number per medicine."""
    manager = entry.runtime_data
    async_add_entities(StockNumber(manager, "stock", medicine) for medicine in manager.medicines.values())


class StockNumber(MedicationEntity, NumberEntity):
    """How much of a medicine is left."""

    _attr_mode = NumberMode.BOX
    _attr_native_min_value = 0
    _attr_native_max_value = 10000
    _attr_native_step = 0.25

    @property
    def native_value(self) -> float | None:
        assert self.medicine is not None
        return self.manager.stock(self.medicine.id)

    async def async_set_native_value(self, value: float) -> None:
        await self._check_user()
        assert self.medicine is not None
        self.manager.async_set_stock(self.medicine, value)
