"""Adding, showing, reloading and removing Realm."""

from collections.abc import Callable
import json
from pathlib import Path
import re
from typing import Any

from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import ClientSessionGenerator

from custom_components.realm import panel as panel_module
from custom_components.realm.const import DOMAIN, ISSUE_PANEL
from homeassistant.components import frontend, panel_custom
from homeassistant.config_entries import (
    SOURCE_USER,
    ConfigEntryDisabler,
    ConfigEntryState,
)
from homeassistant.const import EVENT_PANELS_UPDATED
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import issue_registry as ir
from homeassistant.setup import async_setup_component

from .helpers import Connect, Json, dashboard

REPO = Path(__file__).parents[1]

# The block from the README.
YAML_PANEL = {
    "panel_custom": [
        {
            "name": "realm-panel",
            "url_path": "realm",
            "sidebar_title": "Realm",
            "sidebar_icon": "mdi:chess-rook",
            "module_url": "/local/realm/realm.js",
            "embed_iframe": False,
            "require_admin": False,
            "trust_external_script": False,
        }
    ]
}


def panel(hass: HomeAssistant) -> dict[str, Any] | None:
    """Return what the frontend is told about /realm."""
    found = hass.data[frontend.DATA_PANELS].get("realm")
    return dict(found.to_response()) if found else None


def module_url(hass: HomeAssistant) -> str:
    """Return where the frontend gets the panel from."""
    found = panel(hass)
    assert found is not None
    return found["config"]["_panel_custom"]["module_url"]


def issue(hass: HomeAssistant) -> ir.IssueEntry | None:
    """Return the repair about the panel."""
    return ir.async_get(hass).async_get_issue(DOMAIN, ISSUE_PANEL)


async def test_add_from_the_ui(
    hass: HomeAssistant, enable_custom_integrations: None
) -> None:
    """One question, and no second entry."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "user"
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Realm"
    await hass.async_block_till_done()
    assert result["result"].state is ConfigEntryState.LOADED
    assert panel(hass) is not None

    second = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    assert second["type"] is FlowResultType.ABORT
    assert second["reason"] == "single_instance_allowed"


async def test_panel(
    hass: HomeAssistant,
    realm: MockConfigEntry,
    bundle: Path,
    hass_client_no_auth: ClientSessionGenerator,
) -> None:
    """The sidebar entry, and the file it points at."""
    found = panel(hass)
    assert found is not None
    assert (found["title"], found["icon"]) == ("Realm", "mdi:chess-rook")
    assert found["require_admin"] is False
    assert found["config"]["_panel_custom"]["name"] == "realm-panel"
    assert found["config"]["_panel_custom"]["embed_iframe"] is False
    assert issue(hass) is None

    # The way a browser asks: a script tag sends no token.
    response = await (await hass_client_no_auth()).get(module_url(hass))
    assert response.status == 200
    assert response.content_type in ("text/javascript", "application/javascript")
    assert "max-age" in response.headers["Cache-Control"]
    assert await response.text() == bundle.read_text()


async def test_reload_after_a_new_bundle(
    hass: HomeAssistant,
    realm: MockConfigEntry,
    bundle: Path,
    hass_client_no_auth: ClientSessionGenerator,
) -> None:
    """Another file gets another address, the same file keeps its own."""
    client = await hass_client_no_auth()
    first = module_url(hass)
    assert await hass.config_entries.async_reload(realm.entry_id)
    assert module_url(hass) == first

    bundle.write_text("// newer")
    assert await hass.config_entries.async_reload(realm.entry_id)
    assert module_url(hass) != first
    assert await (await client.get(module_url(hass))).text() == "// newer"


async def test_an_address_never_keeps_another_bundle(
    hass: HomeAssistant,
    realm: MockConfigEntry,
    bundle: Path,
    hass_client_no_auth: ClientSessionGenerator,
) -> None:
    """HACS puts a new file in place long before the restart, and it can go back."""
    client = await hass_client_no_auth()

    async def get(url: str) -> tuple[str, bool]:
        """Return what is at an address, and whether a browser keeps it."""
        response = await client.get(url)
        assert response.status == 200
        cache = response.headers["Cache-Control"]
        assert cache in ("public, max-age=2678400", "no-store")
        return await response.text(), cache != "no-store"

    old, first = bundle.read_text(), module_url(hass)
    bundle.write_text("// newer")
    # The old Realm is still running, so the old panel goes with it.
    assert await get(first) == (old, True)
    bundle.unlink()
    assert await get(first) == (old, True)

    bundle.write_text("// newer")
    assert await hass.config_entries.async_reload(realm.entry_id)
    assert await get(module_url(hass)) == ("// newer", True)
    # A page from before the reload. It gets something that works, for this once.
    assert await get(first) == ("// newer", False)
    assert await get("/realm_static/realm.js") == ("// newer", False)

    # Back to the old version, and so to the old address.
    bundle.write_text(old)
    assert await hass.config_entries.async_reload(realm.entry_id)
    assert module_url(hass) == first
    assert await get(first) == (old, True)


async def test_a_reload_leaves_the_panel_where_it_is(
    hass: HomeAssistant, realm: MockConfigEntry, bundle: Path
) -> None:
    """Without it, Home Assistant sends every open screen to its own dashboard."""
    seen: list[bool] = []

    @callback
    def look(_: Event) -> None:
        # What a browser finds when it hears of the change and asks for the panels.
        hass.loop.call_soon(lambda: seen.append(panel(hass) is not None))

    hass.bus.async_listen(EVENT_PANELS_UPDATED, look)
    assert await hass.config_entries.async_reload(realm.entry_id)
    await hass.async_block_till_done()
    assert seen == []

    bundle.write_text("// newer")
    assert await hass.config_entries.async_reload(realm.entry_id)
    await hass.async_block_till_done()
    assert seen
    assert all(seen)


async def test_a_reload_that_fails_takes_the_panel_away(
    hass: HomeAssistant, realm: MockConfigEntry, bundle: Path
) -> None:
    """A panel with nothing behind it would only look as if it worked."""
    bundle.unlink()
    assert not await hass.config_entries.async_reload(realm.entry_id)
    assert panel(hass) is None


async def test_disable(hass: HomeAssistant, realm: MockConfigEntry) -> None:
    await hass.config_entries.async_set_disabled_by(
        realm.entry_id, ConfigEntryDisabler.USER
    )
    assert panel(hass) is None
    # The rest of the sidebar is still there.
    assert frontend.async_panel_exists(hass, "profile")

    await hass.config_entries.async_set_disabled_by(realm.entry_id, None)
    assert panel(hass) is not None


async def test_panel_in_yaml(
    hass: HomeAssistant, entry: MockConfigEntry, connect: Connect
) -> None:
    """The YAML panel stays as it is until the lines are gone."""
    assert await async_setup_component(hass, "panel_custom", YAML_PANEL)
    before = panel(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert panel(hass) == before
    assert module_url(hass) == "/local/realm/realm.js"
    raised = issue(hass)
    assert raised is not None
    assert raised.translation_key == "panel_in_yaml"
    assert raised.severity is ir.IssueSeverity.WARNING
    assert raised.learn_more_url == panel_module.MOVE_DOCS
    # A restart forgets it, and only raises it again if the lines are still there.
    assert not raised.is_persistent

    # It stores the dashboard all the same.
    assert (await (await connect()).save(dashboard(), 0))["success"]

    # Not ours, so not ours to remove. Nor is there anything to repair any more.
    await hass.config_entries.async_set_disabled_by(
        entry.entry_id, ConfigEntryDisabler.USER
    )
    assert panel(hass) == before
    assert issue(hass) is None

    await hass.config_entries.async_set_disabled_by(entry.entry_id, None)
    assert issue(hass) is not None
    # What a restart without the lines comes down to.
    frontend.async_remove_panel(hass, "realm")
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert module_url(hass).startswith("/realm_static/realm.js?v=")
    assert issue(hass) is None


async def test_yaml_is_set_up_first(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """At startup nobody sets up panel_custom for us. The manifest has to."""
    assert await async_setup_component(hass, DOMAIN, YAML_PANEL)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.LOADED
    assert module_url(hass) == "/local/realm/realm.js"
    assert issue(hass) is not None


async def test_something_else_at_our_address(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """No advice about lines that are not there."""
    assert await async_setup_component(hass, "panel_custom", {})
    await panel_custom.async_register_panel(
        hass, "realm", "other-panel", module_url="/local/other.js"
    )
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert module_url(hass) == "/local/other.js"
    raised = issue(hass)
    assert raised is not None
    assert raised.translation_key == "panel_address_taken"


async def test_no_bundle(
    hass: HomeAssistant, entry: MockConfigEntry, bundle: Path
) -> None:
    """A copy of the repository that was never built."""
    bundle.unlink()
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert entry.reason is not None
    assert "npm run build:integration" in entry.reason
    assert panel(hass) is None

    bundle.write_text("// built")
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert panel(hass) is not None


async def test_a_file_from_a_newer_realm(
    hass: HomeAssistant, entry: MockConfigEntry, hass_config_dir: str
) -> None:
    """Refuse to start. An empty dashboard would be saved over the newer one."""
    path = Path(hass_config_dir, ".storage", "realm")
    path.parent.mkdir(exist_ok=True)
    newer = json.dumps({"version": 2, "minor_version": 1, "key": "realm", "data": {}})
    path.write_text(newer)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert "Cannot read the stored dashboard" in (entry.reason or "")
    assert path.read_text() == newer


async def test_a_damaged_file(
    hass: HomeAssistant, entry: MockConfigEntry, connect: Connect, hass_config_dir: str
) -> None:
    """Home Assistant sets it aside and says so. Realm starts over next to it."""
    folder = Path(hass_config_dir, ".storage")
    folder.mkdir(exist_ok=True)
    (folder / "realm").write_text('{"half": ')
    assert await hass.config_entries.async_setup(entry.entry_id)
    device = await connect()
    assert (await device.subscribe())[0]["revision"] == 0
    assert (await device.save(dashboard(), 0))["success"]
    [aside] = folder.glob("realm.corrupt.*")
    assert aside.read_text() == '{"half": '


async def test_remove_and_add_again(
    hass: HomeAssistant,
    realm: MockConfigEntry,
    connect: Connect,
    stored: Callable[[], Json],
) -> None:
    """Removing the integration is not deleting the dashboard."""
    device = await connect()
    await device.save(dashboard("Kept"), 0)
    await hass.config_entries.async_remove(realm.entry_id)
    await hass.async_block_till_done()
    assert stored()["dashboard"] == dashboard("Kept")
    assert panel(hass) is None

    again = MockConfigEntry(domain=DOMAIN)
    again.add_to_hass(hass)
    assert await hass.config_entries.async_setup(again.entry_id)
    state, _ = await device.subscribe()
    assert state["dashboard"] == dashboard("Kept")


def test_brand_images() -> None:
    """What Home Assistant shows next to the name. It only looks for these files."""
    for name, size in (("icon.png", 256), ("icon@2x.png", 512)):
        data = (REPO / "custom_components/realm/brand" / name).read_bytes()
        assert data.startswith(b"\x89PNG\r\n\x1a\n")
        # Width and height are the first two numbers in the header.
        assert [int.from_bytes(data[i : i + 4]) for i in (16, 20)] == [size, size]


def test_links_into_the_readme() -> None:
    """A heading that is reworded leaves a link that goes nowhere."""
    lines = (REPO / "README.md").read_text(encoding="utf-8").splitlines()
    # What GitHub makes of a heading.
    anchors = {
        re.sub(r"[^\w -]", "", line.lstrip("# ").lower()).replace(" ", "-")
        for line in lines
        if line.startswith("#")
    }
    for url in (panel_module.INSTALL_DOCS, panel_module.MOVE_DOCS):
        assert url.partition("#")[2] in anchors


def test_files_that_have_to_agree() -> None:
    """The version is in two files, the texts too."""

    def read(path: str) -> Any:
        return json.loads((REPO / path).read_text(encoding="utf-8"))

    manifest = read("custom_components/realm/manifest.json")
    assert manifest["version"] == read("package.json")["version"]
    # Core turns strings.json into en.json when it builds. Nothing does that here.
    assert read("custom_components/realm/strings.json") == read(
        "custom_components/realm/translations/en.json"
    )
