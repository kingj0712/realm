"""Fixtures: a Home Assistant with Realm in it, writing to a real temporary folder.

The test plugin fakes every write by default. Not here: whether a write reached the
disk is most of what there is to test.
"""

from collections.abc import Callable
import json
from pathlib import Path

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.realm import panel
from custom_components.realm.const import DOMAIN
from homeassistant.core import HomeAssistant

from .helpers import Connect, Device, Json


@pytest.fixture
def hass_config_dir(hass_tmp_config_dir: str) -> str:
    """Give every test its own config folder."""
    return hass_tmp_config_dir


@pytest.fixture
def hass_storage() -> Json:
    """Take the place of the plugin's fixture of this name, which fakes the disk."""
    return {}


@pytest.fixture
def stored(hass_config_dir: str) -> Callable[[], Json]:
    """Read what is in .storage/realm right now."""
    return lambda: json.loads(Path(hass_config_dir, ".storage", "realm").read_text())[
        "data"
    ]


@pytest.fixture(autouse=True)
def bundle(tmp_path_factory: pytest.TempPathFactory, monkeypatch) -> Path:
    """Stand in for the built bundle, so the tests do not need npm."""
    path = tmp_path_factory.mktemp("frontend") / "realm.js"
    path.write_text("customElements.define('realm-panel', class {});")
    monkeypatch.setattr(panel, "BUNDLE", path)
    return path


@pytest.fixture
def entry(hass: HomeAssistant, enable_custom_integrations: None) -> MockConfigEntry:
    """Return the Realm entry, added but not set up."""
    config_entry = MockConfigEntry(domain=DOMAIN, title="Realm")
    config_entry.add_to_hass(hass)
    return config_entry


@pytest.fixture
async def realm(hass: HomeAssistant, entry: MockConfigEntry) -> MockConfigEntry:
    """Return the Realm entry, set up."""
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


@pytest.fixture
def connect(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> Connect:
    """Connect a device, as an administrator unless it is given another token."""

    async def connect_device(*token: str) -> Device:
        return Device(await hass_ws_client(hass, *token))

    return connect_device
