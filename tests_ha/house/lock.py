"""A lock that asks for a code, and knows when it is the wrong one."""

from homeassistant.components.lock import LockEntity
from homeassistant.exceptions import ServiceValidationError


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    """Set up the lock."""
    async_add_entities([GunSafe()])


class GunSafe(LockEntity):
    """Opens with 4321. Locking it takes the code as well."""

    _attr_should_poll = False
    _attr_name = "Gun safe"
    _attr_unique_id = "gun_safe"
    _attr_code_format = r"^\d{4}$"
    _attr_is_locked = True

    def _check(self, code):
        if code != "4321":
            raise ServiceValidationError("Wrong code")

    async def async_lock(self, code=None, **kwargs):
        """Lock it."""
        self._check(code)
        self._attr_is_locked = True
        self.async_write_ha_state()

    async def async_unlock(self, code=None, **kwargs):
        """Unlock it."""
        self._check(code)
        self._attr_is_locked = False
        self.async_write_ha_state()
