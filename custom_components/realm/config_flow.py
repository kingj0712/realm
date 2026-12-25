"""Adding Realm from the UI: one question, no options."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class RealmConfigFlow(ConfigFlow, domain=DOMAIN):
    """One step. A second entry is refused by single_config_entry in manifest.json."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask once, then add it."""
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title="Realm", data={})
