"""Constants for the Medication integration."""

from __future__ import annotations

from datetime import timedelta
from typing import Final

DOMAIN: Final = "medication"
VERSION: Final = "1.1.0"

# A person (or a pet): one config entry.
CONF_KIND: Final = "kind"
KIND_PERSON: Final = "person"
KIND_PET: Final = "pet"
KINDS: Final = (KIND_PERSON, KIND_PET)
CONF_GRACE: Final = "grace"
DEFAULT_GRACE: Final = 60
MIN_GRACE: Final = 5
MAX_GRACE: Final = 360

# The users who may see and record the doses, besides the administrators (none given: everyone).
CONF_USERS: Final = "users"

# A medicine: a config subentry of its person.
SUBENTRY_MEDICINE: Final = "medicine"
CONF_FORM: Final = "form"
FORMS: Final = ("tablet", "capsule", "drops", "syrup", "injection", "inhaler", "patch", "cream", "other")
CONF_DOSE: Final = "dose"
CONF_AMOUNT: Final = "amount"
CONF_TIMES: Final = "times"
CONF_DAYS: Final = "days"
# In the order of date.weekday().
DAYS: Final = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
CONF_START: Final = "start"
CONF_END: Final = "end"
CONF_NOTE: Final = "note"
CONF_STOCK: Final = "stock"
CONF_BOX: Final = "box"
CONF_LOW_DAYS: Final = "low_days"
DEFAULT_LOW_DAYS: Final = 10
CONF_PAUSED: Final = "paused"

STATUS_TAKEN: Final = "taken"
STATUS_SKIPPED: Final = "skipped"
STATUS_MISSED: Final = "missed"
STATUS_DUE: Final = "due"
STATUS_LATER: Final = "later"

# The person's day: what the status sensor says, the most pressing first.
DAY_MISSED: Final = "missed"
DAY_DUE: Final = "due"
DAY_UPCOMING: Final = "upcoming"
DAY_DONE: Final = "done"
DAY_NOTHING: Final = "nothing"
DAY_STATES: Final = (DAY_MISSED, DAY_DUE, DAY_UPCOMING, DAY_DONE, DAY_NOTHING)

# How long the doses are kept, and the days behind the adherence figure.
KEEP_DAYS: Final = 90
ADHERENCE_DAYS: Final = 30
# After a stop longer than this, the doses in between are left out rather than all reported missed.
MAX_GAP: Final = timedelta(days=7)
# The furthest day a stock is projected to.
MAX_PROJECTION: Final = 400

SERVICE_TAKE: Final = "take"
SERVICE_SKIP: Final = "skip"
SERVICE_UNDO: Final = "undo"
SERVICE_REFILL: Final = "refill"
ATTR_PERSON: Final = "person"
ATTR_MEDICINE: Final = "medicine"
ATTR_DATE: Final = "date"
ATTR_TIME: Final = "time"
ATTR_TAKEN_AT: Final = "taken_at"
ATTR_QUANTITY: Final = "quantity"

EVENT_DUE: Final = "medication_due"
EVENT_MISSED: Final = "medication_missed"
EVENT_LOW_STOCK: Final = "medication_low_stock"

FRONTEND_URL: Final = "/medication_static"
CARD_FILENAME: Final = "medication-card.js"
