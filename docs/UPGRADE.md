# Coming from 0.14.6

Your dashboard opens as it is. Nothing is written because of the update, and no pane changes its place or its settings by itself. A few things are different, and going back needs two steps.

## Before you update

Export the dashboard: Edit, Export. Keep the file. It opens in the old version and in the new one.

## What is different

- **Tanks.** With "How much a full one holds" filled in, the limits of a tank are percent, also when its sensor has gallons. They were compared with the gallons before, so "Warn below 25" is now 25 percent. Look at the limits of every tank that has a capacity and a sensor in gallons. For a sensor in percent nothing changes, and without a capacity the limits are about the number of the sensor, as before. Only the usual 25 and 10, for a tank nobody has given limits, count for percent alone.
- **Some buttons ask first.** Unlocking, opening a garage or a gate, and starting something ask by themselves. "Confirm before action" is now "Ask before it acts" under More, and a button that had it says Always.
- **Another device in a pane** brings its own name, icon, limits and action. The old ones belonged to the old device. Undo brings them back.
- **Panes that lay over each other** are moved apart when the dashboard is opened, which could happen after it was opened on a phone in 0.14.6. A message says so, and the page as it was is in Snapshots.
- **With the integration** the dashboard moves to Home Assistant when you press Save in Home Assistant, on the device whose dashboard you want to keep. After that every device shows that one.

## Going back to 0.14.6

It opens everything the new version has made. But:

1. **Export the dashboard in the new version first** (Edit, More, Export), and import that file in the old one. The old version does not look into Home Assistant. It shows what this browser had before the move. What is in Home Assistant stays there and is back when the new version is.
2. **Buttons for a garage, a gate or a lock act at once.** The old version does not ask by itself. Set "Ask before it acts" to Always in the new version before you export, or "Confirm before action" in the old one after the import. Until then one press opens the door.
3. **Do not open 0.14.6 on a phone.** It saves its narrow layout over the one for the desktop.
4. Lists with locks and covers show no warning there, and some panes say UNAVAIL or "no data". That is only how they are drawn.
