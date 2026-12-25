"""The websocket commands of docs/design/dashboard-storage.md.

A thin layer: who may call what, and turning a refusal into an error message.
The rules are in storage.py.
"""

from collections.abc import Awaitable, Callable
from functools import wraps
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.components.websocket_api import ActiveConnection
from homeassistant.core import HomeAssistant, callback
from homeassistant.util.hass_dict import HassKey

from .const import DOMAIN, ERR_NOT_LOADED
from .storage import Json, RealmStorage, StorageError

# In hass.data and not on the config entry: subscriptions outlive a reload.
DATA_STORAGE: HassKey[RealmStorage] = HassKey(DOMAIN)

type Handler = Callable[[HomeAssistant, ActiveConnection, Json], Awaitable[Any]]


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    """Register the commands. Home Assistant has no way to take them back."""
    for command in (
        ws_subscribe,
        ws_dashboard_save,
        ws_snapshot_save,
        ws_snapshot_rename,
        ws_snapshot_delete,
    ):
        websocket_api.async_register_command(hass, command)


def _answer(handler: Handler) -> Handler:
    """Send what the handler returns, or the reason it was refused."""

    @wraps(handler)
    async def with_answer(
        hass: HomeAssistant, connection: ActiveConnection, msg: Json
    ) -> None:
        try:
            result = await handler(hass, connection, msg)
        except StorageError as err:
            connection.send_error(msg["id"], err.code, str(err))
        else:
            connection.send_result(msg["id"], result)

    return with_answer


@websocket_api.websocket_command({vol.Required("type"): "realm/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: ActiveConnection, msg: Json) -> None:
    """Send the current state, and everything that changes after it."""
    storage = hass.data[DATA_STORAGE]
    if not storage.loaded:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Realm is not set up")
        return

    @callback
    def forward(event: Json) -> None:
        if event["type"] == "dashboard":
            # Looked up every time: somebody can be made an administrator while
            # their tablet stays connected.
            event = {**event, "can_edit": connection.user.is_admin}
        connection.send_event(msg["id"], event)

    connection.subscriptions[msg["id"]] = storage.listen(forward)
    connection.send_result(msg["id"])
    for event in storage.current_events():
        forward(event)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "realm/dashboard/save",
        vol.Required("dashboard"): dict,
        vol.Required("base_revision"): int,
        vol.Required("client_id"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_answer
async def ws_dashboard_save(
    hass: HomeAssistant, connection: ActiveConnection, msg: Json
) -> Json:
    """Store the dashboard."""
    revision = await hass.data[DATA_STORAGE].async_save_dashboard(
        msg["dashboard"], msg["base_revision"], msg["client_id"]
    )
    return {"revision": revision}


@websocket_api.websocket_command(
    {vol.Required("type"): "realm/snapshots/save", vol.Required("snapshot"): dict}
)
@websocket_api.require_admin
@websocket_api.async_response
@_answer
async def ws_snapshot_save(
    hass: HomeAssistant, connection: ActiveConnection, msg: Json
) -> None:
    """Add or replace one snapshot."""
    await hass.data[DATA_STORAGE].async_save_snapshot(msg["snapshot"])


# The snapshot's own id travels as snapshot_id: "id" is taken, every websocket
# message has one.
@websocket_api.websocket_command(
    {
        vol.Required("type"): "realm/snapshots/rename",
        vol.Required("snapshot_id"): str,
        vol.Required("name"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_answer
async def ws_snapshot_rename(
    hass: HomeAssistant, connection: ActiveConnection, msg: Json
) -> None:
    """Rename one snapshot."""
    await hass.data[DATA_STORAGE].async_rename_snapshot(msg["snapshot_id"], msg["name"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "realm/snapshots/delete",
        vol.Required("snapshot_id"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_answer
async def ws_snapshot_delete(
    hass: HomeAssistant, connection: ActiveConnection, msg: Json
) -> None:
    """Delete one snapshot."""
    await hass.data[DATA_STORAGE].async_delete_snapshot(msg["snapshot_id"])
