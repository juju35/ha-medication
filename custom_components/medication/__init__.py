"""The Medication integration: the doses and the stock of each person's medicines, with a bundled card."""

from __future__ import annotations

import hashlib
import logging
from pathlib import Path
from typing import Any

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, Platform
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.typing import ConfigType

from . import services, websocket
from .const import CARD_FILENAME, DOMAIN, FRONTEND_URL
from .manager import MedicationConfigEntry, MedicationManager, store_for

_LOGGER = logging.getLogger(__name__)

PLATFORMS = [Platform.BUTTON, Platform.NUMBER, Platform.SENSOR]
CARD_PATH = Path(__file__).parent / "frontend" / CARD_FILENAME
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the Lovelace cards and register the actions and the card's command once."""
    await hass.http.async_register_static_paths([StaticPathConfig(FRONTEND_URL, str(CARD_PATH.parent), True)])
    await _async_register_card(hass)
    services.async_register(hass)
    websocket.async_register(hass)
    return True


async def _async_register_card(hass: HomeAssistant) -> None:
    """Add the cards to the dashboard resources. The file hash in the URL makes browsers fetch them after an update."""
    digest = await hass.async_add_executor_job(
        lambda: hashlib.md5(CARD_PATH.read_bytes(), usedforsecurity=False).hexdigest()[:8]
    )
    base_url = f"{FRONTEND_URL}/{CARD_FILENAME}"
    url = f"{base_url}?v={digest}"

    async def register(_event: Event | None = None) -> None:
        resources, mode = _lovelace_resources(hass.data.get("lovelace"))
        if resources is None or mode != "storage":
            # Dashboards in YAML mode: resources can't be edited, load the cards on every page.
            add_extra_js_url(hass, url)
            return
        try:
            if not resources.loaded:
                await resources.async_load()
                resources.loaded = True
            existing = [item for item in resources.async_items() if item.get("url", "").split("?")[0] == base_url]
            if not existing:
                await resources.async_create_item({"res_type": "module", "url": url})
                _LOGGER.info("Medication cards added to dashboard resources: %s", url)
            elif existing[0].get("url") != url:
                await resources.async_update_item(existing[0]["id"], {"res_type": "module", "url": url})
                _LOGGER.info("Medication cards resource updated: %s", url)
            for duplicate in existing[1:]:
                await resources.async_delete_item(duplicate["id"])
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning(
                "Could not add the Medication cards to dashboard resources (%s). Add %s manually "
                "in Settings > Dashboards > Resources (JavaScript module)",
                err,
                url,
            )
            add_extra_js_url(hass, url)

    if hass.is_running:
        await register()
    else:
        hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, register)


def _lovelace_resources(lovelace: Any) -> tuple[Any, str]:
    """Lovelace resources collection and its mode (`mode` became `resource_mode` in 2026.2)."""
    return getattr(lovelace, "resources", None), getattr(
        lovelace, "resource_mode", getattr(lovelace, "mode", "storage")
    )


async def async_setup_entry(hass: HomeAssistant, entry: MedicationConfigEntry) -> bool:
    """Follow the doses of a person."""
    manager = MedicationManager(hass, entry)
    await manager.async_load()
    entry.runtime_data = manager
    _remove_old_entities(hass, entry, manager)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    @callback
    def changed() -> None:
        async_dispatcher_send(hass, websocket.SIGNAL_CHANGED)

    entry.async_on_unload(manager.async_start())
    entry.async_on_unload(manager.async_listen(changed))
    # A medicine added, changed or removed, or the person reconfigured.
    entry.async_on_unload(entry.add_update_listener(_async_reload))
    # The entry only counts as loaded after this function: the cards are told right after it.
    entry.async_on_state_change(changed)
    return True


async def _async_reload(hass: HomeAssistant, entry: MedicationConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


@callback
def _remove_old_entities(hass: HomeAssistant, entry: MedicationConfigEntry, manager: MedicationManager) -> None:
    """Remove the entities of the medicines removed from the person."""
    registry = er.async_get(hass)
    owners = {entry.entry_id, *manager.medicines}
    for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
        if not any(entity.unique_id.startswith(f"{owner}_") for owner in owners):
            registry.async_remove(entity.entity_id)


async def async_unload_entry(hass: HomeAssistant, entry: MedicationConfigEntry) -> bool:
    """Stop following a person; what is recorded is written first."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        await entry.runtime_data.async_flush()
    return unloaded


async def async_remove_entry(hass: HomeAssistant, entry: MedicationConfigEntry) -> None:
    """Delete a person's doses with them."""
    await store_for(hass, entry.entry_id).async_remove()
