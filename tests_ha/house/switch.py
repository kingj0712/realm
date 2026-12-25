"""A plug that cannot be reached."""

from homeassistant.components.switch import SwitchEntity
from homeassistant.exceptions import HomeAssistantError


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    """Set up the plug."""
    async_add_entities([StubbornPlug()])


class StubbornPlug(SwitchEntity):
    """Off, and it stays off."""

    _attr_should_poll = False
    _attr_name = "Stubborn plug"
    _attr_unique_id = "stubborn_plug"
    _attr_is_on = False

    async def async_turn_on(self, **kwargs):
        """Refuse."""
        raise HomeAssistantError("The plug is out of reach")

    async def async_turn_off(self, **kwargs):
        """Refuse."""
        raise HomeAssistantError("The plug is out of reach")
