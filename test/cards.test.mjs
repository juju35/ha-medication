import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { pageScript, setup } from "../scripts/screenshots/mock.mjs";
import { load } from "./load.mjs";

const json = (v) => JSON.parse(JSON.stringify(v));
const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};
const page = {};
vm.runInNewContext(pageScript(), { window: page });

// A node of the shadow root with the listeners the card gives it.
const node = (dataset, extra = {}) => ({
  dataset,
  on: {},
  addEventListener(type, fn) {
    this.on[type] = fn;
  },
  ...extra,
});

// A card in a scene of the mock family (scripts/screenshots/mock.mjs), its data received. `nodes`: what each selector
// of querySelectorAll finds, set before a redraw.
const make = async (tag, scene, { alone, people, connection, ...config } = {}) => {
  const s = setup({ scene, alone, config });
  if (people) s.hass.__ws.people = people(s.hass.__ws.people);
  const env = load({ now: s.hass.__ws.now });
  const card = new env.cards[tag]();
  card.attachShadow();
  const nodes = {};
  card.shadowRoot.querySelectorAll = (sel) => nodes[sel] || [];
  const calls = [];
  const hass = { themes: { darkMode: false }, callService: async (...a) => void calls.push(a), ...s.hass, connection: connection ?? page.__connection(s.hass) };
  card.setConfig({ type: `custom:${tag}`, ...s.config });
  card.hass = hass;
  await settle();
  return { env, card, hass, calls, nodes, html: () => card.shadowRoot.innerHTML.replace(/<style>[\s\S]*?<\/style>/, "") };
};

const md = load();

test("both cards are registered, with their editors and a picker entry", () => {
  for (const tag of ["medication-card", "medication-mini-card"]) {
    assert.ok(md.customElements.get(tag), tag);
    assert.ok(md.customElements.get(`${tag}-editor`), `${tag}-editor`);
  }
  assert.deepEqual(json(md.window.customCards.map((c) => c.type)), ["medication-card", "medication-mini-card"]);
});

test("moments, days and the most pressing status", () => {
  assert.deepEqual(["03:59", "04:00", "11:00", "16:00", "21:00"].map(md.mdMoment), ["night", "morning", "noon", "evening", "night"]);
  assert.equal(md.mdDay("2026-12-31", 1), "2027-01-01");
  const of = (...list) => md.mdStatus(list.map((status) => ({ status })));
  assert.deepEqual([of(), of("taken", "missed", "due"), of("taken", "due"), of("taken", "later"), of("taken", "skipped"), of("skipped")], ["empty", "missed", "due", "later", "taken", "skipped"]);
});

test("the pillbox, the next doses, what is left to check, the stock that ends first", () => {
  const [alex] = setup({ scene: "due" }).hass.__ws.people;
  const box = md.mdPillbox(alex);
  assert.deepEqual(json(box.rows.map((r) => r.moment)), ["morning", "noon", "evening"], "no row for the night");
  assert.equal(box.rows[0].cells[1].length, 2);
  assert.deepEqual(json(box.all.slice(0, 3)), ["missed", "later", "later"]);
  assert.deepEqual(json(md.mdNext(alex).map((d) => d.medicine)), ["iron"]);
  assert.deepEqual(json(md.mdToCheck(alex).map((g) => [g.date, g.moment, g.doses.length])), [["2026-12-21", "evening", 2]]);
  assert.deepEqual(json(md.mdToday(alex)), { done: 2, total: 5, status: "later" });
  assert.equal(md.mdLowest(alex).name, "Magnesium");
  assert.equal(md.mdLowest({ medicines: [{ days_left: null }] }), null);
});

test("the people of the config, by name or id", () => {
  const people = [{ id: "A1", name: "Alex" }, { id: "B2", name: "Sam" }];
  assert.deepEqual(json([md.mdPeople(people, {}), md.mdPeople(people, { person: "sam" }), md.mdPeople(people, { person: ["a1", "nobody"] })].map((l) => l.map((p) => p.name))), [["Alex", "Sam"], ["Sam"], ["Alex"]]);
});

test("full card: the next dose, everyone's day, the week, what to check, the low stock", async () => {
  const { html } = await make("medication-card", "due");
  const h = html();
  assert.equal((h.match(/data-who=/g) || []).length, 4);
  assert.match(h, /Due in 6 min/);
  assert.match(h, /Iron, 1 capsule · with the meal/);
  assert.equal((h.match(/data-cell=/g) || []).length, 21);
  assert.match(h, /Monday, Evening/);
  assert.match(h, /Magnesium is running low/);
  assert.match(h, /96 %/);
});

test("a dose is taken from its tile, once, by everyone's own name", async () => {
  const { card, calls, nodes, html } = await make("medication-card", "now", { alone: true });
  assert.match(html(), /tone t-amber/);
  assert.match(html(), /1 to take/);
  const take = node({ act: "take", do: "2026-12-22|12:30|iron" });
  nodes["[data-act]"] = [take];
  card._redraw();
  take.on.click();
  take.on.click();
  assert.match(html(), / disabled/);
  await settle();
  assert.deepEqual(json(calls), [["medication", "take", { person: "alex", medicine: "iron", date: "2026-12-22", time: "12:30" }]]);
  assert.doesNotMatch(html(), / disabled/);
});

test("missed: first in the header, each moment to settle at once", async () => {
  const { html, card } = await make("medication-card", "missed", { alone: true });
  assert.match(html(), /tone t-red/);
  assert.ok(html().indexOf(">Today, Noon<") < html().indexOf(">Monday, Evening<"));
  assert.match(html(), /data-act="skip" data-do="2026-12-21\|20:00\|magnesium,2026-12-21\|20:00\|drops"/);
  card._foldAll();
});

test("a compartment shows its doses; the time taken is corrected once the field is left", async () => {
  const { card, calls, nodes, html } = await make("medication-card", "due", { alone: true });
  const cell = node({ cell: "2026-12-22|morning" });
  nodes["[data-cell]"] = [cell];
  card._redraw();
  cell.on.click();
  assert.match(html(), />Tuesday, Morning</);
  assert.match(html(), /Taken at 08:04/);
  const field = node({ time: "2026-12-22|08:00|vitamin" }, { value: "08:04", defaultValue: "08:04" });
  nodes["[data-time]"] = [field];
  card._redraw();
  field.on.focus();
  const before = card.shadowRoot.innerHTML;
  card._who = "nobody";
  card._redraw();
  assert.equal(card.shadowRoot.innerHTML, before, "not drawn over while it is typed");
  field.on.blur();
  assert.equal(calls.length, 0, "nothing changed");
  field.on.focus();
  field.value = "07:50";
  field.on.blur();
  await settle();
  assert.deepEqual(json(calls[0]), ["medication", "take", { person: "alex", medicine: "vitamin", date: "2026-12-22", time: "08:00", taken_at: "2026-12-22 07:50:00" }]);
  card._foldAll();
  assert.doesNotMatch(html(), />Tuesday, Morning</);
});

test("a day to come has no button to take it", async () => {
  const { card, html } = await make("medication-card", "due", { alone: true });
  card._cell = "2026-12-24|morning";
  card._redraw();
  const detail = html().slice(html().indexOf("Thursday, Morning"), html().indexOf("To check"));
  assert.match(detail, /Vitamin D/);
  assert.doesNotMatch(detail, /data-act/);
});

test("the stock: a box added, a medicine sent to the shopping list", async () => {
  const { card, calls, nodes, html } = await make("medication-card", "due", { alone: true });
  card._open.add("stock");
  nodes["[data-refill]"] = [node({ refill: "magnesium" })];
  nodes["[data-shop]"] = [node({ shop: "magnesium" })];
  card._redraw();
  assert.match(html(), /Add a box \(60\)/);
  assert.equal((html().match(/data-shop=/g) || []).length, 1, "only the one running low");
  nodes["[data-refill]"][0].on.click();
  await settle();
  nodes["[data-shop]"][0].on.click();
  await settle();
  assert.deepEqual(json(calls), [["medication", "refill", { person: "alex", medicine: "magnesium" }], ["todo", "add_item", { entity_id: "todo.shopping", item: "Magnesium" }]]);
});

test("all taken, and a medicine's name hidden everywhere", async () => {
  const done = await make("medication-card", "done", { alone: true });
  assert.match(done.html(), /All taken today/);
  assert.match(done.html(), /5 \/ 5/);
  for (const tag of ["medication-card", "medication-mini-card"])
    for (const scene of ["due", "missed"]) {
      const { card, html } = await make(tag, scene, { show_names: false });
      card._open?.add("stock");
      card._cell = "2026-12-22|morning";
      card._redraw();
      assert.match(html(), /Reminder/);
      assert.doesNotMatch(html(), /Iron|Magnesium|Vitamin|Eye drops|with the meal|1 capsule/, `${tag} ${scene}`);
    }
});

test("mini card: the dose to take, the missed one, or the day in figures", async () => {
  assert.match((await make("medication-mini-card", "due")).html(), /Alex · Iron/);
  const { html, card, calls, nodes } = await make("medication-mini-card", "missed");
  assert.match(html(), /1 h 40 late/);
  assert.match(html(), /data-p="alex" data-act="skip"/);
  nodes["[data-act]"] = [node({ act: "skip", p: "sam", do: "2026-12-22|07:30|s" })];
  card._redraw();
  nodes["[data-act]"][0].on.click();
  await settle();
  assert.equal(calls[0][2].person, "sam", "the dose's owner, not the person chosen");
  const done = await make("medication-mini-card", "done");
  assert.match(done.html(), /8 \/ 8/);
  assert.match(done.html(), /tomorrow 07:30/);
});

test("nobody yet, nobody of that name, no medicine; names escaped", async () => {
  assert.match((await make("medication-card", "due", { people: () => [] })).html(), /Add a person in the Medication integration/);
  assert.match((await make("medication-card", "due", { person: "Zoe" })).html(), /Nobody of that name/);
  assert.match((await make("medication-card", "due", { people: ([p]) => [{ ...p, medicines: [], doses: [] }] })).html(), /No medicine yet/);
  const evil = await make("medication-card", "due", { people: (l) => l.map((p) => ({ ...p, name: "<i>p</i>", medicines: p.medicines.map((x) => ({ ...x, name: "<u>m</u>", note: '"><s>' })) })) });
  assert.doesNotMatch(evil.html(), /<i>p|<u>m|"><s>/);
});

test("one subscription, stopped when the card leaves, asked again after a failure", async () => {
  let asked = 0;
  let stopped = 0;
  let ok = false;
  const connection = {
    subscribeMessage: async () => {
      asked += 1;
      if (!ok) throw new Error("unknown_command");
      return () => void (stopped += 1);
    },
  };
  const { card, hass, html } = await make("medication-card", "due", { connection });
  assert.equal(asked, 1, "not asked again at each draw");
  assert.match(html(), /Add a person/);
  ok = true;
  card._tick();
  await settle();
  const n = asked;
  card.hass = { ...hass };
  await settle();
  assert.equal(asked, n);
  card.disconnectedCallback();
  await settle();
  assert.equal(stopped, 1);
});
