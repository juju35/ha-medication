// Renders the medication cards with a mock family and saves the README screenshots.
// Usage: npm install && npm run build && node scripts/screenshots/medication.mjs
// Renders medication-due, medication-missed, medication-done, medication-cell, medication-stock, medication-history,
// medication-masked, medication-narrow, medication-mini-due, medication-mini-missed, medication-mini-done and
// medication-mini-zoom, each with its -dark twin (the GIF: animations.mjs).
import { pair, shoot } from "./harness.mjs";
import { pageScript, setup } from "./mock.mjs";

// Stills: animations: false stills the ring, so a capture only changes when the card does.
const still = (file, s) => pair(file, { ...s, config: { animations: false, ...s.config } });
await shoot({
  prefix: "medication",
  tag: "medication-card",
  shots: [
    ...["due", "missed", "done"].flatMap((scene) => still(scene, { scene })),
    ...still("cell", { scene: "due", alone: true, open: '[data-cell="2026-12-22|morning"]' }),
    ...still("stock", { scene: "due", alone: true, open: "[data-fold=stock]" }),
    ...still("history", { scene: "done", alone: true, open: "[data-fold=history]" }),
    ...still("masked", { scene: "due", alone: true, config: { show_names: false } }),
    ...still("narrow", { scene: "due", width: 300 }),
  ],
  setup,
  ws: pageScript(),
});
await shoot({
  prefix: "medication-mini",
  tag: "medication-mini-card",
  shots: [...["due", "missed", "done"].flatMap((scene) => still(scene, { scene })), ...still("zoom", { scene: "due", open: ".zoom" })],
  setup,
  ws: pageScript(),
});
