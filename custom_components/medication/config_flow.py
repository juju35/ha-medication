"""Config flow: one entry per person (or pet), one subentry per medicine."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    ConfigSubentryFlow,
    SubentryFlowResult,
)
from homeassistant.const import CONF_NAME
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    DateSelector,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
)

from .const import (
    CONF_AMOUNT,
    CONF_BOX,
    CONF_DAYS,
    CONF_DOSE,
    CONF_END,
    CONF_FORM,
    CONF_GRACE,
    CONF_KIND,
    CONF_LOW_DAYS,
    CONF_NOTE,
    CONF_PAUSED,
    CONF_START,
    CONF_STOCK,
    CONF_TIMES,
    CONF_USERS,
    DAYS,
    DEFAULT_GRACE,
    DEFAULT_LOW_DAYS,
    DOMAIN,
    FORMS,
    KIND_PERSON,
    KINDS,
    MAX_GRACE,
    MIN_GRACE,
    SUBENTRY_MEDICINE,
)
from .schedule import parse_time


def _number(low: float, high: float, step: float = 1, unit: str | None = None) -> NumberSelector:
    config = NumberSelectorConfig(min=low, max=high, step=step, mode=NumberSelectorMode.BOX)
    if unit:
        config["unit_of_measurement"] = unit
    return NumberSelector(config)


PERSON_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_NAME): TextSelector(),
        vol.Required(CONF_KIND, default=KIND_PERSON): SelectSelector(
            SelectSelectorConfig(options=list(KINDS), translation_key=CONF_KIND, mode=SelectSelectorMode.LIST)
        ),
        vol.Required(CONF_GRACE, default=DEFAULT_GRACE): _number(MIN_GRACE, MAX_GRACE, 5, "min"),
    }
)


async def _person_schema(hass: HomeAssistant, kept: Iterable[str] = ()) -> vol.Schema:
    """The person's fields, with the users of this Home Assistant (a user removed since stays listed by id)."""
    users = {
        user.id: user.name or user.id
        for user in await hass.auth.async_get_users()
        if user.is_active and not user.system_generated
    }
    options = [
        SelectOptionDict(value=user_id, label=users.get(user_id, user_id)) for user_id in dict.fromkeys([*users, *kept])
    ]
    config = SelectSelectorConfig(options=options, multiple=True, mode=SelectSelectorMode.DROPDOWN)
    return PERSON_SCHEMA.extend({vol.Optional(CONF_USERS): SelectSelector(config)})


MEDICINE_FIELDS = {
    vol.Required(CONF_NAME): TextSelector(),
    vol.Required(CONF_FORM, default=FORMS[0]): SelectSelector(
        SelectSelectorConfig(options=list(FORMS), translation_key=CONF_FORM, mode=SelectSelectorMode.DROPDOWN)
    ),
    vol.Optional(CONF_DOSE): TextSelector(),
    vol.Required(CONF_TIMES): TextSelector(TextSelectorConfig(multiple=True)),
    vol.Required(CONF_DAYS, default=list(DAYS)): SelectSelector(
        SelectSelectorConfig(
            options=list(DAYS), translation_key=CONF_DAYS, multiple=True, mode=SelectSelectorMode.DROPDOWN
        )
    ),
    vol.Optional(CONF_NOTE): TextSelector(),
    vol.Optional(CONF_START): DateSelector(),
    vol.Optional(CONF_END): DateSelector(),
    vol.Required(CONF_AMOUNT, default=1): _number(0.25, 1000, 0.25),
    vol.Optional(CONF_BOX): _number(0.25, 10000, 0.25),
    vol.Required(CONF_LOW_DAYS, default=DEFAULT_LOW_DAYS): _number(0, 90),
}
ADD_SCHEMA = vol.Schema({**MEDICINE_FIELDS, vol.Optional(CONF_STOCK): _number(0, 10000, 0.25)})
EDIT_SCHEMA = vol.Schema({**MEDICINE_FIELDS, vol.Required(CONF_PAUSED, default=False): BooleanSelector()})


class MedicationConfigFlow(ConfigFlow, domain=DOMAIN):
    """Add a person or a pet."""

    VERSION = 1

    @classmethod
    @callback
    def async_get_supported_subentry_types(cls, config_entry: ConfigEntry) -> dict[str, type[ConfigSubentryFlow]]:
        """The medicines of a person."""
        return {SUBENTRY_MEDICINE: MedicineFlow}

    def _taken(self, name: str, entry: ConfigEntry | None = None) -> bool:
        """Two people of the same name could not be told apart in the actions."""
        return any(
            e.title.casefold() == name.casefold()
            for e in self._async_current_entries()
            if entry is None or e.entry_id != entry.entry_id
        )

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """The person's name, and how long a dose may wait."""
        errors: dict[str, str] = {}
        if user_input is not None:
            name = user_input[CONF_NAME].strip()
            if not name:
                errors[CONF_NAME] = "no_name"
            elif self._taken(name):
                errors[CONF_NAME] = "name_exists"
            else:
                return self.async_create_entry(title=name, data=_person(user_input))
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(await _person_schema(self.hass), user_input),
            errors=errors,
        )

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Rename the person or change the delay."""
        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            name = user_input[CONF_NAME].strip()
            if not name:
                errors[CONF_NAME] = "no_name"
            elif self._taken(name, entry):
                errors[CONF_NAME] = "name_exists"
            else:
                # The entry's update listener reloads it.
                self.hass.config_entries.async_update_entry(entry, title=name, data=_person(user_input))
                return self.async_abort(reason="reconfigure_successful")
        values = user_input or {CONF_NAME: entry.title, **entry.data}
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=self.add_suggested_values_to_schema(
                await _person_schema(self.hass, entry.data.get(CONF_USERS, ())), values
            ),
            errors=errors,
        )


def _person(user_input: dict[str, Any]) -> dict[str, Any]:
    data = {CONF_KIND: user_input[CONF_KIND], CONF_GRACE: int(user_input[CONF_GRACE])}
    if users := user_input.get(CONF_USERS):
        data[CONF_USERS] = users
    return data


class MedicineFlow(ConfigSubentryFlow):
    """Add or change a medicine."""

    def _check(
        self, user_input: dict[str, Any], own_id: str | None = None
    ) -> tuple[str, dict[str, Any], dict[str, str]]:
        """The medicine's name and data out of the form, and what is wrong in it."""
        errors: dict[str, str] = {}
        data = {k: v.strip() if isinstance(v, str) else v for k, v in user_input.items()}
        name = data.pop(CONF_NAME)
        others = [s.title.casefold() for s in self._get_entry().subentries.values() if s.subentry_id != own_id]
        if not name:
            errors[CONF_NAME] = "no_name"
        elif name.casefold() in others:
            errors[CONF_NAME] = "name_exists"
        times = [parse_time(value) for value in data[CONF_TIMES]]
        if not times or None in times:
            errors[CONF_TIMES] = "bad_time"
        else:
            data[CONF_TIMES] = sorted({t.strftime("%H:%M") for t in times if t})
        if not data[CONF_DAYS]:
            errors[CONF_DAYS] = "no_day"
        if data.get(CONF_START) and data.get(CONF_END) and data[CONF_END] < data[CONF_START]:
            errors[CONF_END] = "end_before_start"
        return name, {k: v for k, v in data.items() if v not in (None, "")}, errors

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """Add a medicine."""
        errors: dict[str, str] = {}
        if user_input is not None:
            name, data, errors = self._check(user_input)
            if not errors:
                return self.async_create_entry(title=name, data=data)
        return self.async_show_form(
            step_id="user", data_schema=self.add_suggested_values_to_schema(ADD_SCHEMA, user_input), errors=errors
        )

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> SubentryFlowResult:
        """Change a medicine; its doses and its stock are kept."""
        subentry = self._get_reconfigure_subentry()
        errors: dict[str, str] = {}
        if user_input is not None:
            name, data, errors = self._check(user_input, subentry.subentry_id)
            if not errors:
                return self.async_update_and_abort(self._get_entry(), subentry, title=name, data=data)
        values = user_input or {CONF_NAME: subentry.title, **subentry.data}
        return self.async_show_form(
            step_id="reconfigure", data_schema=self.add_suggested_values_to_schema(EDIT_SCHEMA, values), errors=errors
        )
