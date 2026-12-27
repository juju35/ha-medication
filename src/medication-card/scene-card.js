// ── Illustrated card ─────────────────────────────────────────────────────────
// What the full and the mini card share: the 90 px illustrated header with its status pill, the folded sections, the
// tiles, the formats in Home Assistant's language and time zone. The card implements `_collect()` (what to show),
// `_scene(m)` (the header's drawing), `_body(m)` and `_miniBody(m)`.
import { RcCard } from "./base-card.js";
import { RC_BASE_STYLES } from "./common-styles.js";
import { rcBindNav, rcEsc, rcMoreInfo } from "./helpers.js";
import { rcOutside, watchOutside } from "./overviews.js";
import { rcZone } from "./zone.js";
import { rcMorph, rcOn } from "./in-place-redraw.js";

// The status pill's place, decided by measurement after each render and each new width (the same rule on every
// card): on the title row, right after the title, only when the whole title and the pill's whole label fit there;
// otherwise on its own line under the subtitle (clamped to one line). When the label is still cut there, or the text
// block leaves the banner or runs over its ground strip, the pill keeps its dot alone, on the title row (its label
// stays in title and aria-label). A card of 200 px or less shows the dot alone anyway (CSS), beside the title.
// A text's whole width (px, fractional), cut or not: its text measured by a range, which neither the ellipsis nor the
// box clips — scrollWidth and clientWidth are whole pixels, so a text cut by less than one went unseen.
// The text's natural width first: the element let out of its flex box for one measure (WebKit reports a cut title's
// range and scrollWidth at its cut width, so the title seemed to fit beside the pill).
export const scNatural = (el) => {
  const css = el.style.cssText;
  el.style.cssText = `${css};flex:none;width:max-content;max-width:none;min-width:0;overflow:visible`;
  const w = el.getBoundingClientRect().width;
  el.style.cssText = css;
  return w;
};
export const scTextWidth = (el) => {
  let w = scNatural(el);
  try {
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    w = Math.max(w, range.getBoundingClientRect().width);
  } catch {
    // No range (an old engine): the box's measures below.
  }
  return Math.max(w, el.scrollWidth > el.clientWidth ? el.scrollWidth : el.getBoundingClientRect().width);
};
export const scPlacePill = (head, row, ground) => {
  if (!head) return;
  head.removeAttribute("data-wrap");
  head.removeAttribute("data-dot");
  const pill = row.querySelector(":scope > .bpill, :scope > .pill");
  const text = pill?.querySelector(".bpt, .pt");
  if (!text?.getBoundingClientRect || text.getBoundingClientRect().width <= 1) return;
  const name = row.querySelector(".title");
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const title = name ? scTextWidth(name) + gap : 0;
  if (title + pill.getBoundingClientRect().width <= row.getBoundingClientRect().width + 0.05) return;
  head.setAttribute("data-wrap", "");
  const box = row.parentElement.getBoundingClientRect();
  const frame = head.getBoundingClientRect();
  const out = ground && (box.bottom > ground.getBoundingClientRect().top + 0.5 || box.top < frame.top - 0.5);
  if (scTextWidth(text) > text.getBoundingClientRect().width + 0.05 || out) {
    head.removeAttribute("data-wrap");
    head.setAttribute("data-dot", "");
  }
};


// The Intl formats, made once per language and options (a render formats many numbers).
export const scIntlCache = new Map();
export const scIntl = (Kind, lang, opts) => {
  const key = `${Kind.name}|${lang}|${JSON.stringify(opts)}`;
  if (!scIntlCache.has(key)) scIntlCache.set(key, new Kind(lang, opts));
  return scIntlCache.get(key);
};

export class ScCard extends RcCard {
  // Subclasses set: static icon, static tones ({ state: colour }), static refresh (ms, `_fetch()` on a timer).
  constructor() {
    super();
    this._open = new Set();
    // A click anywhere else folds the sections back.
    this._onFold = (ev) => {
      if (this._unfolded() && rcOutside(this, ev)) this._foldAll();
    };
  }

  connectedCallback() {
    super.connectedCallback?.();
    if (this.constructor.refresh) this._timer ??= setInterval(() => this._tick(), this.constructor.refresh);
    this._folder ??= watchOutside(this, this._onFold);
    this._folder.on();
    // The web fonts loaded after the first measure: the title and the pill are measured again with them.
    this._onFonts ??= () => this._fitPill();
    document.fonts?.addEventListener?.("loadingdone", this._onFonts);
    document.fonts?.ready?.then?.(this._onFonts);
    // A new width: the status pill is fitted again (in the next frame, and only for a new width).
    if (typeof ResizeObserver !== "function") return;
    this._resize ??= new ResizeObserver((entries) => {
      const w = entries.at(-1).contentRect.width;
      if (w === this._fitWidth) return;
      this._fitWidth = w;
      cancelAnimationFrame(this._fitFrame);
      this._fitFrame = requestAnimationFrame(() => this._fitPill());
    });
    this._resize.observe(this);
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    clearInterval(this._timer);
    this._timer = undefined;
    this._folder?.off();
    document.fonts?.removeEventListener?.("loadingdone", this._onFonts);
    this._resize?.disconnect();
    this._fitWidth = undefined;
    if (this._fitFrame) cancelAnimationFrame(this._fitFrame);
    // Shown again later: the sections come back folded.
    this._foldAll();
  }

  // Something is open that a click elsewhere closes.
  _unfolded() {
    return this._open.size > 0;
  }

  // Every section folded back (a card may reset more: its view, a confirmation).
  _foldAll() {
    this._open.clear();
    this._redraw();
  }

  _redraw() {
    this._sig = null;
    this._render();
  }

  // The refresh timer: new statistics, then a redraw (the clock moved on).
  _tick() {
    this._stale = true;
    this._render();
  }

  _intl(Kind, opts, fallback, value) {
    try {
      return scIntl(Kind, this._lang(), opts).format(value);
    } catch {
      return fallback;
    }
  }

  _fmt(v, digits = 0) {
    return this._intl(Intl.NumberFormat, { minimumFractionDigits: digits, maximumFractionDigits: digits }, Number(v).toFixed(digits), v);
  }

  // The profile's 12 or 24 h clock, when it does not follow the language.
  _cycle() {
    const f = this._hass.locale?.time_format;
    return f === "12" ? { hour12: true } : f === "24" ? { hourCycle: "h23" } : {};
  }

  _clock(t, timeZone = rcZone(this._hass)) {
    const d = new Date(t);
    return this._intl(Intl.DateTimeFormat, { hour: "numeric", minute: "2-digit", timeZone, ...this._cycle() }, d.toISOString().slice(11, 16), d);
  }

  _dark() {
    return !!this._hass.themes?.darkMode;
  }

  // The banner's night: forced by `illustration_theme`, else Home Assistant's dark theme alone.
  _night() {
    const theme = this._config.illustration_theme;
    if (theme === "night" || theme === "day") return theme === "night";
    return this._dark();
  }

  // Unique per card: the SVG ids of several cards on one page never clash.
  _id() {
    this._uid ||= Math.random().toString(36).slice(2, 8);
    return this._uid;
  }

  _tone(m) {
    return this.constructor.tones[m.state] || "grey";
  }

  _title(m) {
    return this._config.title || m.name || this._t("title");
  }

  _subHtml(m) {
    return this._config.show_subtitle !== false && m.sub ? `<div class="subt">${rcEsc(m.sub)}</div>` : "";
  }

  // The header: the illustrated banner, or the plain one (`illustration: false`). `mini`: the class of its card.
  _header(m) {
    const c = this._config;
    const nav = c.navigation_path;
    const link = nav ? ' role="link" tabindex="0"' : "";
    const pill = m.pill ? rcEsc(m.pill) : "";
    const badge = `<div class="badge"><ha-icon icon="${this.constructor.icon}"></ha-icon></div>`;
    const title = `<div class="title">${rcEsc(this._title(m))}</div>`;
    if (c.illustration === false) {
      const chip = pill ? `<span class="pill" title="${pill}" aria-label="${pill}"><span class="pt">${pill}</span></span>` : "";
      return `<div class="head${nav ? " nav" : ""}"${link}>${badge}<div class="tt"><div class="trow">${title}${chip}</div>${this._subHtml(m)}</div></div>`;
    }
    const night = this._night();
    const { svg, sky, ground } = this._scene(m, night, `s${this._id()}`);
    const chip = pill ? `<span class="bpill" title="${pill}" aria-label="${pill}"><span class="bdot"></span><span class="bpt">${pill}</span></span>` : "";
    return `
      <div class="banner${night ? " night" : ""}" style="background:linear-gradient(${sky[0]},${sky[1]});--g1:${ground[0]};--g2:${ground[1]}">
        <svg class="room" viewBox="150 4 230 80" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">${svg}</svg>
        <div class="head${nav ? " nav" : ""}"${link}>${badge}<div class="tt"><div class="trow">${title}${chip}</div>${this._subHtml(m)}</div></div>
        <div class="ground"></div>
      </div>`;
  }

  // A pill on a line of its own leaves it for a moment to be measured: the card keeps the height it had before the
  // drawing meanwhile, or a page scrolled to its end would move up.
  _fitPill() {
    const { style } = this;
    if (style) style.minHeight = `${this._fitHeight || 0}px`;
    // The mini card's zoom button takes its room on the title's row: there before the pill is measured.
    this._addZoom?.();
    this._measurePill();
    if (!style) return;
    style.minHeight = "";
    this._fitHeight = this.offsetHeight;
  }

  // The status pill's place, on the banner and on the plain header (see scPlacePill).
  _measurePill() {
    for (const row of this.shadowRoot?.querySelectorAll?.(".trow") || []) {
      const banner = row.closest(".banner");
      scPlacePill(banner || row.closest(".head"), row, banner?.querySelector(".ground"));
    }
  }

  _stat(label, value, unit = "", tone = "", sub = "") {
    return `<div class="sb${tone ? ` t-${tone}` : ""}"><span class="sl">${rcEsc(label)}</span><span class="sv">${rcEsc(value)}${unit ? ` <small>${rcEsc(unit)}</small>` : ""}</span>${sub ? `<span class="ss">${rcEsc(sub)}</span>` : ""}</div>`;
  }

  _sec(title, right = "") {
    return `<div class="sh"><span class="st">${rcEsc(title)}</span><span class="tot">${rcEsc(right)}</span></div>`;
  }

  // A folded section: its title and a summary; chevron right folded, down unfolded. `body` is only built once open.
  _fold(key, title, right, body) {
    const open = this._open.has(key);
    return `<div class="fold"><button class="fh" data-fold="${key}" data-k="f-${key}" aria-expanded="${open}"><span class="st">${rcEsc(title)}</span><span class="tot">${rcEsc(right)}</span><ha-icon icon="${open ? "mdi:chevron-down" : "mdi:chevron-right"}"></ha-icon></button>${open ? body() : ""}</div>`;
  }

  // One tile: a tinted pastille, the name in bold, the state line in its colour and, at the right, `end` (HTML).
  _tile(icon, name, state, tone, { id = "", end = "" } = {}) {
    const tag = id ? "button" : "div";
    return `<${tag} class="ct t-${tone}"${id ? ` data-id="${rcEsc(id)}"` : ""}><span class="ci"><ha-icon icon="${rcEsc(icon)}"></ha-icon></span><span class="cx"><span class="cn">${rcEsc(name)}</span><span class="cs">${rcEsc(state)}</span></span>${end}</${tag}>`;
  }

  // Writes the card, the same <ha-card> from one draw to the next: a new one stays empty until its own first render, a
  // moment later, and measuring the status pill or giving the focus back in between would lay the page out without the
  // card, which moves its scroll position.
  _fill(className, html) {
    const card = this.shadowRoot.querySelector("ha-card");
    if (!card) {
      this.shadowRoot.innerHTML = `<style>${RC_BASE_STYLES}${this.constructor.styles}</style><ha-card class="${className}">${html}</ha-card>`;
      return;
    }
    card.className = className;
    rcMorph(card, html);
  }

  _shell(m, cls, html) {
    this._fill(`${cls} tone t-${this._tone(m)}${this._dark() ? " dk" : ""}`, html);
  }

  // The keyboard focus kept on the control that replaced the one redrawn (by its data-k).
  _wire(key) {
    const root = this.shadowRoot;
    if (this._config.navigation_path) rcBindNav(root.querySelector(".head"), this._config.navigation_path);
    for (const b of root.querySelectorAll("[data-id]") || []) rcOn(b, "click", () => rcMoreInfo(this, b.dataset.id));
    for (const b of root.querySelectorAll("[data-fold]") || [])
      rcOn(b, "click", () => {
        const k = b.dataset.fold;
        if (!this._open.delete(k)) this._open.add(k);
        this._redraw();
      });
    this._bindAfter(root);
    if (key) root.querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true });
    this._fitPill();
  }

  _focusKey() {
    return this._byPointer ? null : this.shadowRoot.activeElement?.dataset?.k;
  }

  _draw(m) {
    if (!this._changed([m, [...this._open], this._night(), this._dark()])) return;
    const key = this._focusKey();
    this._shell(m, "", this._header(m) + (m.hint ? `<div class="hint">${rcEsc(m.hint)}</div>` : this._body(m)));
    this._wire(key);
  }

  _drawMini(m) {
    if (!this._changed(["mini", m, this._night(), this._dark()])) return;
    const key = this._focusKey();
    this._shell(m, this._config.illustration === false ? "" : "bn", `${this._header(m)}${m.hint ? "" : this._miniBody(m)}`);
    this._wire(key);
  }

  static styles = `
    .tone { --c: var(--t); }
    .tt { flex: 1 1 0; min-width: 5ch; display: flex; flex-direction: column; }
    .tt .title { flex: none; }
    .subt { font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    :host([hide-title]) .head .tt { visibility: hidden; }
    .hint { margin-top: 10px; border-radius: 10px; padding: 10px 12px; font-size: 13px; color: var(--secondary-text-color); background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .sb { display: flex; flex-direction: column; min-width: 0; padding: 8px 10px; border-radius: 10px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .sl { font-size: 11px; color: var(--secondary-text-color); overflow-wrap: anywhere; }
    .sv { font-size: 16px; font-weight: 700; color: var(--primary-text-color); }
    .sb[class*="t-"] .sv { color: color-mix(in srgb, var(--t) 80%, var(--primary-text-color)); }
    .ss { font-size: 11px; color: var(--secondary-text-color); overflow-wrap: anywhere; }
    .sh { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 0 2px 8px; }
    .st { font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--secondary-text-color); }
    /* Tiles: calm, 10 px, a tinted pastille, the name in bold, the state line in its colour, a status dot. */
    .cg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
    .cg > .ct:only-child { grid-column: 1 / -1; }
    .ct { all: unset; position: relative; cursor: pointer; min-width: 0; box-sizing: border-box; display: flex; align-items: center; gap: 10px;
          padding: 10px; border-radius: 10px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .ct:not([data-id]) { cursor: default; }
    .ct:focus-visible, .btn:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .ci { flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; color: var(--t); background: color-mix(in srgb, var(--t) 16%, transparent); }
    .ci ha-icon { --mdc-icon-size: 18px; }
    .cx { display: flex; flex-direction: column; min-width: 0; padding-right: 8px; }
    .cn { font-size: 13px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cs { font-size: 12px; font-weight: 500; margin-top: 1px; color: color-mix(in srgb, var(--t) 70%, var(--primary-text-color)); overflow-wrap: anywhere; }
    .fh { all: unset; cursor: pointer; display: flex; align-items: center; gap: 4px; width: 100%; box-sizing: border-box; padding: 2px 0; }
    .fh:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 4px; }
    .fh ha-icon { --mdc-icon-size: 18px; color: var(--secondary-text-color); }
    .tot { margin-left: auto; font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    /* Actions: outlined, never filled. */
    .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .btn { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 0 12px; box-sizing: border-box; border-radius: 999px;
           font-size: 12px; font-weight: 500; color: var(--primary-text-color); background: transparent;
           border: 1px solid color-mix(in srgb, var(--primary-text-color) 18%, transparent); }
    .btn:hover { background: color-mix(in srgb, var(--c) 8%, transparent); }
    .btn ha-icon { --mdc-icon-size: 16px; color: var(--c); }
    /* Status pill right after the title (see scPlacePill). */
    .trow { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .trow > .title { flex: 0 1 auto; min-width: 0; }
    .trow > .bpill, .trow > .pill { flex: none; max-width: none; }
    :host([hide-title]) .trow .title { visibility: hidden; }
    .head:has(.trow) { flex-wrap: nowrap; }
    .head:has(.trow)::after { content: none; }
    .bpill { display: inline-flex; align-items: center; gap: 4px; min-width: 0; box-sizing: border-box; overflow: hidden;
             white-space: nowrap; padding: 1px 8px; border-radius: 12px; font-size: 11px; font-weight: 500; line-height: 16px;
             background: color-mix(in srgb, var(--c) 18%, rgba(255,255,255,.78)); color: color-mix(in srgb, var(--c) 45%, #2a2118); }
    .banner.night .bpill { background: color-mix(in srgb, var(--c) 30%, rgba(8,18,38,.55)); color: color-mix(in srgb, var(--c) 35%, #ffffff); }
    .bdot { width: 7px; height: 7px; border-radius: 50%; background: var(--c); flex: none; }
    .bpt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    [data-wrap] .trow { display: contents; }
    [data-wrap] .trow > .bpill, [data-wrap] .trow > .pill { order: 9; align-self: flex-start; max-width: 100%; margin-top: 3px; }
    .banner[data-wrap] .trow > .bpill { max-width: calc(100cqw - 80px); }
    [data-wrap] .subt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    [data-dot] .bpill { padding: 0; background: none; }
    [data-dot] .bpt, [data-dot] .trow > .pill .pt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    [data-dot] .trow > .pill { padding: 0; width: 18px; height: 18px; justify-content: center; background: none; }
    [data-dot] .trow > .pill::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
    @container (max-width: 200px) {
      .bpill { padding: 0; background: none; }
      .bpt, .trow > .pill .pt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      .trow > .pill { padding: 0; width: 18px; height: 18px; justify-content: center; background: none; }
      .trow > .pill::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
    }
    /* The mini card: the banner alone. */
    ha-card.bn { padding: 0; }
    .t-green { --t: #2f9e44; } .t-amber { --t: #d9730d; } .t-blue { --t: #2f6fc4; } .t-cyan { --t: #0b8199; } .t-violet { --t: #7452c8; }
    .t-red { --t: var(--rc-alert); } .t-grey { --t: var(--rc-idle); }
    .fold { margin-top: 10px; }
    .sv small { font-size: 12px; font-weight: 500; color: var(--secondary-text-color); }
    .sh { margin-top: 12px; }
    .big { display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; margin: 12px 2px 0; }
    .bv { font-size: 32px; font-weight: 700; letter-spacing: -.02em; line-height: 1.1; color: var(--primary-text-color); }
    .bv small { font-size: 15px; font-weight: 500; letter-spacing: 0; }
    .bl, .mut { font-size: 12px; color: var(--secondary-text-color); }
    .br { text-align: right; } .br b { display: block; font-size: 15px; color: var(--primary-text-color); }
    .end b { display: block; font-size: 14px; }
    .bv[class*="t-"], .br b.gn, .end b.gn { color: color-mix(in srgb, var(--t) 80%, var(--primary-text-color)); }
    .ct .btn ha-icon { color: var(--t); }
    .g3, .g2 { display: grid; gap: 8px; grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 10px; }
    .g2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .g2 > :only-child, .g3 > :only-child { grid-column: 1 / -1; }
    .list { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
    .cx { flex: 1; }
    .end { flex: none; text-align: right; }
    .fh ha-icon { margin-left: 2px; }
    .fh .tot { margin-left: auto; }
    .bn .mbody { padding: 0 12px 12px; }
    .lg { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 8px 2px 0; font-size: 12px; color: var(--secondary-text-color); }
    .lg span { display: inline-flex; align-items: center; gap: 5px; }
    .lg i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
    svg text { font-family: inherit; }
    /* Illustrated header (banner): 90 px, edge to edge, the title at the left, the scene at the right, a 6 px ground
       strip at the bottom. The scene's landscape runs on under the title (the svg is not clipped). */
    .banner { position: relative; display: flex; height: 90px; margin: -12px -12px 0; overflow: hidden;
              --bt: #1d2330; --bs: #3f4857; --ic: color-mix(in srgb, var(--c) 85%, #1d2330); --sw: 230px; --sh: 80px; }
    .banner.night { --bt: #fff; --bs: rgba(255,255,255,.8); --ic: color-mix(in srgb, var(--c) 65%, #fff); }
    .banner .head { position: relative; z-index: 1; flex: 1; min-width: 0; height: 84px; box-sizing: border-box; padding: 0 calc(var(--sw) * .7 + 4px) 0 14px; flex-wrap: nowrap; }
    .banner .head::after { content: none; }
    .banner .badge { color: var(--ic); background: rgba(255,255,255,.88); box-shadow: 0 1px 2px rgba(20,30,50,.12); }
    .banner.night .badge { background: rgba(20,26,40,.8); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); }
    .banner .title { color: var(--bt); }
    .banner .subt { color: var(--bs); }
    .banner .room { position: absolute; right: 0; bottom: 6px; width: var(--sw); height: var(--sh); overflow: visible; }
    .banner .ground { position: absolute; left: 0; right: 0; bottom: 0; height: 6px; background: var(--g1); box-shadow: inset 0 1px 0 var(--g2); }
    /* The mini card's expand / collapse button: 24 px, frosted, 5 px from the banner's top right corner. */
    .banner .zoom { position: absolute; z-index: 2; top: 5px; right: 5px; width: 24px; height: 24px; margin: 0; color: #1d2330;
                    background: rgba(255,255,255,.7); box-shadow: inset 0 0 0 1px rgba(255,255,255,.8); backdrop-filter: blur(4px); }
    .banner.night .zoom { color: #fff; background: rgba(20,26,40,.6); box-shadow: inset 0 0 0 1px rgba(255,255,255,.22); }
    .banner .zoom:hover { background: rgba(255,255,255,.88); color: #1d2330; }
    .banner.night .zoom:hover { background: rgba(20,26,40,.8); color: #fff; }
    ha-card.bn > .banner { margin: 0; }
    /* Narrower cards: the scene is drawn smaller. */
    @container (max-width: 420px) { .banner { --sw: 195px; --sh: 68px; } }
    @container (max-width: 340px) { .banner { --sw: 144px; --sh: 50px; } }
    @container (max-width: 260px) { .banner { --sw: 92px; --sh: 32px; } }
    @container (max-width: 300px) { .g2, .g3 { grid-template-columns: minmax(0, 1fr); } }
  `;
}
