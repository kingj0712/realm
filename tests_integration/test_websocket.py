"""The commands as the panel sees them, through a real websocket and a real file."""

from collections.abc import Callable
import errno
from unittest.mock import patch

import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_test_home_assistant,
)

from custom_components.realm.const import MAX_DOCUMENT_BYTES
from custom_components.realm.storage import HomeAssistantDisk, RealmStorage
from homeassistant.const import EVENT_HOMEASSISTANT_FINAL_WRITE
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.util.file import WriteError

from .helpers import Connect, Json, dashboard, error_code, snapshot


async def test_first_run(realm: MockConfigEntry, connect: Connect) -> None:
    device = await connect()
    assert await device.subscribe() == (
        {
            "type": "dashboard",
            "revision": 0,
            "dashboard": None,
            "can_edit": True,
            "origin": None,
        },
        {"type": "snapshots", "snapshots": []},
    )


async def test_save(
    realm: MockConfigEntry, connect: Connect, stored: Callable[[], Json]
) -> None:
    """The answer comes when the file is there, unknown tile and all."""
    device = await connect()
    assert (await device.save(dashboard("One"), 0))["result"] == {"revision": 1}
    assert stored() == {
        "revision": 1,
        "dashboard": dashboard("One"),
        "snapshots": [],
    }
    assert (await device.save(dashboard("Two"), 1))["result"] == {"revision": 2}
    assert stored()["dashboard"] == dashboard("Two")


async def test_refused_saves(
    realm: MockConfigEntry, connect: Connect, stored: Callable[[], Json]
) -> None:
    device = await connect()
    await device.save(dashboard("Kept", version=5), 0)
    before = stored()

    assert error_code(await device.save(dashboard("Late"), 0)) == "conflict"
    assert error_code(await device.save(dashboard("Early"), 2)) == "conflict"
    assert error_code(await device.save(dashboard(version=4), 1)) == "outdated"
    assert error_code(await device.save({"version": 5, "tabs": []}, 1)) == (
        "invalid_format"
    )
    # These two are stopped by the schema of the command.
    assert error_code(await device.save(None, 1)) == "invalid_format"
    assert error_code(await device.call("dashboard/save", dashboard=dashboard())) == (
        "invalid_format"
    )
    big = dashboard(pad="x" * MAX_DOCUMENT_BYTES)
    assert error_code(await device.save(big, 1)) == "too_large"
    assert stored() == before


async def test_only_administrators_write(
    realm: MockConfigEntry, connect: Connect, hass_read_only_access_token: str
) -> None:
    admin = await connect()
    await admin.save(dashboard(), 0)
    await admin.call("snapshots/save", snapshot=snapshot("s1"))
    guest = await connect(hass_read_only_access_token)

    state, snapshots = await guest.subscribe()
    assert state["dashboard"] == dashboard()
    assert state["can_edit"] is False
    assert snapshots["snapshots"] == [snapshot("s1")]

    for answer in (
        await guest.save(dashboard("Mine"), 1),
        await guest.call("snapshots/save", snapshot=snapshot("s2")),
        await guest.call("snapshots/rename", snapshot_id="s1", name="Mine"),
        await guest.call("snapshots/delete", snapshot_id="s1"),
    ):
        assert error_code(answer) == "unauthorized"
    await guest.assert_quiet()

    # What an administrator does still reaches them, and still says view only.
    await admin.save(dashboard("New"), 1)
    event = await guest.event()
    assert (event["revision"], event["can_edit"]) == (2, False)


async def test_two_devices(realm: MockConfigEntry, connect: Connect) -> None:
    """Both hear of a save, and origin says whose it was."""
    desk, tablet = await connect(), await connect()
    await desk.subscribe()
    await tablet.subscribe()

    await desk.save(dashboard("From the desk"), 0, "desk")
    for device in (desk, tablet):
        event = await device.event()
        assert event["origin"] == "desk"
        assert event["revision"] == 1
        assert event["dashboard"] == dashboard("From the desk")

    await tablet.save(dashboard("From the tablet"), 1, "tablet")
    assert (await desk.event())["origin"] == "tablet"
    assert (await tablet.event())["origin"] == "tablet"

    # Refused, so there is nothing to hear.
    await tablet.save(dashboard("Late"), 1, "tablet")
    await desk.assert_quiet()

    await tablet.call("snapshots/save", snapshot=snapshot())
    assert await desk.event() == {"type": "snapshots", "snapshots": [snapshot()]}
    # Only what changed is sent, not the dashboard along with it.
    await desk.assert_quiet()


async def test_unsubscribe(realm: MockConfigEntry, connect: Connect) -> None:
    desk, tablet = await connect(), await connect()
    await tablet.subscribe()
    await tablet._socket.send_json(
        {"id": 2, "type": "unsubscribe_events", "subscription": 1}
    )
    assert (await tablet._socket.receive_json())["success"]
    tablet._last_id = 2
    await desk.save(dashboard(), 0)
    await tablet.assert_quiet()


async def test_snapshots(
    realm: MockConfigEntry, connect: Connect, stored: Callable[[], Json]
) -> None:
    device = await connect()
    for number in (1, 2):
        answer = await device.call(
            "snapshots/save", snapshot=snapshot(f"s{number}", f"Snapshot {number}")
        )
        assert answer["success"]
        assert answer["result"] is None

    def names() -> list[str]:
        return [kept["name"] for kept in stored()["snapshots"]]

    assert names() == ["Snapshot 2", "Snapshot 1"]
    await device.call("snapshots/save", snapshot=snapshot("s1", "Replaced"))
    assert names() == ["Snapshot 2", "Replaced"]
    await device.call("snapshots/rename", snapshot_id="s1", name="Renamed")
    assert names() == ["Snapshot 2", "Renamed"]
    await device.call("snapshots/delete", snapshot_id="s2")
    assert names() == ["Renamed"]

    gone = await device.call("snapshots/delete", snapshot_id="s2")
    assert error_code(gone) == "not_found"
    gone = await device.call("snapshots/rename", snapshot_id="s2", name="x")
    assert error_code(gone) == "not_found"
    broken = await device.call("snapshots/save", snapshot={"id": "s3"})
    assert error_code(broken) == "invalid_format"
    # Snapshots do not count as a change of the dashboard.
    assert stored()["revision"] == 0


async def test_disk_full(
    hass: HomeAssistant,
    realm: MockConfigEntry,
    connect: Connect,
    stored: Callable[[], Json],
) -> None:
    """Store swallows this error. The device must hear about it anyway."""
    desk, tablet = await connect(), await connect()
    await desk.save(dashboard("Old"), 0)
    await tablet.subscribe()

    full = WriteError(OSError(errno.ENOSPC, "No space left on device"))
    with patch(
        "homeassistant.helpers.storage.write_utf8_file_atomic", side_effect=full
    ) as write:
        assert error_code(await desk.save(dashboard("New"), 1)) == "write_failed"
        answer = await desk.call("snapshots/save", snapshot=snapshot())
        assert error_code(answer) == "write_failed"
    assert write.call_count == 2
    await tablet.assert_quiet()
    assert stored()["dashboard"] == dashboard("Old")
    assert (await (await connect()).subscribe())[0]["revision"] == 1

    # Room again: the same save goes through, based on the same revision.
    assert (await desk.save(dashboard("New"), 1))["result"] == {"revision": 2}
    assert stored() == {
        "revision": 2,
        "dashboard": dashboard("New"),
        "snapshots": [],
    }


async def test_save_during_shutdown(
    hass: HomeAssistant,
    realm: MockConfigEntry,
    connect: Connect,
    stored: Callable[[], Json],
) -> None:
    """Store would answer at once and write later. That is not "on disk"."""
    device = await connect()
    await device.save(dashboard("Old"), 0)
    hass.set_state(CoreState.stopping)
    assert error_code(await device.save(dashboard("New"), 1)) == "write_failed"
    # The moment Store writes what it put off. The refused save must not be in there.
    hass.bus.async_fire(EVENT_HOMEASSISTANT_FINAL_WRITE)
    await hass.async_block_till_done()
    hass.set_state(CoreState.running)
    assert stored()["dashboard"] == dashboard("Old")


async def test_restart(
    hass: HomeAssistant, realm: MockConfigEntry, connect: Connect
) -> None:
    """Another Home Assistant, the same config folder."""
    device = await connect()
    await device.save(dashboard("Kept"), 0)
    await device.call("snapshots/save", snapshot=snapshot())

    async with async_test_home_assistant(config_dir=hass.config.config_dir) as other:
        storage = RealmStorage(HomeAssistantDisk(other))
        await storage.async_load()
        state, snapshots = storage.current_events()
        assert (state["revision"], state["dashboard"]) == (1, dashboard("Kept"))
        assert snapshots["snapshots"] == [snapshot()]
        await other.async_stop(force=True)


async def test_reload(
    hass: HomeAssistant, realm: MockConfigEntry, connect: Connect
) -> None:
    """A connected tablet notices nothing, except that it cannot save in between."""
    device = await connect()
    await device.subscribe()
    await device.save(dashboard("Kept"), 0, "tablet")
    assert (await device.event())["origin"] == "tablet"

    assert await hass.config_entries.async_unload(realm.entry_id)
    # The same answer as when Realm is not installed at all.
    assert error_code(await device.save(dashboard("x"), 1)) == "unknown_command"
    assert error_code(await device.call("subscribe")) == "unknown_command"
    assert error_code(await device.call("nonsense")) == "unknown_command"

    assert await hass.config_entries.async_setup(realm.entry_id)
    # It hears the state again, on the subscription it already had, exactly once.
    event = await device.event()
    assert (event["revision"], event["origin"]) == (1, None)
    assert event["dashboard"] == dashboard("Kept")
    assert (await device.event())["type"] == "snapshots"
    assert (await device.save(dashboard("New"), 1))["result"] == {"revision": 2}
    assert (await device.event())["revision"] == 2
    await device.assert_quiet()


@pytest.mark.parametrize("subscribed", [True, False])
async def test_a_device_that_left(
    realm: MockConfigEntry, connect: Connect, subscribed: bool
) -> None:
    """A tablet that went to sleep does not get in the way of the others."""
    desk, tablet = await connect(), await connect()
    if subscribed:
        await tablet.subscribe()
    await tablet._socket.close()
    assert (await desk.save(dashboard(), 0))["success"]
