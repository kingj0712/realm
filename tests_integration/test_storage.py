"""The rules of RealmStorage by themselves, with a disk made of a variable."""

import asyncio
import copy
from typing import Any

import pytest

from custom_components.realm.const import MAX_DOCUMENT_BYTES, MAX_SNAPSHOTS
from custom_components.realm.storage import RealmStorage, StorageError

from .helpers import Json, dashboard, snapshot


class FakeDisk:
    """Keeps a copy, fails when told to, and can be made slow."""

    def __init__(self, data: Json | None = None) -> None:
        self.data = data
        self.broken = False
        self.gate = asyncio.Event()
        self.gate.set()

    async def async_load(self) -> Json | None:
        return copy.deepcopy(self.data)

    async def async_save(self, data: Json) -> None:
        await self.gate.wait()
        if self.broken:
            raise StorageError("write_failed", "No space left")
        self.data = copy.deepcopy(data)


@pytest.fixture
def disk() -> FakeDisk:
    return FakeDisk()


@pytest.fixture
async def storage(disk: FakeDisk) -> RealmStorage:
    realm_storage = RealmStorage(disk)
    await realm_storage.async_load()
    return realm_storage


def refused(code: str) -> Any:
    """Expect a StorageError with this code."""
    return pytest.raises(StorageError, check=lambda err: err.code == code)


async def test_two_first_saves_at_once(storage: RealmStorage) -> None:
    """One wins, the other is told. Neither overwrites the other unseen."""
    results = await asyncio.gather(
        storage.async_save_dashboard(dashboard("One"), 0, "one"),
        storage.async_save_dashboard(dashboard("Two"), 0, "two"),
        return_exceptions=True,
    )
    assert results[0] == 1
    assert isinstance(results[1], StorageError)
    assert results[1].code == "conflict"


async def test_nobody_sees_a_revision_that_is_not_on_disk(
    storage: RealmStorage, disk: FakeDisk
) -> None:
    disk.gate.clear()
    save = asyncio.create_task(storage.async_save_dashboard(dashboard(), 0, "desk"))
    await asyncio.sleep(0)
    assert storage.current_events()[0]["revision"] == 0
    disk.gate.set()
    assert await save == 1
    assert storage.current_events()[0]["revision"] == 1


async def test_failed_write_changes_nothing(
    storage: RealmStorage, disk: FakeDisk
) -> None:
    await storage.async_save_dashboard(dashboard("Old"), 0, "desk")
    await storage.async_save_snapshot(snapshot("kept"))
    before = storage.current_events()
    events: list[Json] = []
    storage.listen(events.append)

    disk.broken = True
    with refused("write_failed"):
        await storage.async_save_dashboard(dashboard("New"), 1, "desk")
    with refused("write_failed"):
        await storage.async_save_snapshot(snapshot("new"))
    with refused("write_failed"):
        await storage.async_rename_snapshot("kept", "Other")
    with refused("write_failed"):
        await storage.async_delete_snapshot("kept")
    assert storage.current_events() == before
    assert events == []

    disk.broken = False
    assert await storage.async_save_dashboard(dashboard("New"), 1, "desk") == 2


async def test_save_again_after_a_lost_answer(storage: RealmStorage) -> None:
    """The link dropped before the answer. The device is not in conflict with itself."""
    await storage.async_save_dashboard(dashboard("Mine"), 0, "tablet")
    events: list[Json] = []
    storage.listen(events.append)
    assert await storage.async_save_dashboard(dashboard("Mine"), 0, "tablet") == 1
    assert events == []


async def test_true_is_not_one(storage: RealmStorage) -> None:
    """Python thinks they are equal. A save must not be taken for a repeat of that."""
    await storage.async_save_dashboard(dashboard(flag=1), 0, "desk")
    with refused("conflict"):
        await storage.async_save_dashboard(dashboard(flag=True), 0, "desk")


async def test_outdated_goes_before_conflict(storage: RealmStorage) -> None:
    await storage.async_save_dashboard(dashboard(version=6), 0, "desk")
    with refused("outdated"):
        await storage.async_save_dashboard(dashboard(version=5), 0, "tablet")
    with refused("outdated"):
        await storage.async_save_dashboard(dashboard(version=5), 1, "tablet")
    assert await storage.async_save_dashboard(dashboard(version=7), 1, "desk") == 2


@pytest.mark.parametrize(
    "document",
    [
        {},
        {"version": 5},
        {"version": 5, "tabs": []},
        {"version": 5, "tabs": {"a": 1}},
        {"tabs": dashboard()["tabs"]},
        {"version": True, "tabs": dashboard()["tabs"]},
        {"version": "5", "tabs": dashboard()["tabs"]},
        {"version": 5, "tabs": ["a"]},
        {"version": 5, "tabs": [{"name": "Home", "items": []}]},
        {"version": 5, "tabs": [{"id": "", "name": "Home", "items": []}]},
        {"version": 5, "tabs": [{"id": "a", "items": []}]},
        {"version": 5, "tabs": [{"id": "a", "name": "Home"}]},
        {"version": 5, "tabs": [{"id": "a", "name": "Home", "items": {}}]},
        {"version": 5, "tabs": [*dashboard()["tabs"], None]},
    ],
)
async def test_not_a_dashboard(storage: RealmStorage, document: Json) -> None:
    with refused("invalid_format"):
        await storage.async_save_dashboard(document, 0, "desk")
    with refused("invalid_format"):
        await storage.async_save_snapshot(snapshot(state=document))


async def test_an_empty_tab_and_an_empty_name_are_fine(storage: RealmStorage) -> None:
    document = {"version": 5, "tabs": [{"id": "a", "name": "", "items": []}]}
    assert await storage.async_save_dashboard(document, 0, "desk") == 1


async def test_size_is_counted_in_bytes(storage: RealmStorage) -> None:
    """Right at the limit is allowed. A letter of two bytes counts for two."""
    room = MAX_DOCUMENT_BYTES - len(
        # What JSON.stringify makes of it, without spaces.
        b'{"version":5,"tabs":[{"id":"a","name":"Home","items":[]}],"pad":""}'
    )
    document = {"version": 5, "tabs": [{"id": "a", "name": "Home", "items": []}]}
    with refused("too_large"):
        await storage.async_save_dashboard({**document, "pad": "x" * (room + 1)}, 0, "")
    with refused("too_large"):
        await storage.async_save_dashboard({**document, "pad": "é" * room}, 0, "")
    with refused("too_large"):
        await storage.async_save_snapshot(
            snapshot(state={**document, "pad": "x" * (room + 1)})
        )
    assert await storage.async_save_dashboard({**document, "pad": "x" * room}, 0, "")


@pytest.mark.parametrize("missing", ["id", "name", "createdAt", "state"])
async def test_not_a_snapshot(storage: RealmStorage, missing: str) -> None:
    document = snapshot()
    del document[missing]
    with refused("invalid_format"):
        await storage.async_save_snapshot(document)


async def test_the_51st_snapshot(storage: RealmStorage, disk: FakeDisk) -> None:
    for number in range(MAX_SNAPSHOTS):
        await storage.async_save_snapshot(snapshot(f"s{number}"))
    with refused("too_many"):
        await storage.async_save_snapshot(snapshot("one-more"))
    # Nothing was dropped to make room, and replacing one still works.
    assert disk.data is not None
    assert len(disk.data["snapshots"]) == MAX_SNAPSHOTS
    await storage.async_save_snapshot(snapshot("s0", "Replaced"))
    assert disk.data["snapshots"][-1]["name"] == "Replaced"
    await storage.async_delete_snapshot("s7")
    await storage.async_save_snapshot(snapshot("one-more"))
    assert disk.data["snapshots"][0]["id"] == "one-more"


async def test_closing_waits_for_a_save(storage: RealmStorage, disk: FakeDisk) -> None:
    """A reload in the middle of a save must not read the file before it lands."""
    disk.gate.clear()
    save = asyncio.create_task(storage.async_save_dashboard(dashboard(), 0, "desk"))
    await asyncio.sleep(0)
    close = asyncio.create_task(storage.async_close())
    late = asyncio.create_task(storage.async_save_dashboard(dashboard(), 0, "desk"))
    await asyncio.sleep(0)
    assert not close.done()
    disk.gate.set()
    assert await save == 1
    await close
    with refused("unknown_command"):
        await late
    await storage.async_load()
    assert storage.current_events()[0]["revision"] == 1
