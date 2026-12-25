"""Realm: a dashboard that lives in Home Assistant.

Stores the dashboard for every device, and serves the panel that shows it. The
contract with the panel is docs/design/dashboard-storage.md.
"""

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryError, HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .panel import (
    BUNDLE,
    async_hide_panel,
    async_register_bundle,
    async_show_panel,
    bundle_url,
)
from .storage import HomeAssistantDisk, RealmStorage
from .websocket_api import DATA_STORAGE, async_register_commands

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

# The runtime data is whether the panel in the sidebar is ours to remove.
type RealmConfigEntry = ConfigEntry[bool]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up what can only be set up once per run, so not in async_setup_entry."""
    hass.data[DATA_STORAGE] = RealmStorage(HomeAssistantDisk(hass))
    async_register_commands(hass)
    await async_register_bundle(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: RealmConfigEntry) -> bool:
    """Open the stored dashboard and show the panel."""
    # First, because everything after it has to be undone when it fails.
    try:
        module_url = await hass.async_add_executor_job(bundle_url)
    except OSError as err:
        raise ConfigEntryError(
            f"The panel is missing: {BUNDLE}. In a copy of the repository, run "
            '"npm run build:integration" first. Otherwise install a release'
        ) from err
    try:
        await hass.data[DATA_STORAGE].async_load()
    except HomeAssistantError as err:
        # A file from a newer Realm, or a disk that cannot be read. Stop here: with
        # an empty dashboard the next save would write over the one that is there.
        raise ConfigEntryError(f"Cannot read the stored dashboard: {err}") from err
    entry.runtime_data = await async_show_panel(hass, module_url)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: RealmConfigEntry) -> bool:
    """Close the dashboard and take our panel away.

    There is no async_remove_entry on purpose: removing the integration leaves the
    stored dashboard on disk, and adding it again finds it.
    """
    async_hide_panel(hass, ours=entry.runtime_data)
    await hass.data[DATA_STORAGE].async_close()
    return True
