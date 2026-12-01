/** Identifier of a feast in FEASTS. */
export type FeastId =
  | "passover"
  | "unleavened-bread"
  | "firstfruits"
  | "shavuot"
  | "yom-teruah"
  | "yom-kippur"
  | "sukkot"
  | "shemini-atzeret"
  | "hanukkah"
  | "purim";

/** A feast definition. `month` uses biblical numbering (1 = Nisan ... 7 = Tishrei ... 12 = Adar, 13 = Adar II); purim is stored as 12 and moves to 13 in a leap year. */
export interface Feast {
  readonly id: FeastId;
  readonly name: string;
  readonly hebrewName: string;
  readonly reference: string;
  readonly month: number;
  readonly day: number;
  readonly days: number;
  readonly group: "appointed" | "other";
  readonly summary: string;
  readonly postSlugs: readonly string[];
  /** "of": starts the same evening of its first day (passover); "before": starts at sundown the evening before. */
  readonly evening: "of" | "before";
}

/** One occurrence of a feast; `start`/`end` are UTC-midnight dates of the first and last daytime. */
export interface FeastOccurrence {
  id: FeastId;
  start: Date;
  end: Date;
  hebrewYear: number;
}

/** An occurrence relative to a given "today". */
export interface UpcomingFeast extends FeastOccurrence {
  inProgress: boolean;
  daysUntil: number;
}

/** Slug of the page that introduces the appointed times. */
export const APPOINTED_TIMES_POST: "messianic-perspectives-the-lords-appointed-times";

/** The feasts in calendar order. */
export const FEASTS: readonly Feast[];

/** True when the Hebrew year is a leap year (13 months). */
export function isLeapYear(hebrewYear: number): boolean;

/** UTC-midnight Date of the civil day whose daytime is the Hebrew date; null for hebrew years outside 5660-5961 or invalid or non-integer input. */
export function hebrewToGregorian(hebrewYear: number, month: number, day: number): Date | null;

/** Every feast whose first day falls in the Gregorian year (1900-2200), sorted by start then FEASTS order; [] outside the range or for non-integers. */
export function feastOccurrences(gregorianYear: number): FeastOccurrence[];

/** The next `count` occurrences ending on or after the local calendar day of `today` (in-progress included); [] for an invalid Date. */
export function upcomingFeasts(today: Date, count?: number): UpcomingFeast[];

/** The Date one day before `start`; an invalid `start` returns an Invalid Date. */
export function eveningBefore(start: Date): Date;

/** `start` for a feast whose evening is "of", otherwise the day before `start`; an invalid `start` returns an Invalid Date. */
export function startEvening(feastId: FeastId, start: Date): Date;
