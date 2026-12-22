# Medication Integration — Agent Context

## Purpose
Follows the medicines of each person or pet: doses due, taken, skipped or missed, and the stock. Local only, no
dependency. Ships its own Lovelace cards, served by the integration.

## Architecture

```
custom_components/medication/
├── __init__.py        # Setup; serves the cards, reloads on a change, removes the entities of removed medicines
├── schedule.py        # Pure functions: Medicine, its slots, when a stock runs out
├── manager.py         # MedicationManager (entry.runtime_data): statuses, stock, storage, events, the minute tick
├── entity.py          # Base entity: one device per person
├── sensor.py / number.py / button.py
├── services.py        # take, skip, undo, refill: find the medicine by name or id
├── websocket.py       # medication/subscribe: everyone's week, sent again when it changes
├── config_flow.py     # A person = a config entry; a medicine = a config subentry (« medicine »)
├── diagnostics.py     # Statuses and counts, no name
├── const.py           # Constants, VERSION
└── frontend/medication-card.js   # Assembled from src/medication-card/, not committed
```

## Rules
- These are health data: no name of a person, a medicine or a note in the log or the diagnostics.
- A dose's key is `<subentry id>|<date>|<HH:MM>`; it never changes once recorded, whatever the schedule becomes.
- Taking a dose twice must never cost the stock twice; every record gives back what it used when undone.
- Without a time, an action never picks a dose more than an hour away.
- `since` (per medicine) bounds what is expected: moved to now by a new schedule and after a stop of over a week.
- The integration gives no medical advice and checks no dose: keep the texts that way.

## Release
The version is in `manifest.json`, `const.py` and `MEDICATION_CARD_VERSION`; see `CLAUDE.md`.
