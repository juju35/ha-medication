/**
 * medication-card / medication-mini-card: what to take next, the week's pillbox, what is left to check and how long
 * each stock lasts, for people and pets. The data come from the Medication integration, which records every dose.
 * https://github.com/juju35/ha-medication
 */
import { mdDay, mdLowest, mdMoment, mdNext, mdPeople, mdPillbox, mdStatus, mdToCheck, mdToday } from "./doses.js";
import { rcCall, rcEsc } from "./helpers.js";
import { MD_I18N } from "./i18n/tables.js";
import { mdScene } from "./illustration.js";
import { rcMini } from "./mini-cards.js";
import { ScCard } from "./scene-card.js";
import { rcOn } from "./in-place-redraw.js";

// The time left before a dose is written again twice a minute.
const MD_REFRESH = 30 * 1000;
// From this long before its time (min), a dose can be recorded from the next one's tile.
const MD_EARLY = 60;
// The missed doses listed before « more ».
const MD_CHECK = 3;
// A stock that lasts this many days or less takes the header's status; before that, its own tile says it.
const MD_URGENT = 3;
const MD_TONE = { missed: "red", due: "amber", later: "grey", taken: "green", skipped: "grey", empty: "grey" };
const MD_ICONS = { tablet: "mdi:pill", capsule: "mdi:pill", drops: "mdi:eyedropper", syrup: "mdi:bottle-tonic-plus-outline", injection: "mdi:needle", inhaler: "mdi:lungs", patch: "mdi:bandage", cream: "mdi:lotion-plus-outline", other: "mdi:medical-bag" };

export class MedicationCard extends ScCard {
  static tag = "medication-card";
  static icon = "mdi:pill";
  static i18n = MD_I18N;
  static tones = { missed: "red", due: "amber", upcoming: "cyan", low: "amber", done: "green", nothing: "grey", none: "grey", loading: "grey" };
  static refresh = MD_REFRESH;
  static defaults = { illustration: true, illustration_theme: "auto", show_subtitle: true, show_names: true, show_week: true, show_stock: true, show_history: true, animations: true };

  static getStubConfig() {
    return {};
  }

  getCardSize() {
    return 7;
  }

  connectedCallback() {
    super.connectedCallback();
    this._subscribe();
  }

  disconnectedCallback() {
    this._editing = false;
    this._unsubscribe();
    super.disconnectedCallback();
  }

  // The people's weeks, sent by the integration at first and after each change. After a failure (the integration not
  // loaded yet) they are asked for again on the timer only, or on a new connection.
  async _subscribe() {
    const connection = this._hass?.connection;
    if (!connection?.subscribeMessage || !this.isConnected || this._sub?.connection === connection) return;
    this._unsubscribe();
    const sub = { connection };
    this._sub = sub;
    try {
      const stop = await connection.subscribeMessage(
        (msg) => {
          if (this._sub !== sub) return;
          this._people = msg.people;
          this._redraw();
        },
        { type: "medication/subscribe" },
      );
      // Left while the answer was on its way.
      if (this._sub === sub) sub.stop = stop;
      else stop();
    } catch {
      if (this._sub !== sub) return;
      sub.failed = true;
      this._people ??= [];
      this._redraw();
    }
  }

  _unsubscribe() {
    const sub = this._sub;
    this._sub = null;
    // The connection may be gone already: nothing is left to stop then.
    if (sub?.stop) Promise.resolve(sub.stop()).catch(() => {});
  }

  _tick() {
    if (this._sub?.failed) this._sub = null;
    this._subscribe();
    super._tick();
  }

  _render() {
    this._subscribe();
    // A time being typed is not drawn over.
    if (!this._editing) super._render();
  }

  _unfolded() {
    return this._cell != null || super._unfolded();
  }

  _foldAll() {
    this._cell = null;
    super._foldAll();
  }

  _collect() {
    if (!this._people) return { state: "loading", hint: this._t("loading") };
    const people = mdPeople(this._people, this._config);
    if (!people.length) return { state: "none", hint: this._t(this._people.length ? "no_person" : "none") };
    const index = Math.max(0, people.findIndex((p) => p.id === this._who));
    const person = people[index];
    const today = people.map(mdToday);
    // Every person counts in the header: a dose of someone else is not hidden by the one chosen.
    const list = people.flatMap((p) => p.doses.filter((d) => d.date === p.today).map((d) => ({ ...d, p })));
    const count = (s) => list.filter((d) => d.status === s).length;
    const low = people.some((p) => p.medicines.some((x) => x.low));
    const urgent = people.some((p) => (mdLowest(p)?.days_left ?? Number.POSITIVE_INFINITY) <= MD_URGENT);
    const state = count("missed") ? "missed" : count("due") ? "due" : urgent ? "low" : count("later") ? "upcoming" : list.length ? "done" : "nothing";
    const n = count("due");
    const pill = state === "due" ? this._tn("to_take", n, { n: this._fmt(n) }) : this._t(`st_${state}`);
    const next = people.flatMap((p) => mdNext(p).map((d) => ({ ...d, p }))).sort((a, b) => Number(b.status === "due") - Number(a.status === "due") || a.due.localeCompare(b.due))[0];
    const now = Date.now();
    const box = mdPillbox(person);
    return {
      people: people.map((p, i) => ({ id: p.id, name: p.name, kind: p.kind, ...today[i] })),
      person,
      state,
      pill,
      sub: next ? this._t("next_at", { h: this._when(next, now) }) : "",
      box,
      next,
      mine: mdNext(person),
      check: mdToCheck(person),
      cell: this._cell,
      low,
      done: today.reduce((a, t) => a + t.done, 0),
      total: today.reduce((a, t) => a + t.total, 0),
      minute: Math.floor(now / 6e4),
    };
  }

  _animate() {
    if (this._config.animations === false) return false;
    try {
      return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return true;
    }
  }

  _title(m) {
    return this._config.title || this._t(this._config.show_names === false ? "reminder" : "title", { n: m.state });
  }

  _scene(m, night) {
    const today = m.box ? m.box.days.indexOf(m.person.today) : -1;
    return mdScene(m.box?.all ?? Array(7).fill("later"), today, m.low, night, this._animate());
  }

  // « 12:30 », « tomorrow 8:00 » or « Fri 8:00 ».
  _when(dose, now) {
    const clock = this._clock(Date.parse(dose.due));
    const today = dose.p?.today ?? this._items?.person?.today ?? dose.date;
    if (dose.date === today) return clock;
    if (dose.date === mdDay(today, 1)) return this._t("tomorrow", { h: clock });
    return `${this._weekday(dose.date, "short", now)} ${clock}`;
  }

  _weekday(date, weekday = "long") {
    const t = new Date(`${date}T12:00:00Z`);
    return this._intl(Intl.DateTimeFormat, { weekday, timeZone: "UTC" }, date, t);
  }

  _date(date) {
    return this._intl(Intl.DateTimeFormat, { day: "numeric", month: "long", timeZone: "UTC" }, date, new Date(`${date}T12:00:00Z`));
  }

  _medicine(p, dose) {
    return p.medicines.find((x) => x.id === dose.medicine) ?? { name: "?", form: "other", dose: "", note: "" };
  }

  _name(p, dose) {
    return this._config.show_names === false ? this._t("medicine") : this._medicine(p, dose).name;
  }

  // « Iron + Magnesium », or how many when their names are hidden.
  _names(p, doses, name = (d) => this._name(p, d), sep = ", ") {
    if (this._config.show_names !== false) return doses.map(name).join(sep);
    return doses.length > 1 ? `${this._t("medicine")} × ${this._fmt(doses.length)}` : this._t("medicine");
  }

  _about(p, dose) {
    const x = this._medicine(p, dose);
    return this._config.show_names === false ? "" : [x.dose, x.note].filter(Boolean).join(" · ");
  }

  // « in 6 min », « 25 min late » or the time.
  _delay(dose) {
    const min = Math.round((Date.parse(dose.due) - Date.now()) / 6e4);
    if (min > 0 && min <= MD_EARLY) return this._t("due_in", { v: `${this._fmt(min)} min` });
    if (min > 0) return this._clock(Date.parse(dose.due));
    if (min > -2) return this._t("due_now");
    const late = -min;
    return this._t("late", { v: late < 60 ? `${this._fmt(late)} min` : `${this._fmt(Math.floor(late / 60))} h ${String(late % 60).padStart(2, "0")}` });
  }

  _ring(f, text) {
    const L = 2 * Math.PI * 20;
    return `<svg class="rg" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle class="trk" cx="24" cy="24" r="20"/>${f > 0 ? `<circle class="arc" cx="24" cy="24" r="20" stroke-dasharray="${(L * Math.min(1, f)).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 24 24)"/>` : ""}<text x="24" y="28" text-anchor="middle">${rcEsc(text)}</text></svg>`;
  }

  // Everyone's day; a tap chooses the person shown below.
  _tabs(m) {
    if (m.people.length < 2) return "";
    const tabs = m.people.map((p) => `<button class="wt t-${MD_TONE[p.status]}${p.id === m.person.id ? " on" : ""}" data-who="${rcEsc(p.id)}" data-k="who-${rcEsc(p.id)}" aria-pressed="${p.id === m.person.id}">${this._ring(p.total ? p.done / p.total : 0, p.total ? `${p.done} / ${p.total}` : "–")}<span class="cn">${rcEsc(p.name)}</span></button>`);
    return `<div class="who">${tabs.join("")}</div>`;
  }

  // The buttons of a few doses at once: their ids in data-do, « action|date|time|medicine » each.
  _act(action, doses, icon = "", cls = "", key = "") {
    const ids = doses.map((d) => [d.date, d.time, d.medicine].join("|")).join(",");
    return `<button class="btn${cls}" data-act="${action}" data-do="${rcEsc(ids)}" data-k="${rcEsc(`${action}-${key || ids}`)}"${this._sent ? " disabled" : ""}>${icon ? `<ha-icon icon="${icon}"></ha-icon>` : ""}<span>${rcEsc(this._t(`do_${action}`))}</span></button>`;
  }

  _next(m) {
    const p = m.person;
    if (!m.mine.length) return this._tile("mdi:check-circle", this._t(p.medicines.length ? "nothing_next" : "no_medicine"), p.medicines.length ? "" : this._t("add_medicine"), p.medicines.length ? "green" : "grey");
    const [first] = m.mine;
    const today = mdToday(p);
    const mins = (Date.parse(first.due) - Date.now()) / 6e4;
    const names = this._names(p, m.mine, (d) => [this._name(p, d), this._about(p, d)].filter(Boolean).join(", "), " + ");
    const done = first.date !== p.today && today.total > 0 && today.done === today.total;
    if (done) return this._tile("mdi:check-circle", this._t("all_taken"), this._t("next_at", { h: this._when({ ...first, p }) }), "green", { end: `<span class="bg">${today.done} / ${today.total}</span>` });
    const act = mins <= MD_EARLY ? this._act("take", m.mine, "mdi:check", " on", "next") : "";
    return `<div class="ct next t-${first.status === "due" ? "amber" : "cyan"}"><span class="ci"><ha-icon icon="${MD_ICONS[this._medicine(p, first).form] ?? MD_ICONS.other}"></ha-icon></span><span class="cx"><span class="nt">${rcEsc(this._when({ ...first, p }))}</span><span class="mut">${rcEsc(names)}</span>${mins <= MD_EARLY ? `<span class="cs">${rcEsc(this._delay(first))}</span>` : ""}</span>${act}</div>`;
  }

  // The pillbox: a compartment per moment and day; a tap shows what is in it.
  _pillbox(m) {
    if (this._config.show_week === false || !m.box.rows.length) return "";
    const { days, rows } = m.box;
    const today = days.indexOf(m.person.today);
    const head = days.map((d, i) => `<span class="pd${i === today ? " on" : ""}">${rcEsc(this._weekday(d, "narrow"))}</span>`).join("");
    const body = rows
      .map(({ moment, cells }) => {
        const row = cells.map((doses, i) => {
          const s = mdStatus(doses);
          const key = `${days[i]}|${moment}`;
          if (s === "empty") return `<span class="pc empty${i === today ? " now" : ""}"></span>`;
          const mark = s === "taken" ? '<ha-icon icon="mdi:check-bold"></ha-icon>' : s === "skipped" ? '<ha-icon icon="mdi:minus"></ha-icon>' : `<span class="pp">${doses.slice(0, 3).map((_, k) => `<i class="p${k}"></i>`).join("")}</span>`;
          const label = `${this._weekday(days[i])}, ${this._t(moment)}: ${this._t(`s_${s}`)}`;
          return `<button class="pc ${s}${i === today ? " now" : ""}${m.cell === key ? " sel" : ""}" data-cell="${key}" data-k="cell-${key}" aria-label="${rcEsc(label)}" aria-pressed="${m.cell === key}">${mark}${s === "missed" ? '<b class="ex">!</b>' : ""}</button>`;
        });
        return `<span class="pm">${rcEsc(this._t(moment))}</span>${row.join("")}`;
      })
      .join("");
    const range = `${this._date(days[0])} – ${this._date(days[6])}`;
    return `${this._sec(this._t("week"), range)}<div class="pb"><span></span>${head}${body}</div>${this._cellDetail(m)}`;
  }

  // The doses of the compartment chosen, each to take, skip, undo or correct.
  _cellDetail(m) {
    if (!m.cell) return "";
    const [date, moment] = m.cell.split("|");
    const p = m.person;
    const doses = p.doses.filter((d) => d.date === date && mdMoment(d.time) === moment);
    const rows = doses.map((d) => {
      const at = d.at ? this._clock(Date.parse(d.at)) : "";
      const line = d.status === "taken" ? this._t("taken_at", { h: at }) : `${this._clock(Date.parse(d.due))} · ${this._t(`s_${d.status}`)}`;
      const time = d.status === "taken" ? `<label class="tm"><span>${rcEsc(this._t("change_time"))}</span><input type="time" value="${rcEsc(this._local(d.at))}" data-time="${rcEsc([d.date, d.time, d.medicine].join("|"))}"></label>` : "";
      const acts = d.status === "taken" || d.status === "skipped" ? this._act("undo", [d], "mdi:undo") + time : date > p.today ? "" : this._act("take", [d], "mdi:check") + this._act("skip", [d]);
      const x = this._medicine(p, d);
      return `<div class="ct t-${MD_TONE[d.status]} col"><span class="row"><span class="ci"><ha-icon icon="${MD_ICONS[x.form] ?? MD_ICONS.other}"></ha-icon></span><span class="cx"><span class="cn">${rcEsc(this._name(p, d))}</span><span class="mut">${rcEsc(this._about(p, d))}</span><span class="cs">${rcEsc(line)}</span></span></span>${acts ? `<span class="acts">${acts}</span>` : ""}</div>`;
    });
    return `${this._sec(`${this._weekday(date)}, ${this._t(moment)}`)}<div class="list">${rows.join("")}</div>`;
  }

  // « 08:04 » of a recorded time, for the time field.
  _local(at) {
    // The integration writes the times with the home's own offset.
    return String(at).slice(11, 16);
  }

  _check(m) {
    if (!m.check.length) return "";
    const rows = m.check.slice(0, MD_CHECK).map((g) => {
      const name = `${g.date === m.person.today ? this._t("today") : this._weekday(g.date)}, ${this._t(g.moment)}`;
      const what = this._names(m.person, g.doses);
      return `<div class="ct t-red wrap"><span class="ci"><ha-icon icon="mdi:alert-circle-outline"></ha-icon></span><span class="cx"><span class="cn">${rcEsc(name)}</span><span class="cs">${rcEsc(what)}</span></span><span class="acts">${this._act("take", g.doses, "", "", g.key)}${this._act("skip", g.doses, "", "", g.key)}</span></div>`;
    });
    const more = m.check.length - MD_CHECK;
    return `${this._sec(this._t("to_check"), more > 0 ? this._t("more", { n: this._fmt(more) }) : "")}<div class="list">${rows.join("")}</div>`;
  }

  // A stock about to run out, out of its folded section.
  _low(m) {
    if (this._config.show_stock === false) return "";
    const list = m.person.medicines.filter((x) => x.low);
    if (!list.length || this._open.has("stock")) return "";
    const tiles = list.map((x) => this._tile("mdi:package-variant", this._config.show_names === false ? this._t("low_stock") : this._t("running_low", { m: x.name }), this._left(x), "amber"));
    return `<div class="list">${tiles.join("")}</div>`;
  }

  _left(x) {
    if (x.stock === 0) return this._t("empty_stock");
    return x.days_left == null ? this._t("lasts") : `${this._tn("days", x.days_left, { n: this._fmt(x.days_left) })} · ${this._t("until", { d: this._date(x.until) })}`;
  }

  _qty(v) {
    return this._fmt(v, Number.isInteger(v) ? 0 : 2);
  }

  _stock(m) {
    const list = m.person.medicines.filter((x) => x.stock != null);
    if (this._config.show_stock === false || !list.length) return "";
    const lowest = mdLowest(m.person);
    return this._fold("stock", this._t("stock"), lowest ? this._tn("days", lowest.days_left, { n: this._fmt(lowest.days_left) }) : "", () => {
      const shop = this._config.shopping_list;
      const rows = list.map((x) => {
        const share = x.box ? x.stock / x.box : x.days_left == null ? 1 : x.days_left / 60;
        const acts = [
          x.box && `<button class="btn" data-refill="${rcEsc(x.id)}" data-k="refill-${rcEsc(x.id)}"${this._sent ? " disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon><span>${rcEsc(this._t("add_box", { n: this._qty(x.box) }))}</span></button>`,
          shop && x.low && `<button class="btn" data-shop="${rcEsc(x.id)}" data-k="shop-${rcEsc(x.id)}"${this._sent ? " disabled" : ""}><ha-icon icon="mdi:cart-plus"></ha-icon><span>${rcEsc(this._t("to_shopping"))}</span></button>`,
        ].filter(Boolean);
        const name = this._config.show_names === false ? this._t("medicine") : x.name;
        return `<div class="sk t-${x.low ? "amber" : "green"}"><div class="skh"><span class="cn">${rcEsc(name)}</span><b>${rcEsc(this._qty(x.stock))}</b></div><div class="bar"><span style="width:${Math.min(100, Math.max(2, share * 100)).toFixed(0)}%"></span></div><span class="mut">${rcEsc(this._left(x))}</span>${acts.length ? `<div class="acts">${acts.join("")}</div>` : ""}</div>`;
      });
      return `<div class="list">${rows.join("")}</div>`;
    });
  }

  _history(m) {
    const { taken, total } = m.person.adherence;
    if (this._config.show_history === false || !total) return "";
    const pct = `${this._fmt((taken / total) * 100)} %`;
    return this._fold("history", this._t("history"), pct, () => `<div class="g2">${this._stat(this._t("taken30"), pct, "", "green", this._t("doses_of", { a: this._fmt(taken), b: this._fmt(total) }))}${this._stat(this._t("not_taken"), this._fmt(total - taken))}</div>`);
  }

  _body(m) {
    return this._tabs(m) + `<div class="nx">${this._next(m)}</div>` + this._pillbox(m) + this._check(m) + this._low(m) + this._stock(m) + this._history(m);
  }

  // One call per dose, one after the other; the buttons wait for the answers.
  async _send(calls) {
    if (this._sent) return;
    this._sent = true;
    this._redraw();
    for (const [domain, service, data] of calls) await rcCall(this._hass, domain, service, data);
    this._sent = false;
    this._redraw();
  }

  _bindAfter(root) {
    const person = this._items?.person?.id;
    const each = (sel, type, fn) => {
      for (const el of root.querySelectorAll(sel) || []) rcOn(el, type, () => fn(el));
    };
    each("[data-who]", "click", (el) => {
      this._who = el.dataset.who;
      this._cell = null;
      this._redraw();
    });
    each("[data-cell]", "click", (el) => {
      this._cell = this._cell === el.dataset.cell ? null : el.dataset.cell;
      this._redraw();
    });
    each("[data-act]", "click", (el) => {
      const owner = el.dataset.p || person;
      this._send(
        el.dataset.do.split(",").map((id) => {
          const [date, time, medicine] = id.split("|");
          return ["medication", el.dataset.act, { person: owner, medicine, date, time }];
        }),
      );
    });
    // The browser fires « change » at each digit typed: the time is sent once the field is left.
    each("[data-time]", "focus", () => {
      this._editing = true;
    });
    each("[data-time]", "blur", (el) => {
      this._editing = false;
      this._redraw();
      if (el.value === el.defaultValue) return;
      const [date, time, medicine] = el.dataset.time.split("|");
      const dose = this._items.person.doses.find((d) => d.date === date && d.time === time && d.medicine === medicine);
      if (el.value && dose?.at) this._send([["medication", "take", { person, medicine, date, time, taken_at: `${dose.at.slice(0, 10)} ${el.value}:00` }]]);
    });
    each("[data-refill]", "click", (el) => this._send([["medication", "refill", { person, medicine: el.dataset.refill }]]));
    each("[data-shop]", "click", (el) => {
      const item = this._items.person.medicines.find((x) => x.id === el.dataset.shop)?.name;
      if (item) this._send([["todo", "add_item", { entity_id: this._config.shopping_list, item }]]);
    });
  }

  // The next dose of everyone, to take from here when it is time; else the day in figures.
  _miniBody(m) {
    const lows = m.people.length ? this._people.filter((p) => m.people.some((x) => x.id === p.id)).map(mdLowest).filter(Boolean) : [];
    const low = lows.reduce((a, b) => (a && a.days_left <= b.days_left ? a : b), null);
    const late = mdPeople(this._people, this._config).flatMap((p) => p.doses.filter((d) => d.status === "missed" && d.date === p.today).map((d) => ({ ...d, p })));
    const d = late[0] ?? m.next;
    if (d && (late.length || (Date.parse(d.due) - Date.now()) / 6e4 <= MD_EARLY)) {
      const who = m.people.length > 1 ? `${d.p.name} · ` : "";
      const acts = [this._act("take", [d], "", " on"), late.length ? this._act("skip", [d]) : ""].join("").replaceAll("data-act", `data-p="${rcEsc(d.p.id)}" data-act`);
      return `<div class="mbody"><div class="ct wrap t-${late.length ? "red" : "amber"} top"><span class="ci"><ha-icon icon="${MD_ICONS[this._medicine(d.p, d).form] ?? MD_ICONS.other}"></ha-icon></span><span class="cx"><span class="cn">${rcEsc(who + this._name(d.p, d))}</span><span class="cs">${rcEsc(this._delay(d))}</span></span><span class="acts">${acts}</span></div></div>`;
    }
    const stock = this._config.show_stock !== false && low ? this._stat(this._t("stock"), ...this._tn("days", low.days_left, { n: this._fmt(low.days_left) }).split(/\s(?=\D)/), low.low ? "amber" : "") : "";
    const next = m.next ? this._stat(this._t("next"), this._when(m.next)) : "";
    return `<div class="mbody"><div class="g3">${m.total ? this._stat(this._t("today"), `${this._fmt(m.done)} / ${this._fmt(m.total)}`, "", m.done === m.total ? "green" : "") : ""}${next}${stock}</div></div>`;
  }

  static styles = `${ScCard.styles}
    .bg { flex: none; padding: 2px 8px; border: 1px solid; border-radius: 999px; font-size: 11px; font-weight: 600; color: color-mix(in srgb, var(--t) 70%, var(--primary-text-color)); }
    .btn.on { border-color: var(--primary-color); color: color-mix(in srgb, var(--primary-color) 60%, var(--primary-text-color)); font-weight: 600; }
    .btn[disabled] { opacity: .5; pointer-events: none; }
    .ct .acts { margin: 0; gap: 6px; }
    .ct.col { flex-direction: column; align-items: stretch; }
    .ct.wrap { flex-wrap: wrap; } .ct.wrap .cx { flex: 1 1 110px; }
    .ct.top { margin-top: 10px; }
    .row { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .nx { margin-top: 10px; }
    .nt { font-size: 22px; font-weight: 700; line-height: 1.15; color: var(--primary-text-color); }
    .next .mut { overflow-wrap: anywhere; }
    /* Everyone's day, as tabs. */
    .who { display: grid; grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); gap: 6px; margin-top: 12px; }
    .wt { all: unset; cursor: pointer; box-sizing: border-box; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px; border-radius: 10px;
          border: 1.5px solid transparent; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .wt .cn { max-width: 100%; font-size: 12px; }
    .wt.on { border-color: var(--primary-color); }
    .wt:focus-visible, .pc:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .rg circle { fill: none; stroke-width: 5; }
    .rg .trk { stroke: color-mix(in srgb, var(--primary-text-color) 12%, transparent); }
    .rg .arc { stroke: var(--t); stroke-linecap: round; }
    .rg text { font-size: 11px; font-weight: 700; fill: var(--primary-text-color); }
    /* The pillbox: seven columns from Monday, today's tinted. */
    .pb { display: grid; grid-template-columns: minmax(0, auto) repeat(7, minmax(0, 1fr)); gap: 6px; align-items: center; margin: 0 2px; }
    .pd { text-align: center; font-size: 12px; font-weight: 700; color: var(--secondary-text-color); } .pd.on { color: var(--primary-text-color); }
    .pm { padding-right: 4px; font-size: 12px; font-weight: 600; color: var(--primary-text-color); overflow: hidden; text-overflow: ellipsis; }
    .pc { all: unset; position: relative; box-sizing: border-box; height: 42px; border-radius: 8px; display: grid; place-items: center; border: 1.5px solid color-mix(in srgb, var(--primary-text-color) 14%, transparent); }
    button.pc { cursor: pointer; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .pc.empty { border-style: dashed; opacity: .5; }
    .pc.now { box-shadow: 0 0 0 3px color-mix(in srgb, #d9730d 16%, transparent); }
    .pc.taken { border-color: #2f9e44; background: color-mix(in srgb, #2f9e44 14%, transparent); color: #2f9e44; }
    .pc.skipped { color: var(--secondary-text-color); }
    .pc.due { border: 2.5px solid #d9730d; background: none; }
    .pc.missed { border: 2.5px solid var(--rc-alert); background: none; }
    .pc.sel { outline: 2.5px solid var(--primary-color); outline-offset: 1px; }
    .pc ha-icon { --mdc-icon-size: 20px; }
    .pp { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px; max-width: 26px; }
    .pp i { width: 10px; height: 10px; border-radius: 50%; background: #f08a6c; }
    .pp .p1 { width: 14px; height: 8px; border-radius: 4px; background: #fff; box-shadow: inset 0 0 0 1px #8fa5ad; align-self: center; }
    .pp .p2 { width: 16px; height: 8px; border-radius: 4px; background: linear-gradient(90deg, #e2b33c 50%, #fff3cf 50%); }
    .ex { position: absolute; top: -7px; right: -7px; width: 15px; height: 15px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; color: var(--card-background-color, #fff); background: var(--rc-alert); }
    .tm { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--secondary-text-color); }
    .tm input { min-height: 34px; box-sizing: border-box; padding: 0 8px; border-radius: 8px; font: inherit; color: var(--primary-text-color); color-scheme: light dark; background: transparent; border: 1px solid color-mix(in srgb, var(--primary-text-color) 18%, transparent); }
    .dk .tm input { color-scheme: dark; }
    .sk { padding: 10px; border-radius: 10px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .sk .acts { margin-top: 8px; }
    .skh { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--primary-text-color); }
    .bar { height: 8px; margin: 6px 0 4px; border-radius: 4px; overflow: hidden; background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); }
    .bar span { display: block; height: 100%; border-radius: 4px; background: var(--t); }
    @container (max-width: 300px) { .pb { gap: 4px; } .pc { height: 34px; } .pm { font-size: 11px; } }
  `;
}

// ── Mini card ────────────────────────────────────────────────────────────────
// The header and the dose to take, or the day in figures; the zoom button opens the full card in place.
export class MedicationMiniCard extends rcMini(MedicationCard, "medication-mini-card", "") {
  getCardSize() {
    return this._zoomed ? super.getCardSize() : 3;
  }
}
