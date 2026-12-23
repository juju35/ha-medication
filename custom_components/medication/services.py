"""The actions: take, skip, undo and refill."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

import voluptuous as vol
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv

from .const import (
    ATTR_DATE,
    ATTR_MEDICINE,
    ATTR_PERSON,
    ATTR_QUANTITY,
    ATTR_TAKEN_AT,
    ATTR_TIME,
    DOMAIN,
    SERVICE_REFILL,
    SERVICE_SKIP,
    SERVICE_TAKE,
    SERVICE_UNDO,
)
from .manager import MedicationManager
from .schedule import Medicine

BASE = {vol.Required(ATTR_MEDICINE): cv.string, vol.Optional(ATTR_PERSON): cv.string}
DOSE = {**BASE, vol.Optional(ATTR_DATE): cv.date, vol.Optional(ATTR_TIME): cv.time}
SCHEMAS = {
    SERVICE_TAKE: vol.Schema({**DOSE, vol.Optional(ATTR_TAKEN_AT): cv.datetime}),
    SERVICE_SKIP: vol.Schema(DOSE),
    SERVICE_UNDO: vol.Schema(DOSE),
    SERVICE_REFILL: vol.Schema({**BASE, vol.Optional(ATTR_QUANTITY): vol.All(vol.Coerce(float), vol.Range(min=0.01))}),
}


async def _find(hass: HomeAssistant, call: ServiceCall) -> tuple[MedicationManager, Medicine]:
    """The medicine a call is about; the person is only needed when two of them have a medicine of that name.

    The people kept from the user who calls are not found. Automations run without a user and find everyone.
    """
    user_id = call.context.user_id
    user = await hass.auth.async_get_user(user_id) if user_id else None
    person = call.data.get(ATTR_PERSON)
    wanted = call.data[ATTR_MEDICINE]
    managers = [
        entry.runtime_data
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.state is ConfigEntryState.LOADED
        and (user_id is None or entry.runtime_data.open_to(user))
        and (not person or person == entry.entry_id or person.strip().casefold() == entry.title.casefold())
    ]
    if person and not managers:
        raise ServiceValidationError(
            translation_domain=DOMAIN, translation_key="no_person", translation_placeholders={"person": person}
        )
    found = [(manager, medicine) for manager in managers if (medicine := manager.find(wanted))]
    if len(found) == 1:
        return found[0]
    raise ServiceValidationError(
        translation_domain=DOMAIN,
        translation_key="several_medicines" if found else "no_medicine",
        translation_placeholders={"medicine": wanted},
    )


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the actions once."""

    def dose(call: ServiceCall) -> dict:
        at = call.data.get(ATTR_TIME)
        return {"day": call.data.get(ATTR_DATE), "at": at.strftime("%H:%M") if at else None}

    async def take(call: ServiceCall) -> None:
        manager, medicine = await _find(hass, call)
        manager.async_take(medicine, **dose(call), taken_at=call.data.get(ATTR_TAKEN_AT))

    async def skip(call: ServiceCall) -> None:
        manager, medicine = await _find(hass, call)
        manager.async_skip(medicine, **dose(call))

    async def undo(call: ServiceCall) -> None:
        manager, medicine = await _find(hass, call)
        manager.async_undo(medicine, **dose(call))

    async def refill(call: ServiceCall) -> None:
        manager, medicine = await _find(hass, call)
        manager.async_refill(medicine, call.data.get(ATTR_QUANTITY))

    handlers: dict[str, Callable[[ServiceCall], Awaitable[None]]] = {
        SERVICE_TAKE: take,
        SERVICE_SKIP: skip,
        SERVICE_UNDO: undo,
        SERVICE_REFILL: refill,
    }
    for name, handler in handlers.items():
        hass.services.async_register(DOMAIN, name, handler, SCHEMAS[name])
