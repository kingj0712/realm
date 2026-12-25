"""Documents to save, and a device to save them from."""

from collections.abc import Callable, Coroutine
from typing import Any

type Json = dict[str, Any]
type Connect = Callable[..., Coroutine[Any, Any, Device]]


def dashboard(name: str = "Home", **extra: Any) -> Json:
    """Return a small dashboard. The tile type is one the server has never heard of."""
    tile = {"id": "t1", "type": "hologram", "x": 0, "y": 0, "w": 3, "h": 8}
    return {
        "version": 5,
        "tabs": [{"id": "a", "name": name, "items": [{**tile, "props": {}}]}],
        **extra,
    }


def snapshot(snapshot_id: str = "s1", name: str = "Before", **extra: Any) -> Json:
    """Return a snapshot of a small dashboard."""
    return {
        "id": snapshot_id,
        "name": name,
        "createdAt": "2026-12-24T10:00:00.000Z",
        "state": dashboard(),
        **extra,
    }


class Device:
    """A browser: one websocket connection, with its events and answers sorted out."""

    def __init__(self, socket: Any) -> None:
        self._socket = socket
        self._last_id = 0
        self._events: list[Json] = []

    async def call(self, command: str, **data: Any) -> Json:
        """Send a command and return its answer, keep the events that come before it."""
        self._last_id += 1
        await self._socket.send_json(
            {"id": self._last_id, "type": f"realm/{command}", **data}
        )
        while (msg := await self._socket.receive_json())["type"] == "event":
            self._events.append(msg["event"])
        assert msg["id"] == self._last_id
        return msg

    async def event(self) -> Json:
        """Return the next event."""
        if self._events:
            return self._events.pop(0)
        msg = await self._socket.receive_json()
        assert msg["type"] == "event"
        return msg["event"]

    async def subscribe(self) -> tuple[Json, Json]:
        """Subscribe and return the two messages that come at once."""
        assert (await self.call("subscribe"))["success"]
        return await self.event(), await self.event()

    async def save(
        self, document: Json, base_revision: int, client_id: str = "desk"
    ) -> Json:
        """Save a dashboard."""
        return await self.call(
            "dashboard/save",
            dashboard=document,
            base_revision=base_revision,
            client_id=client_id,
        )

    async def assert_quiet(self) -> None:
        """Check that no event is waiting.

        Events are sent in order, so one that was on its way arrives before the
        answer to this harmless command.
        """
        await self.call("nonsense")
        assert self._events == []


def error_code(answer: Json) -> str:
    """Return the code of a refused command."""
    assert not answer["success"]
    return answer["error"]["code"]
