"""The card's data: every person's week, sent again after each change."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.auth.models import User
from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .const import DOMAIN

# Sent when a person is loaded, unloaded or has changed.
SIGNAL_CHANGED = f"{DOMAIN}_changed"


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the commands."""
    websocket_api.async_register_command(hass, ws_subscribe)


@callback
def people(hass: HomeAssistant, user: User) -> list[dict[str, Any]]:
    """The people a user may see, in the order of their name."""
    entries = [e for e in hass.config_entries.async_entries(DOMAIN) if e.state is ConfigEntryState.LOADED]
    entries = [e for e in entries if e.runtime_data.open_to(user)]
    return [e.runtime_data.snapshot() for e in sorted(entries, key=lambda e: e.title.casefold())]


@websocket_api.websocket_command({vol.Required("type"): "medication/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Send the people now, then again each time what they show changes."""
    last: list[dict[str, Any]] | None = None

    @callback
    def send() -> None:
        nonlocal last
        current = people(hass, connection.user)
        # The clock is looked at every minute: only a real change is sent.
        if current != last:
            last = current
            connection.send_message(websocket_api.event_message(msg["id"], {"people": current}))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_CHANGED, send)
    connection.send_result(msg["id"])
    send()
