"""A list whose service is down, and one that nobody can change from here."""

from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntity,
    TodoListEntityFeature,
)
from homeassistant.exceptions import HomeAssistantError


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    """Set up the lists."""
    async_add_entities(
        [
            House(
                "Refusing list", TodoListEntityFeature.UPDATE_TODO_ITEM, "Milk", "Eggs"
            ),
            House("Council pickups", TodoListEntityFeature(0), "Paper", "Glass"),
        ]
    )


class House(TodoListEntity):
    """A few open tasks."""

    _attr_should_poll = False

    def __init__(self, name, features, *tasks):
        """Make the list."""
        self._attr_name = name
        self._attr_unique_id = name
        self._attr_supported_features = features
        self._attr_todo_items = [
            TodoItem(summary=task, uid=task, status=TodoItemStatus.NEEDS_ACTION)
            for task in tasks
        ]

    async def async_update_todo_item(self, item):
        """Refuse."""
        raise HomeAssistantError("The service is not reachable")
