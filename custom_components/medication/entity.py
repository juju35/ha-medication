"""Base entity of the Medication integration: one device per person."""

from __future__ import annotations

from homeassistant.exceptions import Unauthorized
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity import Entity

from .const import DOMAIN
from .manager import MedicationManager
from .schedule import Medicine


class MedicationEntity(Entity):
    """An entity of a person, or of one of their medicines."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, manager: MedicationManager, key: str, medicine: Medicine | None = None) -> None:
        self.manager = manager
        self.medicine = medicine
        entry = manager.entry
        self._attr_translation_key = key
        self._attr_unique_id = f"{medicine.id if medicine else entry.entry_id}_{key}"
        if medicine:
            self._attr_translation_placeholders = {"medicine": medicine.name}
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)}, name=entry.title, entry_type=DeviceEntryType.SERVICE
        )

    async def _check_user(self) -> None:
        """Before a change: refuse a user this person is kept from (automations run without one)."""
        user_id = self._context.user_id if self._context else None
        if user_id and not self.manager.open_to(await self.hass.auth.async_get_user(user_id)):
            raise Unauthorized(context=self._context, entity_id=self.entity_id)

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self.manager.async_listen(self.async_write_ha_state))
