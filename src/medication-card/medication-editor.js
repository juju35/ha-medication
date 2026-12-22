// ── Editor ───────────────────────────────────────────────────────────────────
import { rcT } from "./helpers.js";
import { MD_I18N } from "./i18n/tables.js";
import { MedicationCard, MedicationMiniCard } from "./medication-card.js";
import { rcAdvanced, rcBooleans, rcEditor, rcRegister } from "./mini-cards.js";

const mdSchema = (booleans) => (lang) => [
  { name: "person", selector: { text: {} } },
  { name: "shopping_list", selector: { entity: { domain: "todo" } } },
  { name: "title", selector: { text: {} } },
  { name: "navigation_path", selector: { navigation: {} } },
  ...rcBooleans("show_title", "show_subtitle", "show_names", "illustration", "show_week", "show_stock", "show_history", "animations", ...booleans),
  {
    name: "illustration_theme",
    selector: { select: { mode: "dropdown", options: ["auto", "day", "night"].map((value) => ({ value, label: rcT(MD_I18N, lang, `ed_theme_${value}`) })) } },
  },
  ...rcAdvanced(MD_I18N, lang, "language"),
];

const MD_HELPERS = ["person", "shopping_list", "show_names", "zoom", "language"];

rcRegister(MedicationCard, rcEditor({ card: MedicationCard, helpers: MD_HELPERS, schema: mdSchema([]) }), "Medication Card", "What to take next, the week's pillbox, the doses to check and how long each stock lasts, for people and pets");
rcRegister(MedicationMiniCard, rcEditor({ card: MedicationMiniCard, helpers: MD_HELPERS, schema: mdSchema(["zoom"]) }), "Medication Mini Card", "The next dose with its button, or the day in figures, with a zoom to the full card");
