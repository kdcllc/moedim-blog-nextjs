// Pure biblical-feast calendar: Hebrew calendar arithmetic (Dershowitz-Reingold fixed-day algorithm) and the feast list.
// No imports and no environment access (no clock): callers pass in "today". Types live in calendar.d.mts.
// Month numbering is biblical: 1 = Nisan ... 6 = Elul, 7 = Tishrei ... 12 = Adar (Adar I in leap years), 13 = Adar II.

export const APPOINTED_TIMES_POST = "messianic-perspectives-the-lords-appointed-times";

const MIN_HEBREW_YEAR = 5660;
const MAX_HEBREW_YEAR = 5961;
const MIN_GREGORIAN_YEAR = 1900;
const MAX_GREGORIAN_YEAR = 2200;
const DAY_MS = 86400000;
const HEBREW_EPOCH = -1373427; // R.D. of 1 Tishrei, year 1
const UNIX_EPOCH_RD = 719163; // R.D. of 1970-01-01
const ADAR = 12;
const ADAR_II = 13;

function feast(id, name, hebrewName, reference, month, day, days, group, summary, postSlugs = [], evening = "before") {
  return Object.freeze({ id, name, hebrewName, reference, month, day, days, group, summary, postSlugs: Object.freeze(postSlugs), evening });
}

export const FEASTS = Object.freeze([
  feast("passover", "Passover", "פסח", "Leviticus 23:5", 1, 14, 1, "appointed",
    "The Lord's Passover at twilight on 14 Nisan, remembering the lamb and Israel's deliverance from Egypt.",
    ["messianic-perspectives-passover-2017"], "of"),
  feast("unleavened-bread", "Feast of Unleavened Bread", "חג המצות", "Leviticus 23:6–8", 1, 15, 7, "appointed",
    "Seven days of eating unleavened bread, beginning the day after Passover."),
  feast("firstfruits", "Firstfruits", "יום הבכורים", "Leviticus 23:9–14", 1, 16, 1, "appointed",
    "The offering of the first sheaf of the barley harvest; some count it from the Sunday after Passover."),
  feast("shavuot", "Shavuot (Feast of Weeks)", "שבועות", "Leviticus 23:15–21", 3, 6, 1, "appointed",
    "The harvest festival fifty days after Firstfruits, also remembered as the giving of the Torah."),
  feast("yom-teruah", "Yom Teruah (Feast of Trumpets)", "יום תרועה", "Leviticus 23:23–25", 7, 1, 1, "appointed",
    "A day of trumpet blasts and holy convocation on the first day of the seventh month."),
  feast("yom-kippur", "Yom Kippur (Day of Atonement)", "יום כיפור", "Leviticus 23:26–32", 7, 10, 1, "appointed",
    "The day of atonement, set apart for fasting, repentance and rest.",
    ["yom_kippur_and_messiah_of_israel"]),
  feast("sukkot", "Sukkot (Feast of Tabernacles)", "סוכות", "Leviticus 23:33–43", 7, 15, 7, "appointed",
    "Seven days of dwelling in booths to remember God's provision in the wilderness.",
    ["sukkot"]),
  feast("shemini-atzeret", "Shemini Atzeret (The Eighth Day)", "שמיני עצרת", "Leviticus 23:36", 7, 22, 1, "appointed",
    "A solemn assembly on the eighth day, closing the feast season."),
  feast("hanukkah", "Hanukkah (Feast of Dedication)", "חנוכה", "John 10:22", 9, 25, 8, "other",
    "Eight days remembering the rededication of the Temple, marked by lighting the lights.",
    ["hanukkah-feast-of-dedication", "story_of_hanukkah"]),
  feast("purim", "Purim", "פורים", "Esther 9:20–22", ADAR, 14, 1, "other",
    "The day Esther and Mordecai's people were delivered, kept on 14 Adar (Adar II in a leap year)."),
]);

function isInt(value) {
  return typeof value === "number" && Number.isInteger(value);
}

export function isLeapYear(hebrewYear) {
  return (((7 * hebrewYear + 1) % 19) + 19) % 19 < 7;
}

function elapsedDays(year) {
  const months = Math.floor((235 * year - 234) / 19);
  const parts = 12084 + 13753 * months;
  const days = 29 * months + Math.floor(parts / 25920);
  return (3 * (days + 1)) % 7 < 3 ? days + 1 : days;
}

function newYear(year) {
  const ny0 = elapsedDays(year - 1);
  const ny1 = elapsedDays(year);
  const ny2 = elapsedDays(year + 1);
  const correction = ny2 - ny1 === 356 ? 2 : ny1 - ny0 === 382 ? 1 : 0;
  return HEBREW_EPOCH + ny1 + correction;
}

function lastDayOfMonth(year, month) {
  if (month === 2 || month === 4 || month === 6 || month === 10 || month === ADAR_II) return 29;
  if (month === ADAR && !isLeapYear(year)) return 29;
  const length = newYear(year + 1) - newYear(year);
  if (month === 8 && length % 10 !== 5) return 29;
  if (month === 9 && length % 10 === 3) return 29;
  return 30;
}

function toFixed(year, month, day) {
  const lastMonth = isLeapYear(year) ? ADAR_II : ADAR;
  let total = newYear(year) + day - 1;
  if (month < 7) {
    for (let m = 7; m <= lastMonth; m++) total += lastDayOfMonth(year, m);
    for (let m = 1; m < month; m++) total += lastDayOfMonth(year, m);
  } else {
    for (let m = 7; m < month; m++) total += lastDayOfMonth(year, m);
  }
  return total;
}

export function hebrewToGregorian(hebrewYear, month, day) {
  if (!isInt(hebrewYear) || !isInt(month) || !isInt(day)) return null;
  if (hebrewYear < MIN_HEBREW_YEAR || hebrewYear > MAX_HEBREW_YEAR) return null;
  const lastMonth = isLeapYear(hebrewYear) ? ADAR_II : ADAR;
  if (month < 1 || month > lastMonth) return null;
  if (day < 1 || day > lastDayOfMonth(hebrewYear, month)) return null;
  return new Date((toFixed(hebrewYear, month, day) - UNIX_EPOCH_RD) * DAY_MS);
}

export function feastOccurrences(gregorianYear) {
  if (!isInt(gregorianYear) || gregorianYear < MIN_GREGORIAN_YEAR || gregorianYear > MAX_GREGORIAN_YEAR) return [];
  const found = [];
  FEASTS.forEach((item, order) => {
    const hebrewYear = item.month < 7 || item.id === "purim" ? gregorianYear + 3760 : gregorianYear + 3761;
    const month = item.id === "purim" && isLeapYear(hebrewYear) ? ADAR_II : item.month;
    const start = hebrewToGregorian(hebrewYear, month, item.day);
    if (!start) return;
    found.push({ id: item.id, start, end: new Date(start.getTime() + (item.days - 1) * DAY_MS), hebrewYear, order });
  });
  found.sort((a, b) => a.start.getTime() - b.start.getTime() || a.order - b.order);
  return found.map(({ order, ...rest }) => rest);
}

export function upcomingFeasts(today, count = 12) {
  if (!(today instanceof Date) || Number.isNaN(today.getTime())) return [];
  if (!isInt(count) || count < 1) return [];
  const day = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  if (Number.isNaN(day)) return [];
  const result = [];
  for (let year = today.getFullYear() - 1; year <= MAX_GREGORIAN_YEAR && result.length < count; year++) {
    for (const occurrence of feastOccurrences(year)) {
      if (occurrence.end.getTime() < day) continue;
      const inProgress = occurrence.start.getTime() < day;
      const daysUntil = inProgress ? 0 : Math.round((occurrence.start.getTime() - day) / DAY_MS);
      result.push({ ...occurrence, inProgress, daysUntil });
    }
  }
  return result.slice(0, count);
}

function isValidDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

export function eveningBefore(start) {
  if (!isValidDate(start)) return new Date(NaN);
  return new Date(start.getTime() - DAY_MS);
}

export function startEvening(feastId, start) {
  if (!isValidDate(start)) return new Date(NaN);
  const item = FEASTS.find((candidate) => candidate.id === feastId);
  return item && item.evening === "of" ? start : eveningBefore(start);
}
