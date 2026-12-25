# Dashboard storage in Home Assistant

Today a dashboard lives in one browser's localStorage. Every device has its own copy, and
clearing the browser loses it. This is the contract for moving it into Home Assistant, so
the desktop, the wall tablet, the phone and the TV all show one dashboard, and Home
Assistant's own backups include it.

Two halves, built against this file:

- `custom_components/realm/` (Python): stores the document, announces changes, serves the panel.
- `src/state/` (TypeScript): keeps the store in step with it.

## Rules

1. **Never lose a dashboard.** Nothing overwrites a document without either the revision it was
   based on, or a snapshot of what it replaces. An old local dashboard is never deleted.
2. **Realm works without the integration.** No integration, an old one, or `npm run dev`: it saves
   in the browser, exactly as it does now, and says nothing about it.
3. **Which tab is open belongs to the device.** The wall tablet stays on its tab when someone
   switches tabs at a desk. The open tab is never sent to Home Assistant.
4. **Only administrators change the dashboard.** Same rule as Home Assistant's own dashboards. The
   server enforces it. The panel does not offer editing to anyone else.
5. **No flash.** A reload never shows the start page, or this browser's dashboard from before the
   move, for a moment first. What it may show for a moment is the last known shared one.

## Websocket commands

All under `realm/`. Errors use Home Assistant's normal error shape, `{ code, message }`.

Every command answers `unknown_command` when Realm is not installed, still starting, disabled or
removed. The first of those is Home Assistant's own answer, the others are made to look the same,
so the panel has one case to handle.

### `realm/subscribe`

Any signed-in user. Sends the current state at once, both messages below. After that, each change
sends the one it is about. After a dropped link the panel subscribes again, so a device that was
offline is brought up to date by the same message. That is why there is no separate "get".

The panel does that itself, with `resubscribe: false`. The frontend's connection would do it too, but
only once, and it says nothing when that is refused. After a restart of Home Assistant the link is
often back before Realm is set up, so the one attempt gets `unknown_command` and the device would
never hear of a change again. The panel tries whenever the connection is ready, again when
`hass.config.components` starts to name `realm`, and otherwise after a growing pause.

```jsonc
{ "type": "dashboard", "revision": 12, "dashboard": { ... } | null, "can_edit": true, "origin": "k3f9..." | null }
{ "type": "snapshots", "snapshots": [{ "id": "...", "name": "...", "createdAt": "...", "state": { ... } }] }
```

`revision` is 0 and `dashboard` is null until something is saved. `can_edit` is about the user on
this connection. `origin` is the `client_id` of the save that caused the event, null on the
first message, so a device can tell its own echo from someone else's edit. The echo comes before
the answer to the save. Reloading the integration sends both messages again on the subscriptions
that are open, as if they were new.

A revision says which document a save was based on, nothing more. After a backup is restored the
same number can belong to another document, so the first message is always taken as it is, also when
its revision is the one the device already has.

### `realm/dashboard/save`

Administrators. `{ dashboard, base_revision, client_id }`, answers `{ revision }`.

The answer comes after the document is on disk. Error codes:

| code             | when                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `conflict`       | `base_revision` is not the current revision. Nothing is written.                           |
| `outdated`       | The document's `version` is older than the stored one (a stale bundle on a tablet)         |
| `invalid_format` | Not a dashboard: no version number, no tabs, a tab without an id, a name or an item list   |
| `too_large`      | Over 2 MB as JSON: 2,097,152 bytes of UTF-8, the way `JSON.stringify` writes it            |
| `write_failed`   | The file could not be written (disk full, shutting down). Nothing changed, try again later |
| `unauthorized`   | Not an administrator                                                                       |

`outdated` goes before `conflict`: a stale bundle is usually behind on both, and cannot keep
"mine" anyway.

The answer to a save can get lost with the link. Sending the same document again, with the same
old base, answers the current revision instead of `conflict` as long as it is the one that is
stored. A device is never in conflict with itself.

The panel checks the size before it sends. Home Assistant closes the connection on a message over
4 MB, so that one never gets as far as `too_large`. It does the same with a message its JSON parser
refuses, and half an emoji is enough for that, so the panel sends U+FFFD in its place. For whatever
else makes it hang up: when the link drops with a save under way twice in a row, the next one waits,
longer each time, and after seven it counts as refused.

The server checks the envelope only. Tiles are the panel's business: a tile type the server
has never heard of is not an error.

### `realm/snapshots/save`, `realm/snapshots/rename`, `realm/snapshots/delete`

Administrators. `{ snapshot }`, `{ snapshot_id, name }`, `{ snapshot_id }`, each answers null. (Not
`id`: every websocket message has an `id` of its own.) One snapshot at a time, so two devices
adding one each both keep theirs. At most 50; the 51st is refused with `too_many`, never by
dropping an old one. A new one goes on top. Saving an id that exists replaces it, in its place.

The other codes: `not_found` for an id that is not there (someone else deleted it), and
`invalid_format`, `too_large`, `write_failed` and `unauthorized` as above, with the snapshot's `state`
as the dashboard. An older `version` is fine in a snapshot.

## In the panel

- **Edits** are sent about a second after the last one, and at once when edit mode ends or the page
  is hidden. One save is in flight at a time; edits made meanwhile go in the next.
- **Someone else's change** appears by itself when this device has nothing unsaved and is not being
  edited. While editing, a quiet notice offers it instead. It is not an undo step, and the undo
  steps from before it are gone: undoing past it would quietly take it out again for everyone.
- **A conflict** asks: use theirs, or keep mine. Whichever loses is kept as a snapshot, before
  anything is replaced. While someone is editing, the question waits behind a button in a notice;
  it asks by itself after Done. A version that comes in during the answer gets its own question.
  The question says what is different: tabs, sections that went to another tab, panes, the order on a
  phone and alarms, against the version both started from. A side is never without a line, and where
  both say the same the amount tells them apart.
- **Two versions in which only the ids are different** (two people pressed Create on the same house)
  are one dashboard: nobody is asked. Theirs is taken once nobody is editing, with the tab of the same
  name open. The next edit before that makes it a question.
- **A version with the content this device started from** is still a question when something is unsaved
  here. Somebody may have taken out what this device saved without ever hearing that it had arrived.
- **Reset, Import and restoring a snapshot** are ordinary edits, so on a shared dashboard they reach
  every device. All three ask first, in the same words, keep a snapshot of what was there ("Before
  reset", "Before import", "Before restore") and offer Undo in a toast, because a phone has no
  Ctrl+Z.
- **The snapshot "Before edit"** is made by the panel itself, with the first change after edit mode
  starts. The newest five are kept. It is known by its id (`before-edit-...`), so one that somebody
  gave the same name is theirs and stays, and so does an automatic one that got another name. The
  oldest goes before the new one is sent, or with 50 in the list the new one would be refused. Nobody
  asked for it, so nothing is said when any of that fails.
- **Offline** edits stay on the device, survive a reload, and are sent when the link is back. When the
  browser's storage is full or blocked they are only in memory. The panel says so, and the browser
  asks before it closes the page.
- **After Done** a slim bar says when the last changes are still not saved, and why. Edit mode is over
  by then, and with it the toolbar that says it otherwise.
- **The first save.** With nothing stored yet and a dashboard already in this browser, the panel
  offers to move it (one button). Until Home Assistant has it the browser copy stays in use, also
  after the button: a move waits for the connection, survives a reload, and when it is refused the
  panel says why and offers it again. A new install with
  only the default dashboard is not asked: its first edit is simply saved. "Only the default" means
  exactly a default some version of Realm has shipped (`SHIPPED_DEFAULTS` in
  `src/state/defaults.ts`). Anything else counts as somebody's own.
- **An older dashboard in another browser** is not touched. The Snapshots window lists it under
  "Only in this browser", where it can be restored. When the shared one takes its place on screen, a
  message says so and stays until somebody closes it. It opens the Snapshots window, or saves the old
  dashboard as a file for someone who is not an administrator. A dashboard that is being edited in
  the browser waits for a button or for Done, like any other change from somebody else, but it is
  called what it is: another dashboard, and not a change to this one.
- **The last known document** is cached per device, so a reload paints it straight away and the
  first `realm/subscribe` message corrects it.

### Where that needs more than one line

- **What is sent.** `version` and `tabs`, never `activeTabId`, also not in a snapshot.
- **During a restart** Home Assistant takes the panel off the page and shows a wait of its own until
  Realm is set up. Then it makes a new element. The store and the sync engine belong to the page and
  not to the element, so unsaved edits, the open tab and edit mode are all still there.
- **Nothing is sent on a guess.** After a dropped link, an error or no answer within 15 seconds,
  the panel first asks for the current state. Fingerprints of saves that were never answered are
  kept with the unsent edits, so a save that did arrive is recognized, also after a reload.
- **Without the integration** the browser's dashboard is painted without a round trip:
  `hass.config.components` already says that Realm is not there. When it turns up in that list later,
  the panel subscribes at once.
- **When Realm disappears from Home Assistant** on a device that has used it, the last known
  dashboard stays and edits wait on the device. It does not go back to `realm:layout:overview`,
  which is a dashboard from before the move.
- **When Home Assistant has lost the dashboard** (revision 0, but this device knows one), the panel
  offers to put it back, with the same button as the first save. It does not do so by itself. When
  somebody starts over on another device first, or an older backup comes back, this browser keeps a
  copy of the last known one before it is replaced. Without room for that, it is a conflict.
- **A snapshot that cannot be stored** (offline, 50 already, too large) is kept in this browser and
  listed under "Only in this browser". That goes for the losing side of a conflict too. If even that
  fails, the conflict stays open and nothing is replaced.
- **Losing the right to edit** half way leaves the edits on screen until Done. Then they become such
  a copy, a toast says so, and the shared dashboard is shown.
- **A document this build cannot read** (a higher `version`) is never written over. The screen keeps
  the last known one, view only, and says that it needs a reload.
- **A change to the document's shape** that an older bundle would drop on the way through has to
  raise `LAYOUT_VERSION`. That is the only thing that stops an old tablet from saving it away.

In localStorage: `realm:ha:dashboard` (last known), `realm:ha:unsent:<page>` (one per page, because
two windows on one device can both have some), `realm:ha:tab`, `realm:ha:copies`, `realm:ha:move` (the
button was pressed, and it has not arrived yet), `realm:ha:swapped` (whether the message about the
dashboard that was here before has been read). The keys from before, `realm:layout:overview` and
`realm:layout:snapshots`, are only read once Home Assistant has the dashboard.

A page that opens takes over the newest unsent edits by moving them to its own key. It never writes
to the key of another page, whose window may still be open, and removes it only while it still holds
exactly what was moved. Edits that window makes later get a slot of their own again.

## The integration

- Set up from the UI (Settings, Devices & services), one entry, no options.
- Serves the bundle itself from a URL that carries a hash of it, so an update reaches every browser
  without clearing a cache. It is read once, when Realm is set up or reloaded, and sent from memory:
  an update changes the file before the restart, and the old address must never give the new
  content, because a browser keeps that for a month. Any other `v` gets the bundle with `no-store`.
- Registers the `/realm` panel, unless `configuration.yaml` already does. Then it leaves that one
  alone, still stores the dashboard, and raises a repair that says which lines can go, and how the
  dashboard of one browser becomes everyone's. Should
  something that is not Realm be at `/realm`, the repair says that instead.
- Reloading the integration leaves the panel in the sidebar, and swaps its URL in one go when the
  bundle is another one. The moment a panel is gone, the frontend sends every screen that shows it
  to Home Assistant's own dashboard and leaves it there, which a tablet on a wall never recovers
  from. Only disabling or removing the integration takes the panel away.
- Removing the integration leaves the stored dashboard on disk. Adding it again finds it.
- Storage goes through Home Assistant's `Store`, in `.storage/realm`, so it is in every backup.
  `Store` logs a failed write and carries on, so every save is read back before it is answered.
- A file from a newer Realm, or one the disk will not give up, stops the setup: starting empty would
  write over it. A damaged file is set aside by `Store` (`.storage/realm.corrupt.*`, with a repair),
  and Realm starts at revision 0.
