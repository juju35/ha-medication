# ha-medication

<!-- ha-marketplace:exclude-start -->
[![Marketplace](https://img.shields.io/badge/Marketplace-Custom-41BDF5.svg)](https://www.home-assistant.io/integrations/marketplace/)
[![HACS Validation](https://github.com/juju35/ha-medication/actions/workflows/hacs.yml/badge.svg)](https://github.com/juju35/ha-medication/actions/workflows/hacs.yml)
[![Validate](https://github.com/juju35/ha-medication/actions/workflows/validate.yml/badge.svg)](https://github.com/juju35/ha-medication/actions/workflows/validate.yml)
[![Lint](https://github.com/juju35/ha-medication/actions/workflows/lint.yml/badge.svg)](https://github.com/juju35/ha-medication/actions/workflows/lint.yml)
[![Release](https://img.shields.io/github/v/release/juju35/ha-medication)](https://github.com/juju35/ha-medication/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/juju35/ha-medication/blob/main/LICENSE)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/julienstep9)
<!-- ha-marketplace:exclude-end -->

<p align="center"><img src="https://raw.githubusercontent.com/juju35/ha-medication/main/custom_components/medication/brand/icon.png" alt="Medication" width="120"></p>

<p align="center">💛 <b>Free and open source.</b> Support my work with a coffee or a <a href="https://github.com/juju35/ha-medication">star on GitHub ⭐</a><br>
<a href="https://buymeacoffee.com/julienstep9"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me a Coffee" height="36"></a></p>

Home Assistant integration that follows the **medicines of the family and the pets**: what is due, taken, skipped or missed, and how long each stock lasts, with Lovelace cards included: the next dose and its *Taken* button, the week as a pillbox, what is left to check.

[![Open your Home Assistant instance and open a repository inside the Marketplace.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=juju35&repository=ha-medication&category=integration)

| Card | Type | What it shows |
|---|---|---|
| [Medication](#card) | `custom:medication-card` | The next dose with its *Taken* button, the week as a pillbox, the missed doses to check, the stock about to run out; folded: every stock and the last 30 days. A ring per person when several are followed. |
| [Medication mini](#mini-card) | `custom:medication-mini-card` | The header and the dose to take with its button, or the day in figures, with a zoom to the full card. |

| Next dose | A compartment opened |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-due.png" alt="Next dose" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-cell.png" alt="A compartment opened" width="380"> |

> [!IMPORTANT]
> Medication reminds and records. It is not a medical device: it does not check doses, interactions or the prescription, and it must not be the only safeguard of a vital treatment.

## Features

- One entry per **person or pet**, one medicine at a time under it: its form, dose, times, days of the week, note (*with the meal*), first and last day, and a pause
- A dose is **due** at its time, **missed** after a delay you choose (60 minutes by default), **taken** or **skipped** when someone says so; every dose can be undone or corrected afterwards
- **Kept across restarts**: the doses of the time Home Assistant was stopped are caught up, and a dose is never counted twice when two people tap at once
- **Stock**: counted down at each dose, with the days left and the date it runs out worked out from the schedule, an alert before that, and a box added with one tap
- **Entities** per person: status of the day, next dose, taken today, share taken over 30 days; per medicine: a *taken* button, its stock and its days left
- **Events** for your reminders: `medication_due`, `medication_missed`, `medication_low_stock`; actions `medication.take`, `skip`, `undo` and `refill`
- `custom:medication-card` card, **shipped with the integration** and loaded automatically: the next dose with its *Taken* button, the **week as a pillbox** (a tap on a compartment shows its doses, to undo or correct), the missed doses **to check**, the stock about to run out, then the stock and the last 30 days, folded
- With several people, a ring each shows their day; a tap chooses whose week is shown
- `custom:medication-mini-card` compact card: the dose to take with its button, or the day in figures, with a zoom to the full card
- **Names hidden** (`show_names: false`) for a screen everyone sees: *Reminder*, without the medicines
- **Illustrated header**: a bathroom shelf over the week's pillbox, its lids open as the doses are taken; night with a dark theme
- **Local**: nothing leaves Home Assistant; the diagnostics carry no name of a person or a medicine
- English, French, German, Spanish, Serbian (Cyrillic and Latin), Italian, Dutch, Portuguese, Polish, Romanian, Danish, Swedish, Bulgarian, Russian, Ukrainian, Hungarian, Slovak, Czech, Slovenian, Latvian and Greek

## Prerequisites

- Home Assistant 2025.4 or later
- For the button *To the shopping list*: a to-do list (`shopping_list` in the card's config)

<!-- ha-marketplace:exclude-start -->
## Installation

### Via the Marketplace (recommended)

Click the button below to add the repository directly:

[![Add to the Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=juju35&repository=ha-medication&category=integration)

Then click **Install** and restart Home Assistant.

Or manually:

1. Open **Settings → Marketplace → Add from link** (top right; this needs a GitHub account connected)
2. Add `https://github.com/juju35/ha-medication` — Type: **Integration**
3. Open **Medication** and click **Install**
4. Restart Home Assistant

The cards are **part of the integration**: at startup they are added to the dashboard resources (`/medication_static/medication-card.js`, module). After an install or an update, restart Home Assistant and refresh the browser (clear the companion app cache if needed).

If your dashboards are in YAML mode, the cards are loaded on every page without going through the resources.

### Manual

1. Download `medication.zip` from the [latest release](https://github.com/juju35/ha-medication/releases/latest) (the repository alone does not hold the built cards)
2. Unzip it into `/config/custom_components/medication/`
3. Restart Home Assistant
<!-- ha-marketplace:exclude-end -->

## Configuration

### Integration

[![Add integration](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=medication)

1. **Settings → Devices & services → Add integration → Medication**: the name, a person or a pet, and after how long a dose counts as missed. Add one entry per person. **Only for** keeps a person to the users you choose, besides the administrators: the others do not see them in the cards and cannot record their doses. The entities themselves stay visible to every user, as Home Assistant has no right per entity in its interface.
2. On the integration's page, **Add a medicine** under the person.

| Field | Description |
|---|---|
| Medicine, form, dose | As they read on the card: *Vitamin D*, capsule, *1 capsule* |
| Times | One per line, `08:00` |
| Days | The days of the week it is taken |
| Note | Shown with the dose: *with the meal* |
| First day, last day | For a treatment that ends; both optional |
| Used from the stock each time | `1`, `0.5` for half a tablet… |
| Quantity in a box | What *Add a box* adds |
| Low stock under (days) | When to warn, 10 days by default |
| Quantity in stock now | Leave it empty not to follow the stock |

A medicine is changed or **paused** from its menu on the same page. A change of schedule starts from now: nothing is missed for the hours before it.

### Card

Add the **Medication** card from the card picker: every option is in the visual editor. In YAML:

```yaml
# Everyone
type: custom:medication-card

# One person, with the shopping list
type: custom:medication-card
person: Alex
shopping_list: todo.shopping_list

# On the screen of the entrance, without the names
type: custom:medication-mini-card
show_names: false
```

| Option | Type | Default | Description |
|---|---|---|---|
| `person` | string or list | everyone | Both: a name, or a list of names in YAML |
| `shopping_list` | string | | Both: the to-do list a medicine running low can be sent to |
| `title` | string | Medication (translated) | Both: title of the card |
| `show_title` | boolean | `true` | Both: show the title |
| `show_subtitle` | boolean | `true` | Both: the next dose under the title |
| `show_names` | boolean | `true` | Both: `false` hides the names, doses and notes of the medicines |
| `show_week` | boolean | `true` | Both: the pillbox |
| `show_stock` | boolean | `true` | Both: the stock |
| `show_history` | boolean | `true` | Both: the last 30 days |
| `navigation_path` | string | | Both: a tap on the header opens this dashboard path |
| `illustration` | boolean | `true` | Both: the illustrated header |
| `illustration_theme` | string | `auto` | Both: `auto` (Home Assistant's theme), `day` or `night` |
| `animations` | boolean | `true` | Both: the ring of today's compartment. `false` stops everything that moves in this card, its transitions too |
| `zoom` | boolean | `true` | Mini card: the zoom button |
| `language` | string | Home Assistant's | Both: force a language of the card |

### Entities

One device per person. The names below are for *Alex* and *Vitamin D*, in English; the ids follow the language of Home Assistant.

| Entity | What it gives | Attributes |
|---|---|---|
| `sensor.alex_status` | The day in one word: `missed`, `due`, `upcoming`, `done` or `nothing` |  |
| `sensor.alex_next_dose` | When the next dose is planned (the one due now first) | `medicine`, `dose`, `note` |
| `sensor.alex_taken_today` | Doses taken today | `total` |
| `sensor.alex_taken_over_30_days` | Share of the doses taken (%) |  |
| `button.alex_vitamin_d_taken` | Records the dose to take now |  |
| `number.alex_vitamin_d_stock` | What is left, to correct after counting it |  |
| `sensor.alex_vitamin_d_days_left` | How many days the stock covers | `until` |

### Diagnostics

**Settings → Devices & services → Medication → ⋮ → Download diagnostics** gives the schedule, the statuses and the counts. The names of the people and the medicines, the doses and the notes are left out: the file can be attached to an issue.

## Reminders

The integration fires events and leaves the notifications to you: a reminder with a *Taken* button on the phone.

```yaml
automation:
  - alias: Medicine reminder
    triggers:
      - trigger: event
        event_type: medication_due
    actions:
      - action: notify.mobile_app_phone
        data:
          title: "{{ trigger.event.data.person }}"
          message: "{{ trigger.event.data.medicine }}, {{ trigger.event.data.dose }}"
          data:
            tag: "medication-{{ trigger.event.data.medicine_id }}"
            actions:
              - action: "MEDICATION_TAKEN|{{ trigger.event.data.medicine_id }}|{{ trigger.event.data.date }}|{{ trigger.event.data.time }}"
                title: Taken

  - alias: Medicine taken from the phone
    triggers:
      - trigger: event
        event_type: mobile_app_notification_action
    conditions:
      - "{{ trigger.event.data.action.startswith('MEDICATION_TAKEN|') }}"
    actions:
      - variables:
          dose: "{{ trigger.event.data.action.split('|') }}"
      - action: medication.take
        data:
          medicine: "{{ dose[1] }}"
          date: "{{ dose[2] }}"
          time: "{{ dose[3] }}"
```

| Event | When | Data |
|---|---|---|
| `medication_due` | A dose is to take now | `person`, `medicine`, `medicine_id`, `dose`, `note`, `date`, `time` |
| `medication_missed` | Its delay is over | The same |
| `medication_low_stock` | A stock goes under its limit, once until it is filled up | `person`, `medicine`, `medicine_id`, `stock`, `days_left`, `until` |

## Actions

```yaml
# The dose to take now
action: medication.take
data:
  medicine: Vitamin D
  person: Alex            # only when several people have it

# A given dose, taken at another time
action: medication.take
data:
  medicine: Vitamin D
  date: "2026-12-22"
  time: "08:00"
  taken_at: "2026-12-22 07:50:00"

# Skipped on purpose, undone, a box added
action: medication.skip      # or medication.undo
data:
  medicine: Vitamin D

action: medication.refill
data:
  medicine: Vitamin D
  quantity: 60            # the quantity in a box when left out
```

| Field | Actions | Description |
|---|---|---|
| `medicine` | all, required | Its name (or its id, as the events give it) |
| `person` | all | Only needed when several people have a medicine of that name |
| `date`, `time` | `take`, `skip`, `undo` | The planned day (today by default) and time of the dose |
| `taken_at` | `take` | When it was really taken, now by default; on a dose already taken, corrects its time |
| `quantity` | `refill` | What is added, the quantity in a box by default |

Without a time, `take` and `skip` record the dose due now, else one missed today, else the next one when it is less than an hour away, so that a second tap never records tonight's dose.

## Screenshots

| Next dose | Missed | All taken |
|---|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-due.png" alt="Next dose" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-missed.png" alt="Missed" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-done.png" alt="All taken" width="380"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-due-dark.png" alt="Next dose, dark" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-missed-dark.png" alt="Missed, dark" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-done-dark.png" alt="All taken, dark" width="380"> |

| A compartment | Stock | Last 30 days |
|---|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-cell.png" alt="A compartment" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-stock.png" alt="Stock" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-history.png" alt="Last 30 days" width="380"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-cell-dark.png" alt="A compartment, dark" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-stock-dark.png" alt="Stock, dark" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-history-dark.png" alt="Last 30 days, dark" width="380"> |

| Names hidden | Narrow |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-masked.png" alt="Names hidden" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-narrow.png" alt="Narrow" width="300"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-masked-dark.png" alt="Names hidden, dark" width="380"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-narrow-dark.png" alt="Narrow, dark" width="300"> |

### Mini card

| Next dose | Missed |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-due.png" alt="Next dose" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-missed.png" alt="Missed" width="320"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-due-dark.png" alt="Next dose, dark" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-missed-dark.png" alt="Missed, dark" width="320"> |

| All taken | Zoomed in |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-done.png" alt="All taken" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-zoom.png" alt="Zoomed in" width="320"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-done-dark.png" alt="All taken, dark" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-mini-zoom-dark.png" alt="Zoomed in, dark" width="320"> |

### Animations

While a dose is due, today's compartment rings on the illustrated pillbox (still with `animations: false`, or when the system asks for reduced motion). Nothing moves otherwise.

| A dose is due |
|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-ring.gif" alt="A dose is due" width="400"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-medication/main/screenshots/medication-ring-dark.gif" alt="A dose is due, dark" width="400"> |

## How it works

- **Status**: later, due from its time, missed after the delay; a recorded dose keeps its status even if the schedule changes afterwards
- **Days left**: the stock goes through the coming days of the schedule, whole doses only; past a year, or when the treatment ends first, the stock is *not running out*
- **Taken over 30 days**: the doses taken out of those recorded; a dose skipped on purpose counts as not taken
- **After a stop** of Home Assistant, the doses in between are reported missed; after more than a week, they are left out rather than all reported
- **Storage**: one private file per person in `.storage`, the doses of the last 90 days; deleting the entry deletes it
- **Who sees it**: every user of this Home Assistant can read the card's data, like any entity; hide the names on a shared screen with `show_names: false`

To debug:

```yaml
logger:
  logs:
    custom_components.medication: debug
```

## Development

The cards' source is split into ES modules under `src/medication-card/` (entry `src/medication-card/index.js`). `npm run build` assembles them into `custom_components/medication/frontend/medication-card.js`, which is not committed: build it before the tests, the screenshots and the release (modules share one scope once assembled, so top-level names stay unique; a new module must be listed in `index.js`).

```bash
npm ci && npm run build
pip install -r requirements_test.txt && pytest
node --test test/*.test.mjs
npm run screenshots   # the stills and the GIF, light and dark (needs ffmpeg), into screenshots/
```

Python tests live in `tests/` (pytest); the cards' JavaScript tests live in `test/`. The screenshots are rendered by the **Screenshots** workflow on each pull request and committed to its branch by the screenshots bot.

### Releasing

1. Bump the version in `custom_components/medication/manifest.json`, `VERSION` in `custom_components/medication/const.py` and `MEDICATION_CARD_VERSION` in `src/medication-card/core.js`
2. Add a `## <version> - <date>` section at the top of [CHANGELOG.md](https://github.com/juju35/ha-medication/blob/main/CHANGELOG.md)
3. Merge to `main`, then run the **Release** workflow by hand (`gh workflow run release.yml`): it creates the tag and the GitHub release with the changelog sections as notes

## Translations

The integration and the cards follow the language of Home Assistant (the cards' `language` option can force another one). Currently supported:

| Language | Code |
|---|---|
| English | `en` |
| Français | `fr` |
| Deutsch | `de` |
| Español | `es` |
| Српски | `sr` |
| Srpski (latinica) | `sr-Latn` |
| Italiano | `it` |
| Nederlands | `nl` |
| Português (Portugal) | `pt` |
| Polski | `pl` |
| Română | `ro` |
| Dansk | `da` |
| Svenska | `sv` |
| Български | `bg` |
| Русский | `ru` |
| Українська | `uk` |
| Magyar | `hu` |
| Slovenčina | `sk` |
| Čeština | `cs` |
| Slovenščina | `sl` |
| Latviešu | `lv` |
| Ελληνικά | `el` |

Brazilian Portuguese (`pt-BR`): the integration has its own texts; the cards use the European Portuguese ones.

Contributions for additional languages are welcome!

## License

[MIT](https://github.com/juju35/ha-medication/blob/main/LICENSE)

## Support

If you find this project useful, you can support its development:

<a href="https://buymeacoffee.com/julienstep9"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me a Coffee" height="50"></a>
