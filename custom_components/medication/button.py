"""A button per medicine: today's next dose, taken."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import MedicationEntity
from .manager import MedicationConfigEntry


async def async_setup_entry(
    hass: HomeAssistant, entry: MedicationConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Add one button per medicine."""
    manager = entry.runtime_data
    async_add_entities(TakeButton(manager, "take", medicine) for medicine in manager.medicines.values())


class TakeButton(MedicationEntity, ButtonEntity):
    """Records the dose to take now (or today's next one)."""

    async def async_press(self) -> None:
        await self._check_user()
        assert self.medicine is not None
        self.manager.async_take(self.medicine)
