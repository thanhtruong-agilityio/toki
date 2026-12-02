// The cases of the Intl check (TOKI-151, R1 to R6). Plain data: each case has an
// id that starts with the marker below, the function it calls and its
// arguments (JSON values only). The same file is read under Node, to write the
// expected results, and on Hermes, to compare with them.

/** Every case id starts with this text; a release bundle must not hold it (R12). */
export const CASE_ID_MARKER = "toki-intl-case";

/** Largest instant a Date can hold; `packages/shared` does not export it. */
const MAX_INSTANT = 8_640_000_000_000_000;

export type CaseFunction =
  | "formatTime"
  | "formatDate"
  | "formatDay"
  | "formatDateTime"
  | "zonedParts"
  | "utcOffsetMinutes"
  | "atLocalTime"
  | "isValidTimeZone"
  | "validateDateTime"
  | "validateDateNotPast"
  | "quickTimeChoices"
  | "formatNumber"
  | "collatorCompare";

export interface IntlCase {
  id: string;
  fn: CaseFunction;
  args: unknown[];
  /** R6: shown and logged, but a difference from Node is not a failure. */
  recordOnly?: true;
}

const DAY_WORDS = {
  today: "Today",
  tomorrow: "Tomorrow",
  yesterday: "Yesterday",
};
/** The fixed "now" of every case that needs one: 15 June 2026, 12:00 UTC. */
const NOW = Date.UTC(2026, 5, 15, 12, 0);
const MINUTE = 60_000;

const BAD_ZONES = ["Mars/Phobos", "", "+07:00"];

/**
 * The offset of each good zone in minutes, on the three dates of R4 that are
 * not a change (31 Dec 2026, 1 Jan 2027, 29 Feb 2028). Written by hand so no
 * case reads Intl to build its own input.
 */
const ZONES: { zone: string; winter: number; changes: number[] }[] = [
  { zone: "Asia/Ho_Chi_Minh", winter: 7 * 60, changes: [] },
  { zone: "Asia/Kolkata", winter: 5 * 60 + 30, changes: [] },
  { zone: "Asia/Kathmandu", winter: 5 * 60 + 45, changes: [] },
  // Each change of 2026: 29 Mar and 25 Oct; 8 Mar and 1 Nov; 4 Apr and 3 Oct; 4 Apr and 26 Sep.
  { zone: "Europe/London", winter: 0, changes: [1774746000000, 1792890000000] },
  {
    zone: "America/New_York",
    winter: -5 * 60,
    changes: [1772953200000, 1793512800000],
  },
  {
    zone: "Australia/Lord_Howe",
    winter: 11 * 60,
    changes: [1775314800000, 1791041400000],
  },
  {
    zone: "Pacific/Chatham",
    winter: 13 * 60 + 45,
    changes: [1775311200000, 1790431200000],
  },
  { zone: "Etc/UTC", winter: 0, changes: [] },
];

/** Offset on 29 Feb 2028, in the northern winter and southern summer. */
const FEB_2028: Record<string, number> = {
  "Asia/Ho_Chi_Minh": 7 * 60,
  "Asia/Kolkata": 5 * 60 + 30,
  "Asia/Kathmandu": 5 * 60 + 45,
  "Europe/London": 0,
  "America/New_York": -5 * 60,
  "Australia/Lord_Howe": 11 * 60,
  "Pacific/Chatham": 13 * 60 + 45,
  "Etc/UTC": 0,
};

const cases: IntlCase[] = [];
let counter = 0;

function add(fn: CaseFunction, args: unknown[], recordOnly?: true): void {
  counter += 1;
  const id = `${CASE_ID_MARKER}-${String(counter).padStart(4, "0")}-${fn}`;
  cases.push(recordOnly ? { id, fn, args, recordOnly } : { id, fn, args });
}

function context(timeZone: string, language: string) {
  return { now: NOW, timeZone, language, dayWords: DAY_WORDS };
}

// R4: the instants of each good zone.
for (const { zone, winter, changes } of ZONES) {
  const instants = [
    Date.UTC(2026, 11, 31, 23, 59) - winter * MINUTE,
    Date.UTC(2027, 0, 1, 0, 0) - winter * MINUTE,
    Date.UTC(2028, 1, 29, 12, 0) - (FEB_2028[zone] ?? 0) * MINUTE,
    0,
    -400 * 86_400_000,
    MAX_INSTANT,
  ];
  for (const change of changes) {
    instants.push(change - MINUTE, change, change + MINUTE);
  }
  for (const at of instants) {
    add("formatTime", [at, zone]);
    add("zonedParts", [at, zone]);
    add("utcOffsetMinutes", [at, zone]);
    for (const language of ["en", "vi"]) {
      add("formatDate", [at, context(zone, language)]);
      add("formatDateTime", [at, context(zone, language)]);
    }
    add("formatDay", [at, context(zone, "en")]);
  }
  // The same instant in the "day" words of yesterday, today and tomorrow.
  for (const dayOffset of [-1, 0, 1]) {
    add("formatDay", [NOW + dayOffset * 86_400_000, context(zone, "en")]);
  }
}

// The bad zone names: every function that takes a zone answers null or throws.
for (const zone of BAD_ZONES) {
  add("formatTime", [0, zone]);
  add("zonedParts", [0, zone]);
  add("utcOffsetMinutes", [0, zone]);
  add("formatDate", [0, context(zone, "en")]);
  add("formatDay", [0, context(zone, "en")]);
  add("formatDateTime", [0, context(zone, "en")]);
  add("atLocalTime", [NOW, zone, 0, "09:00"]);
  add("quickTimeChoices", [NOW, zone]);
  add("validateDateTime", [
    { date: "2027-01-01", time: "09:00" },
    { now: NOW, timeZone: zone },
  ]);
  add("validateDateNotPast", ["2027-01-01", { now: NOW, timeZone: zone }]);
}

// isValidTimeZone: the good zones, the bad names and two spellings.
for (const { zone } of ZONES) add("isValidTimeZone", [zone]);
for (const zone of [...BAD_ZONES, "asia/ho_chi_minh", "UTC", "Etc/GMT+12"]) {
  add("isValidTimeZone", [zone]);
}

// atLocalTime: each good zone, today and tomorrow, at four times; and at each
// change instant of the zones whose clocks change.
for (const { zone, changes } of ZONES) {
  for (const now of [NOW, ...changes]) {
    for (const dayOffset of [0, 1]) {
      for (const time of ["00:00", "02:30", "09:00", "15:00"]) {
        add("atLocalTime", [now, zone, dayOffset, time]);
      }
    }
  }
}
add("atLocalTime", [NOW, "Asia/Ho_Chi_Minh", 0, "24:00"]);
add("atLocalTime", [NOW, "Asia/Ho_Chi_Minh", 0.5, "09:00"]);

// quickTimeChoices: each good zone, at a morning, an evening and each change.
for (const { zone, changes } of ZONES) {
  for (const now of [
    Date.UTC(2026, 5, 15, 2, 0),
    Date.UTC(2026, 5, 15, 20, 0),
    ...changes,
  ]) {
    add("quickTimeChoices", [now, zone]);
  }
}

// validateDateTime and validateDateNotPast: the gap and the repeated hour of
// each zone whose clocks change, an ordinary time, and the failures.
const WALL_CASES: [string, string, string][] = [
  ["Europe/London", "2026-03-29", "01:30"],
  ["Europe/London", "2026-10-25", "01:30"],
  ["America/New_York", "2026-03-08", "02:30"],
  ["America/New_York", "2026-11-01", "01:30"],
  ["Australia/Lord_Howe", "2026-10-04", "02:15"],
  ["Australia/Lord_Howe", "2026-04-05", "01:45"],
  ["Pacific/Chatham", "2026-09-27", "02:50"],
  ["Pacific/Chatham", "2026-04-05", "02:50"],
  ["Asia/Ho_Chi_Minh", "2026-12-01", "09:00"],
  ["Asia/Kathmandu", "2026-12-01", "09:00"],
  ["Asia/Kolkata", "2020-01-01", "09:00"],
  ["Etc/UTC", "2028-02-29", "23:59"],
  ["Etc/UTC", "2027-02-29", "09:00"],
  ["Etc/UTC", "2027-01-01", "9:00"],
];
for (const [zone, date, time] of WALL_CASES) {
  add("validateDateTime", [
    { date, time },
    { now: NOW, timeZone: zone },
  ]);
  add("validateDateNotPast", [date, { now: NOW, timeZone: zone }]);
}
add("validateDateTime", [
  { date: null, time: "09:00" },
  { now: NOW, timeZone: "Etc/UTC" },
]);
add("validateDateTime", [
  { date: "2027-01-01", time: "" },
  { now: NOW, timeZone: "Etc/UTC" },
]);
add("validateDateNotPast", [null, { now: NOW, timeZone: "Etc/UTC" }]);
add("validateDateNotPast", [
  "2026-06-15",
  { now: NOW, timeZone: "Asia/Ho_Chi_Minh" },
]);
add("validateDateNotPast", [
  "2026-06-15",
  { now: NOW, timeZone: "Pacific/Chatham" },
]);

// R5: formatNumber in both languages.
for (const language of ["en", "vi"]) {
  for (const value of [0, 999, 1000, 1234567, -42, 3.5]) {
    add("formatNumber", [language, value]);
  }
}

// R6: Intl.Collator, record-only. client-core sorts names with it.
for (const [a, b] of [
  ["a", "á"],
  ["đ", "d"],
  ["Ánh", "anh"],
]) {
  add("collatorCompare", [a, b], true);
}

export const INTL_CASES: readonly IntlCase[] = cases;
