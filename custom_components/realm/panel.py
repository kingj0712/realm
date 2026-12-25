"""Serving the bundle, and the entry in the sidebar.

Note to self: the panel can also come from panel_custom in configuration.yaml,
the way Realm was installed before this integration. That one is set up before us
(manifest.json depends on panel_custom), is never touched, and gets a repair.
"""

from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from typing import Any

from aiohttp import web
from aiohttp.hdrs import CACHE_CONTROL

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import KEY_HASS, HomeAssistantView
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir
from homeassistant.util.hass_dict import HassKey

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
README = "https://github.com/kingj0712/realm"
INSTALL_DOCS = f"{README}#install"
# How to go over from the YAML panel, and which browser's dashboard comes along.
MOVE_DOCS = f"{README}#if-realm-is-in-your-configurationyaml-now"


@dataclass(frozen=True)
class Bundle:
    """The panel's code, and the hash of it that goes in the address."""

    content: bytes
    version: str

    @property
    def url(self) -> str:
        """Return an address that changes with the content."""
        return f"{BUNDLE_URL}?v={self.version}"


DATA_BUNDLE: HassKey[Bundle] = HassKey(f"{DOMAIN}_bundle")


def read_bundle() -> Bundle:
    """Read the bundle. Not on the event loop. OSError when there is none."""
    content = BUNDLE.read_bytes()
    return Bundle(content, sha256(content).hexdigest()[:12])


class BundleView(HomeAssistantView):
    """Serves the bundle this run of Realm came with.

    From memory and not from the file. HACS puts a new file in place while the old
    Realm is still running, and that would go out under the address of the old one,
    for a browser to keep for a month. Go back a version, and it is that address
    again. This way the panel and the integration change at the same moment, too.
    """

    url = BUNDLE_URL
    name = f"{DOMAIN}:bundle"
    # A browser asks for a script without a token.
    requires_auth = False

    @callback
    def get(self, request: web.Request) -> web.Response:
        """Send it. To keep only when the address is that of what is in it."""
        bundle = request.app[KEY_HASS].data.get(DATA_BUNDLE)
        if bundle is None:
            raise web.HTTPNotFound
        is_its_own = request.query.get("v") == bundle.version
        return web.Response(
            body=bundle.content,
            content_type="text/javascript",
            charset="utf-8",
            headers={
                CACHE_CONTROL: f"public, max-age={31 * 86400}"
                if is_its_own
                else "no-store"
            },
        )


@callback
def async_register_bundle(hass: HomeAssistant) -> None:
    """Serve the bundle. Once per run: the web server cannot take a path back."""
    hass.http.register_view(BundleView)


async def async_show_panel(hass: HomeAssistant, module_url: str) -> None:
    """Put Realm in the sidebar, unless something else is at /realm already."""
    found = _panel_at_our_address(hass)
    if found is not None and not _is_ours(found):
        _raise_issue(hass, is_realm=found.get("name") == PANEL_ELEMENT)
        return
    if found is not None:
        # Still there from before a reload, see async_unload_entry.
        if found["module_url"] == module_url:
            return
        # Nothing may wait between here and the registration: a browser that looks
        # in between finds no Realm and leaves for Home Assistant's own dashboard.
        frontend.async_remove_panel(hass, PANEL_URL)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=module_url,
    )


@callback
def async_hide_panel(hass: HomeAssistant) -> None:
    """Take Realm out of the sidebar. Leaves a panel alone that is not ours."""
    found = _panel_at_our_address(hass)
    if found is not None and _is_ours(found):
        frontend.async_remove_panel(hass, PANEL_URL)


@callback
def async_withdraw_issue(hass: HomeAssistant) -> None:
    """Take the advice back.

    Without the integration the YAML panel is the only one there is, and "these
    lines can go" would be bad advice.
    """
    ir.async_delete_issue(hass, DOMAIN, ISSUE_PANEL)


def _panel_at_our_address(hass: HomeAssistant) -> dict[str, Any] | None:
    """Return what panel_custom was told about the panel at /realm, None without one.

    Anything can sit there, a dashboard with that address for example. Then there
    is nothing to tell and this is empty.
    """
    if not frontend.async_panel_exists(hass, PANEL_URL):
        return None
    config = hass.data[frontend.DATA_PANELS][PANEL_URL].config or {}
    return config.get("_panel_custom", {})


def _is_ours(found: dict[str, Any]) -> bool:
    """Whether this integration put it there. Nobody else serves this file."""
    return str(found.get("module_url")).startswith(BUNDLE_URL)


@callback
def _raise_issue(hass: HomeAssistant, *, is_realm: bool) -> None:
    """Say which lines can go, or that somebody else has our address.

    Not persistent: Home Assistant forgets it at a restart, and taking lines out of
    configuration.yaml needs one. So it is gone when they are.
    """
    ir.async_create_issue(
        hass,
        DOMAIN,
        ISSUE_PANEL,
        is_fixable=False,
        learn_more_url=MOVE_DOCS if is_realm else INSTALL_DOCS,
        severity=ir.IssueSeverity.WARNING,
        translation_key="panel_in_yaml" if is_realm else "panel_address_taken",
    )
