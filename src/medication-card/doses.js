// ── Doses ────────────────────────────────────────────────────────────────────
// What the card makes of a person's week, as sent by the integration (`medication/subscribe`): the moments of the
// day, the pillbox's compartments, the next dose and what is left to check. Read by the tests.

// The moments of the day, by the hour of the dose.
export const MD_MOMENTS = ["morning", "noon", "evening", "night"];
export const mdMoment = (time) => {
  const h = Number(String(time).slice(0, 2));
  return h >= 4 && h < 11 ? "morning" : h >= 11 && h < 16 ? "noon" : h >= 16 && h < 21 ? "evening" : "night";
};

// The day `add` days after a date (« 2026-12-22 »).
export const mdDay = (date, add) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + add)).toISOString().slice(0, 10);
};

// One word for a few doses: the most pressing status; « taken » once none is left.
export const mdStatus = (doses) => {
  const has = (s) => doses.some((d) => d.status === s);
  return !doses.length ? "empty" : (["missed", "due", "later"].find(has) ?? (has("taken") ? "taken" : "skipped"));
};

// The pillbox: a row per moment that has doses this week, seven compartments from Monday.
export const mdPillbox = (person) => {
  const days = Array.from({ length: 7 }, (_, i) => mdDay(person.week, i));
  const week = person.doses.filter((d) => d.date >= days[0] && d.date <= days[6]);
  const rows = MD_MOMENTS.map((moment) => {
    const mine = week.filter((d) => mdMoment(d.time) === moment);
    return { moment, cells: days.map((date) => mine.filter((d) => d.date === date)) };
  }).filter((r) => r.cells.some((c) => c.length));
  return { days, rows, all: days.map((date) => mdStatus(week.filter((d) => d.date === date))) };
};

// The doses to take next, all those planned at the same time: due ones first, else the next to come.
export const mdNext = (person) => {
  const open = person.doses.filter((d) => d.status === "due");
  const list = open.length ? open : person.doses.filter((d) => d.status === "later");
  return list.filter((d) => d.due === list[0].due);
};

// The missed doses of the last days, by day and moment, the latest first.
export const mdToCheck = (person) => {
  const groups = new Map();
  for (const d of person.doses) {
    if (d.status !== "missed") continue;
    const key = `${d.date}|${mdMoment(d.time)}`;
    if (!groups.has(key)) groups.set(key, { key, date: d.date, moment: mdMoment(d.time), doses: [] });
    groups.get(key).doses.push(d);
  }
  return [...groups.values()].reverse();
};

// Today in figures: the doses done with (taken or skipped) and all of them.
export const mdToday = (person) => {
  const mine = person.doses.filter((d) => d.date === person.today);
  return { done: mine.filter((d) => ["taken", "skipped"].includes(d.status)).length, total: mine.length, status: mdStatus(mine) };
};

// The medicine whose stock ends first; null when no stock is followed.
export const mdLowest = (person) => person.medicines.filter((x) => x.days_left != null).reduce((a, b) => (a && a.days_left <= b.days_left ? a : b), null);

// The people shown: all, or the ones named in the config (`person`: a name, an id, or a list of them).
export const mdPeople = (people, config) => {
  const wanted = (Array.isArray(config.person) ? config.person : [config.person]).filter(Boolean).map((x) => String(x).toLowerCase());
  return wanted.length ? people.filter((p) => wanted.includes(p.id.toLowerCase()) || wanted.includes(p.name.toLowerCase())) : people;
};
