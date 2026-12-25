"""Names and limits shared by the Realm integration.

docs/design/dashboard-storage.md is the contract for everything that shows on
the wire: command names, error codes, limits. Change it there first.
"""

from typing import Final

DOMAIN: Final = "realm"

# The sidebar entry. The same values as the panel_custom block in the README, so
# somebody who moves over from YAML sees no difference.
PANEL_URL: Final = "realm"
PANEL_ELEMENT: Final = "realm-panel"
PANEL_TITLE: Final = "Realm"
PANEL_ICON: Final = "mdi:chess-rook"

# Not under /realm: that path belongs to the panel, and the frontend answers
# everything below it with its index page.
BUNDLE_URL: Final = "/realm_static/realm.js"

STORAGE_KEY: Final = "realm"
STORAGE_VERSION: Final = 1

# Bytes of compact JSON, the size JSON.stringify gives in the panel.
MAX_DOCUMENT_BYTES: Final = 2 * 1024 * 1024
MAX_SNAPSHOTS: Final = 50

ERR_CONFLICT: Final = "conflict"
ERR_OUTDATED: Final = "outdated"
ERR_INVALID_FORMAT: Final = "invalid_format"
ERR_TOO_LARGE: Final = "too_large"
ERR_TOO_MANY: Final = "too_many"
ERR_NOT_FOUND: Final = "not_found"
ERR_WRITE_FAILED: Final = "write_failed"
# What Home Assistant itself answers when Realm is not installed. Used while the
# entry is not loaded as well, so the panel has one case to handle and not two.
ERR_NOT_LOADED: Final = "unknown_command"

ISSUE_PANEL: Final = "panel"
