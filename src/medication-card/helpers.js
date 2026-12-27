// ── Helpers ──────────────────────────────────────────────────────────────────
import { RC_I18N } from "./i18n/tables.js";
import { rcOn } from "./in-place-redraw.js";

export const rcLang = (i18n, hass, config) => {
  // The full tag when the card has it (sr-Latn), else its base language (fr-FR → fr, pt-BR → pt), else English.
  const l = config?.language || hass?.locale?.language || hass?.language || "en";
  const base = l.split("-")[0];
  return i18n[l] ? l : i18n[base] ? base : "en";
};

export const rcT = (i18n, lang, key, vars = {}) => {
  const s = i18n[lang]?.[key] ?? RC_I18N[lang]?.[key] ?? i18n.en[key] ?? RC_I18N.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
};

// Plural key for `n` items: `<base>_one`, `_zero`, `_two`, `_few` or `_many` (the "other" form), from the CLDR category
// of `n` in `lang` (Serbian 1 / 2-4 / 5+, 21 / 22…; Slovenian's dual 2, 102…; Latvian's zero 0, 10-20…). `_zero`, `_two`
// and `_few` are optional: without `_two` the dual takes `_few`; without `_few` or `_zero`, `_many` is used. A `_one`
// text without {n} ("Turn this plug off?") only means exactly one.
export const rcPluralKey = (i18n, lang, base, n) => {
  let cat;
  try {
    cat = new Intl.PluralRules(lang).select(n);
  } catch {
    cat = n === 1 ? "one" : "other";
  }
  const text = (k) => i18n[lang]?.[k] ?? RC_I18N[lang]?.[k];
  if (cat === "one" && (n === 1 || text(`${base}_one`)?.includes("{n}"))) return `${base}_one`;
  if ((cat === "two" || cat === "zero") && text(`${base}_${cat}`) != null) return `${base}_${cat}`;
  if ((cat === "few" || cat === "two") && text(`${base}_few`) != null) return `${base}_few`;
  return `${base}_many`;
};


// How many texts of `lang` are in (the card's and the shared ones): it grows once the language's file has loaded
// (scripts/i18n-split.mjs), until then the language reads the English texts.
export const rcLoadedTexts = (i18n, lang) => Object.keys(i18n[lang] || {}).length + Object.keys(RC_I18N[lang] || {}).length;

export const rcEsc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export const rcMoreInfo = (node, entityId) => {
  const ev = new Event("hass-more-info", { bubbles: true, composed: true });
  ev.detail = { entityId };
  node.dispatchEvent(ev);
};

export const rcNavigate = (path) => {
  history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
};

// Wires a card header to its `navigation_path`: click, and Enter on the header itself.
export const rcBindNav = (head, path) => {
  rcOn(head, "click", () => rcNavigate(path));
  rcOn(head, "keydown", (ev) => {
    if (ev.key === "Enter" && ev.target === head) rcNavigate(path);
  });
};

// HA's callService already shows a toast when the call fails, then rejects: the rejection is only swallowed here
// so that it does not end up as "Uncaught (in promise)".
export const rcCall = (hass, domain, service, data) => Promise.resolve(hass.callService(domain, service, data)).catch(() => {});

// A click inside a dialog (more-info opened from the card, say) is not a click outside the card.
export const rcInDialog = (ev) => ev.composedPath().some((n) => ["ha-more-info-dialog", "ha-dialog", "dialog"].includes(n.localName));

// `fn()`, computed again only when one of `deps` is no longer the same object (or value) as last time.
export const rcMemo = (store, key, deps, fn) => {
  const hit = store[key];
  if (hit && hit.deps.length === deps.length && hit.deps.every((d, i) => d === deps[i])) return hit.value;
  const value = fn();
  store[key] = { deps, value };
  return value;
};
