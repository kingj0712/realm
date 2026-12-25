"""The stored dashboard: the document, its revision, the snapshots, the rules.

Notes to self:

- RealmStorage holds every rule of docs/design/dashboard-storage.md and knows
  nothing about Home Assistant. It gets a disk to write to and calls listeners.
  The Home Assistant half is HomeAssistantDisk at the bottom.
- State is replaced, never changed in place. A save writes first and swaps the
  state in after, so there is nothing to undo when the write fails, and nobody
  can read a revision that is not on disk yet.
- One RealmStorage lives as long as Home Assistant runs, across reloads of the
  entry. That keeps connected devices subscribed, and one lock covers a save that
  is still being written when a reload starts.
"""

import asyncio
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any, Protocol

import orjson

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import (
    ERR_CONFLICT,
    ERR_INVALID_FORMAT,
    ERR_NOT_FOUND,
    ERR_NOT_LOADED,
    ERR_OUTDATED,
    ERR_TOO_LARGE,
    ERR_TOO_MANY,
    ERR_WRITE_FAILED,
    MAX_DOCUMENT_BYTES,
    MAX_SNAPSHOTS,
    STORAGE_KEY,
    STORAGE_VERSION,
)

type Json = dict[str, Any]
type Listener = Callable[[Json], None]


class StorageError(Exception):
    """A refused command. The code is part of the contract, the text is not."""

    def __init__(self, code: str, message: str) -> None:
        """Keep the code next to the message."""
        super().__init__(message)
        self.code = code


class Disk(Protocol):
    """Where the data goes."""

    async def async_load(self) -> Json | None:
        """Return what was saved last, None when there is nothing."""

    async def async_save(self, data: Json) -> None:
        """Return once the data is on disk, raise StorageError when it is not."""


@dataclass(frozen=True, slots=True)
class State:
    """Everything that is stored. Revision 0 means nobody saved a dashboard yet."""

    revision: int = 0
    dashboard: Json | None = None
    snapshots: tuple[Json, ...] = ()


def _check_dashboard(dashboard: Any, what: str) -> None:
    """Refuse what is not a dashboard, or is too big.

    The envelope only. Tiles are the panel's business, and a tile type this
    version has never heard of must not cost anybody a save.
    """
    if not isinstance(dashboard, dict):
        raise StorageError(ERR_INVALID_FORMAT, f"{what} is not an object")
    version = dashboard.get("version")
    # bool is an int in Python, and true is not a version.
    if not isinstance(version, int) or isinstance(version, bool):
        raise StorageError(ERR_INVALID_FORMAT, f"{what} has no version number")
    tabs = dashboard.get("tabs")
    if not isinstance(tabs, list) or not tabs:
        raise StorageError(ERR_INVALID_FORMAT, f"{what} has no tabs")
    for number, tab in enumerate(tabs, start=1):
        if (
            not isinstance(tab, dict)
            or not isinstance(tab.get("id"), str)
            or not tab["id"]
            # An empty name is fine: somebody can be halfway through renaming.
            or not isinstance(tab.get("name"), str)
            or not isinstance(tab.get("items"), list)
        ):
            raise StorageError(
                ERR_INVALID_FORMAT,
                f"{what}: tab {number} needs an id, a name and a list of items",
            )
    if len(orjson.dumps(dashboard)) > MAX_DOCUMENT_BYTES:
        raise StorageError(ERR_TOO_LARGE, f"{what} is over 2 MB")


def _check_snapshot(snapshot: Any) -> None:
    """Refuse what the Snapshots window could not list or restore."""
    if (
        not isinstance(snapshot, dict)
        or not isinstance(snapshot.get("id"), str)
        or not snapshot["id"]
        or not isinstance(snapshot.get("name"), str)
        or not isinstance(snapshot.get("createdAt"), str)
    ):
        raise StorageError(
            ERR_INVALID_FORMAT, "The snapshot needs an id, a name and a createdAt"
        )
    _check_dashboard(snapshot.get("state"), "The snapshot")


def _same_json(one: Any, other: Any) -> bool:
    """Compare as JSON text. Python's == says 1 and true are the same."""
    return orjson.dumps(one) == orjson.dumps(other)


class RealmStorage:
    """The dashboard and its snapshots, with the rules for changing them."""

    def __init__(self, disk: Disk) -> None:
        """Start empty and closed. async_load opens it."""
        self._disk = disk
        self._lock = asyncio.Lock()
        self._state = State()
        self._loaded = False
        self._listeners: list[Listener] = []

    @property
    def loaded(self) -> bool:
        """Whether commands can be answered."""
        return self._loaded

    async def async_load(self) -> None:
        """Read the disk and open for business.

        Devices that were subscribed before a reload are still here. They get the
        current state again, because the file may be another one (a backup).
        """
        async with self._lock:
            stored = await self._disk.async_load()
            self._state = (
                State(
                    revision=stored["revision"],
                    dashboard=stored["dashboard"],
                    snapshots=tuple(stored["snapshots"]),
                )
                if stored
                else State()
            )
            self._loaded = True
        for event in self.current_events():
            self._send(event)

    async def async_close(self) -> None:
        """Stop answering. Waits for a save that is being written."""
        async with self._lock:
            self._loaded = False

    def listen(self, listener: Listener) -> Callable[[], None]:
        """Call the listener after every change, until the returned function runs."""
        self._listeners.append(listener)

        def stop() -> None:
            self._listeners.remove(listener)

        return stop

    def current_events(self) -> list[Json]:
        """Return what a device needs to be up to date."""
        return [self._dashboard_event(origin=None), self._snapshots_event()]

    async def async_save_dashboard(
        self, dashboard: Json, base_revision: int, client_id: str
    ) -> int:
        """Store a dashboard that was based on base_revision. Returns the new one."""
        _check_dashboard(dashboard, "The dashboard")
        async with self._lock:
            self._check_loaded()
            current = self._state
            # Before the revision: a stale bundle is usually behind on both, and
            # "use theirs or keep mine" is no question to ask on its behalf.
            if (
                current.dashboard is not None
                and dashboard["version"] < current.dashboard["version"]
            ):
                raise StorageError(
                    ERR_OUTDATED,
                    f"The stored dashboard is version {current.dashboard['version']}, "
                    f"this one is version {dashboard['version']}",
                )
            if base_revision != current.revision:
                # The answer to a save can get lost with the link. The device then
                # sends it again with the old base, and must not be told that it is
                # in conflict with itself.
                if _same_json(dashboard, current.dashboard):
                    return current.revision
                raise StorageError(
                    ERR_CONFLICT,
                    f"Based on revision {base_revision}, "
                    f"the stored one is {current.revision}",
                )
            await self._commit(
                replace(current, revision=current.revision + 1, dashboard=dashboard)
            )
            self._send(self._dashboard_event(origin=client_id))
            return self._state.revision

    async def async_save_snapshot(self, snapshot: Json) -> None:
        """Add a snapshot, or replace the one with the same id."""
        _check_snapshot(snapshot)
        async with self._lock:
            self._check_loaded()
            snapshots = self._state.snapshots
            if any(kept["id"] == snapshot["id"] for kept in snapshots):
                snapshots = tuple(
                    snapshot if kept["id"] == snapshot["id"] else kept
                    for kept in snapshots
                )
            elif len(snapshots) >= MAX_SNAPSHOTS:
                raise StorageError(
                    ERR_TOO_MANY,
                    f"There are {MAX_SNAPSHOTS} snapshots already. Delete one first",
                )
            else:
                # Newest first, the order the Snapshots window shows.
                snapshots = (snapshot, *snapshots)
            await self._commit_snapshots(snapshots)

    async def async_rename_snapshot(self, snapshot_id: str, name: str) -> None:
        """Give a snapshot another name."""
        async with self._lock:
            self._check_snapshot_exists(snapshot_id)
            await self._commit_snapshots(
                tuple(
                    {**kept, "name": name} if kept["id"] == snapshot_id else kept
                    for kept in self._state.snapshots
                )
            )

    async def async_delete_snapshot(self, snapshot_id: str) -> None:
        """Delete a snapshot."""
        async with self._lock:
            self._check_snapshot_exists(snapshot_id)
            await self._commit_snapshots(
                tuple(
                    kept for kept in self._state.snapshots if kept["id"] != snapshot_id
                )
            )

    def _check_loaded(self) -> None:
        if not self._loaded:
            raise StorageError(ERR_NOT_LOADED, "Realm is not set up")

    def _check_snapshot_exists(self, snapshot_id: str) -> None:
        self._check_loaded()
        if not any(kept["id"] == snapshot_id for kept in self._state.snapshots):
            raise StorageError(ERR_NOT_FOUND, "There is no such snapshot")

    async def _commit(self, state: State) -> None:
        """Write, then swap. In this order, see the note at the top."""
        await self._disk.async_save(
            {
                "revision": state.revision,
                "dashboard": state.dashboard,
                "snapshots": list(state.snapshots),
            }
        )
        self._state = state

    async def _commit_snapshots(self, snapshots: tuple[Json, ...]) -> None:
        await self._commit(replace(self._state, snapshots=snapshots))
        self._send(self._snapshots_event())

    def _dashboard_event(self, origin: str | None) -> Json:
        return {
            "type": "dashboard",
            "revision": self._state.revision,
            "dashboard": self._state.dashboard,
            "origin": origin,
        }

    def _snapshots_event(self) -> Json:
        return {"type": "snapshots", "snapshots": list(self._state.snapshots)}

    def _send(self, event: Json) -> None:
        # A copy, because a listener may leave while it is being called.
        for listener in list(self._listeners):
            listener(event)


class HomeAssistantDisk:
    """Home Assistant's Store, but it says so when a write fails.

    Store.async_save logs a full or read-only disk and then returns as if all is
    well. During shutdown it only makes a note to write later. Neither is good
    enough for "the answer comes after the document is on disk", so every save is
    read back. That uses nothing private, and costs a few milliseconds.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        """Set up the store."""
        self._hass = hass
        self._store: Store[Json] = Store(
            hass,
            STORAGE_VERSION,
            STORAGE_KEY,
            # Flushes to the disk itself, for the power cut right after a save.
            atomic_writes=True,
            # Safe because State is never changed in place.
            serialize_in_event_loop=False,
        )

    async def async_load(self) -> Json | None:
        """Return what was saved last, None when there is nothing."""
        return await self._store.async_load()

    async def async_save(self, data: Json) -> None:
        """Return once the data is on disk, raise StorageError when it is not."""
        # No await between this check and the one inside async_save, so a save is
        # never left behind for the shutdown to write after it was refused here.
        if self._hass.is_stopping:
            raise StorageError(ERR_WRITE_FAILED, "Home Assistant is shutting down")
        await self._store.async_save(data)
        if not await self._hass.async_add_executor_job(self._is_on_disk, data):
            raise StorageError(
                ERR_WRITE_FAILED,
                "Home Assistant could not write the file. Its log says why",
            )

    def _is_on_disk(self, data: Json) -> bool:
        with suppress(OSError, ValueError):
            stored = orjson.loads(Path(self._store.path).read_bytes())
            return _same_json(stored["data"], data)
        return False
