"""Serving the bundle, and the entry in the sidebar.

Note to self: the panel can also come from panel_custom in configuration.yaml,
the way Realm was installed before this integration. That one is set up before us
(manifest.json depends on panel_custom), is never touched, and gets a repair.
"""

from hashlib import sha256
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir

from .const import (
    BUNDLE_URL,
    DOMAIN,
    ISSUE_PANEL,
    PANEL_ELEMENT,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL,
)

BUNDLE = Path(__file__).parent / "frontend" / "realm.js"
INSTALL_DOCS = "https://github.com/kingj0712/realm#install"


async def async_register_bundle(hass: HomeAssistant) -> None:
    """Serve the bundle. Once per run: the web server cannot take a path back."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(BUNDLE_URL, str(BUNDLE), cache_headers=True)]
    )


def bundle_url() -> str:
    """Return a URL that changes with the content. Reads the file, so not on the loop.

    Browsers keep the bundle for a month. The hash is what makes an update reach
    them. OSError when there is no bundle.
    """
    return f"{BUNDLE_URL}?v={sha256(BUNDLE.read_bytes()).hexdigest()[:12]}"


async def async_show_panel(hass: HomeAssistant, module_url: str) -> bool:
    """Put Realm in the sidebar. False when something else is at /realm already."""
    if frontend.async_panel_exists(hass, PANEL_URL):
        _raise_issue(hass)
        return False
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=module_url,
    )
    return True


@callback
def async_hide_panel(hass: HomeAssistant, *, ours: bool) -> None:
    """Undo async_show_panel. Leaves a panel alone that is not ours."""
    if ours:
        frontend.async_remove_panel(hass, PANEL_URL)
    # Without the integration the YAML panel is the only one there is, and "these
    # lines can go" would be bad advice.
    ir.async_delete_issue(hass, DOMAIN, ISSUE_PANEL)


@callback
def _raise_issue(hass: HomeAssistant) -> None:
    """Say which lines can go.

    Not persistent: Home Assistant forgets it at a restart, and taking lines out of
    configuration.yaml needs one. So it is gone when they are.
    """
    config = hass.data[frontend.DATA_PANELS][PANEL_URL].config or {}
    # Anything can sit at /realm. Only point at the Realm lines if that is what it is.
    is_realm = config.get("_panel_custom", {}).get("name") == PANEL_ELEMENT
    ir.async_create_issue(
        hass,
        DOMAIN,
        ISSUE_PANEL,
        is_fixable=False,
        learn_more_url=INSTALL_DOCS,
        severity=ir.IssueSeverity.WARNING,
        translation_key="panel_in_yaml" if is_realm else "panel_address_taken",
    )
