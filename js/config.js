// Site-wide constants for the Mountain View observing program.
// Times are Pacific Standard Time. Both lab dates fall after the
// United States returns to standard time (November 1, 2026), so the
// offset is UTC−8 all day on both dates. The browser time zone is never used.

export const LOCATION = {
  name: "Mountain View, California",
  latitude: 37.3861,
  longitude: -122.0839,
  timeZone: "America/Los_Angeles",
  utcOffsetHours: -8,
  zoneLabel: "PST (UTC−8)"
};

export const POLE_HEIGHT_M = 1;

export const DATES = [
  {
    id: "nov8",
    iso: "2026-11-08",
    label: "November 8",
    full: "November 8, 2026",
    year: 2026,
    month: 11,
    day: 8,
    color: "#e0a84a"
  },
  {
    id: "nov22",
    iso: "2026-11-22",
    label: "November 22",
    full: "November 22, 2026",
    year: 2026,
    month: 11,
    day: 22,
    color: "#9ed4f2"
  }
];

export const DATE_BY_ID = Object.fromEntries(DATES.map((date) => [date.id, date]));
export const DATE_BY_ISO = Object.fromEntries(DATES.map((date) => [date.iso, date]));
