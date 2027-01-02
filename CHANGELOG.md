# Changelog

## 1.1.4 - 2027-01-02

### Fixes
- On the days the clock changes, a dose is due and missed after the right number of minutes

## 1.1.3 - 2027-01-01

### Fixes
- **`animations: false`** stops everything that moves in the card: its transitions too, and what still moved outside the illustrated header. Its states and its buttons stay.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.
- The card shows faster the first time after an update, away from home above all: Home Assistant now sends the files of the integration compressed, 30 KB instead of 110 KB

## 1.1.2 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card is drawn again.
- On the mini card, the status pill is placed with the zoom button counted in: it no longer changes place after a drawing.
- When a value changes, the card is updated in place instead of being written again: hover, focus, scroll and animations are kept.

## 1.1.1 - 2026-12-26

### Fixes
- The dashboard no longer jumps back up when the card is drawn again.
- The keyboard focus stays on its button when the card is drawn again.

## 1.1.0 - 2026-12-24

### Features
- **Only for**, in a person's settings: the users who may see and record their doses in the cards and with the actions, buttons and stock, besides the administrators. Empty, as before the update: everyone.

## 1.0.0 - 2026-12-22

### Features
- **Medication integration**: the medicines of each person or pet, with their times, days, note, treatment dates and a pause. Doses are due, taken, skipped or missed, and kept across restarts.
- **Stock**: counted down at each dose, days left and end date from the schedule, low stock reported once.
- **Entities** per person (status, next dose, taken today, share over 30 days) and per medicine (*taken* button, stock, days left); events `medication_due`, `medication_missed` and `medication_low_stock`; actions `take`, `skip`, `undo` and `refill`.
- **Medication Card** (`custom:medication-card`): the next dose with its *Taken* button, the **week as a pillbox** whose compartments open to undo or correct a dose, the missed doses to check, the stock about to run out; rings for several people.
- **Medication Mini Card** (`custom:medication-mini-card`): the dose to take or the day in figures, with a zoom to the full card.
- **Names hidden** with `show_names: false`, for a screen everyone sees.
- **Illustrated header**: a bathroom shelf over the week's pillbox; night with a dark theme.
- 22 languages, visual editor for both cards, diagnostics without any name.
