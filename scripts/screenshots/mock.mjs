// The mock family of the screenshots and animations: three people and a cat, as the integration sends them
// (`medication/subscribe`). The clock is fixed, so that a capture only changes when the card does.
export const SCENE_NAMES = ["due", "now", "missed", "done"];

const WEEK = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
const TODAY = WEEK[1];

const medicine = (id, name, form, dose, note, stock, box, days_left, until, low = false) => ({ id, name, form, dose, note, paused: false, per_day: 1, stock, box, days_left, until, low });

// The doses of a week: `plan` is [time, medicine], `past` the status of the doses up to now.
const doses = (plan, status) =>
  WEEK.flatMap((date) =>
    plan.map(([time, id]) => {
      const s = status(date, time, id);
      return { medicine: id, date, time, due: `${date}T${time}:00+01:00`, status: s, ...(s === "taken" ? { at: `${date}T${time.slice(0, 3)}04:00+01:00` } : {}) };
    }),
  );
const simple = (time, id, today) => doses([[time, id]], (date) => (date < TODAY ? "taken" : date === TODAY ? today : "later"));

export const pageScript = () => `(() => {
  const R = Date;
  const clock = { now: 0 };
  window.__clock = clock;
  window.Date = class extends R {
    constructor(...a) { super(...(a.length ? a : [clock.now])); }
    static now() { return clock.now; }
  };
  window.__connection = (hass) => ({ subscribeMessage: async (cb) => { cb({ people: hass.__ws.people }); return () => {}; } });
})();`;

export const setup = (s) => {
  const [clock, state] = { due: ["12:24", "later"], now: ["12:34", "due"], missed: ["14:10", "missed"], done: ["21:05", "taken"] }[s.scene ?? "due"];
  const plan = [["08:00", "vitamin"], ["08:00", "magnesium"], ["12:30", "iron"], ["20:00", "magnesium"], ["20:00", "drops"]];
  const alex = {
    id: "alex",
    name: "Alex",
    kind: "person",
    today: TODAY,
    week: WEEK[0],
    adherence: { taken: 144, total: 150 },
    medicines: [
      medicine("vitamin", "Vitamin D", "capsule", "1 capsule", "", 41, 60, 41, "2027-02-01"),
      medicine("magnesium", "Magnesium", "tablet", "1 tablet", "", 18, 60, 9, "2026-12-31", true),
      medicine("iron", "Iron", "capsule", "1 capsule", "with the meal", 22, 30, 22, "2027-01-13"),
      medicine("drops", "Eye drops", "drops", "1 per eye", "", null, null, null, null),
    ],
    doses: doses(plan, (date, time) => {
      if (date < TODAY) return time === "20:00" && state !== "taken" ? "missed" : "taken";
      if (date > TODAY || state === "taken") return date > TODAY ? "later" : "taken";
      return time === "08:00" ? "taken" : time === "12:30" ? state : "later";
    }),
  };
  const other = (id, name, kind, med, list) => ({ id, name, kind, today: TODAY, week: WEEK[0], adherence: { taken: 29, total: 30 }, medicines: [med], doses: list });
  const people = [
    alex,
    other("sam", "Sam", "person", medicine("s", "Zinc", "tablet", "1 tablet", "", 40, 60, 40, "2027-01-31"), simple("07:30", "s", "taken")),
    other("charlie", "Charlie", "person", medicine("c", "Allergy tablet", "tablet", "1 tablet", "", 26, 30, 26, "2027-01-17"), simple("19:00", "c", state === "taken" ? "taken" : "later")),
    other("nala", "Nala", "pet", medicine("n", "Drops", "drops", "2 drops", "", null, null, null, null), simple("08:00", "n", "taken")),
  ];
  return {
    hass: { language: "en", locale: { language: "en", time_format: "24" }, config: { time_zone: "Europe/Paris" }, entities: {}, states: {}, __ws: { people: s.alone ? [alex] : people, now: Date.parse(`${TODAY}T${clock}:00+01:00`) } },
    config: { shopping_list: "todo.shopping", ...s.config },
    open: s.open,
  };
};
