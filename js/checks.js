// Scientific and data-integrity checks. These run in Node and once in the browser.
// They do not draw the scene.

import { DATES, LOCATION, POLE_HEIGHT_M } from "./config.js";
import { DENSE_MINUTES, HALF_HOUR_MINUTES, SCHEDULE } from "./time.js";
import { julianDayAtUtcMidnight, solarNoonMinutes, solarPosition } from "./solar.js";
import { shadowGeometry } from "./shadow.js";
import {
  createDemonstrationDataset,
  createStellariumDataset,
  parseAngle,
  parseStellariumCsv,
  stellariumTemplateCsv
} from "./dataset.js";
import { analyzeDate } from "./analysis.js";

function close(actual, expected, tolerance) {
  return Math.abs(actual - expected) <= tolerance;
}

export function runChecks() {
  const failures = [];
  let count = 0;

  function check(condition, message) {
    count += 1;
    if (!condition) failures.push(message);
  }

  const at45 = shadowGeometry(45, 180, 1);
  check(at45.defined && close(at45.length, 1, 1e-12), "A 1 m pole at 45° should cast a 1 m shadow.");
  check(close(at45.azimuth, 0, 1e-12) && close(at45.north, 1, 1e-12) && close(at45.east, 0, 1e-12), "A Sun due south should cast a shadow due north.");

  const at30 = shadowGeometry(30, 180, 1);
  check(at30.defined && close(at30.length, Math.sqrt(3), 1e-12), "A 1 m pole at 30° should cast a √3 m shadow.");

  const eastSun = shadowGeometry(40, 90, 1);
  check(close(eastSun.azimuth, 270, 1e-12) && eastSun.east < 0 && close(eastSun.north, 0, 1e-12), "A Sun due east should cast a shadow due west.");

  const higher = shadowGeometry(60, 180, 1);
  const lower = shadowGeometry(25, 180, 1);
  check(higher.length < lower.length, "A higher solar altitude should produce a shorter shadow.");
  check(shadowGeometry(0, 180, 1).defined === false, "A Sun on the horizon should not produce a finite shadow.");
  check(shadowGeometry(-10, 90, 1).reason === "below-horizon", "A Sun below the horizon should be reported as such.");

  check(HALF_HOUR_MINUTES.length === 9, "The 30-minute schedule should contain 9 times.");
  check(DENSE_MINUTES.length === 31, "The one-minute midday schedule should contain 31 times.");
  check(SCHEDULE.length === 39 && new Set(SCHEDULE).size === 39, "Each date should have 39 unique observation times.");
  const overlap = HALF_HOUR_MINUTES.filter((minute) => DENSE_MINUTES.includes(minute));
  check(overlap.length === 1 && overlap[0] === 12 * 60, "12:00 PM should be the only time shared by both schedules.");
  check(SCHEDULE[0] === 10 * 60 && SCHEDULE[SCHEDULE.length - 1] === 14 * 60, "The window should run from 10:00 AM through 2:00 PM.");

  check(close(julianDayAtUtcMidnight(2000, 1, 1), 2451544.5, 1e-9), "Julian day for 2000-01-01 0:00 UTC should be 2451544.5.");

  const zoneA = Date.prototype.getTimezoneOffset;
  const hours = Date.prototype.getHours;
  Date.prototype.getTimezoneOffset = () => 0;
  Date.prototype.getHours = () => {
    throw new Error("local clock was consulted");
  };
  let first;
  let second;
  try {
    first = solarPosition({
      year: 2026, month: 11, day: 8, hour: 12, minute: 0, second: 0,
      latitude: LOCATION.latitude, longitude: LOCATION.longitude, utcOffsetHours: -8
    });
    Date.prototype.getTimezoneOffset = () => 540;
    second = solarPosition({
      year: 2026, month: 11, day: 8, hour: 12, minute: 0, second: 0,
      latitude: LOCATION.latitude, longitude: LOCATION.longitude, utcOffsetHours: -8
    });
  } catch (error) {
    failures.push(`Solar position should ignore the computer time zone (${error.message}).`);
  } finally {
    Date.prototype.getTimezoneOffset = zoneA;
    Date.prototype.getHours = hours;
  }
  if (first && second) {
    check(first.altitude === second.altitude && first.azimuth === second.azimuth, "Mountain View positions should not change with the computer time zone.");
  }

  DATES.forEach((date) => {
    const noon = solarNoonMinutes(date.year, date.month, date.day, LOCATION.longitude, LOCATION.utcOffsetHours);
    const hour = Math.floor(noon / 60);
    const minute = Math.floor(noon % 60);
    const second = (noon - Math.floor(noon)) * 60;
    const position = solarPosition({
      year: date.year,
      month: date.month,
      day: date.day,
      hour,
      minute,
      second,
      latitude: LOCATION.latitude,
      longitude: LOCATION.longitude,
      utcOffsetHours: LOCATION.utcOffsetHours
    });
    const expectedAltitude = 90 - LOCATION.latitude + position.declination;
    check(close(position.geometricAltitude, expectedAltitude, 0.05), `${date.iso} geometric noon altitude should match 90° − latitude + declination.`);
    check(close(position.azimuth, 180, 0.15), `${date.iso} solar noon should put the Sun due south.`);
    check(noon > 11 * 60 + 30 && noon < 12 * 60 + 20, `${date.iso} solar noon should fall inside the dense observing window.`);
    check(position.declination < 0, `${date.iso} solar declination should be south of the equator.`);
  });

  const morning = solarPosition({
    year: 2026, month: 11, day: 8, hour: 10, minute: 0, second: 0,
    latitude: LOCATION.latitude, longitude: LOCATION.longitude, utcOffsetHours: -8
  });
  const afternoon = solarPosition({
    year: 2026, month: 11, day: 8, hour: 14, minute: 0, second: 0,
    latitude: LOCATION.latitude, longitude: LOCATION.longitude, utcOffsetHours: -8
  });
  check(morning.azimuth < 180 && afternoon.azimuth > 180, "The Sun should be east of south at 10:00 AM and west of south at 2:00 PM.");

  const nov8 = solarPosition({
    year: 2026, month: 11, day: 8, hour: 12, minute: 0, second: 0,
    latitude: LOCATION.latitude, longitude: LOCATION.longitude, utcOffsetHours: -8
  });
  const nov22 = solarPosition({
    year: 2026, month: 11, day: 22, hour: 12, minute: 0, second: 0,
    latitude: LOCATION.latitude, longitude: LOCATION.longitude, utcOffsetHours: -8
  });
  check(nov22.declination < nov8.declination, "Declination should be further south on November 22 than on November 8.");
  check(nov8.declination < -15 && nov8.declination > -19, "November 8 declination should be near −17°.");
  check(nov22.declination < -18 && nov22.declination > -22, "November 22 declination should be near −20°.");

  const demo = createDemonstrationDataset();
  check(demo.validCount === 78, "Demonstration data should cover 78 scheduled observations.");
  check(demo.series.nov8.every((sample) => sample.source === "demonstration"), "Demonstration samples must be labeled as demonstration data.");
  check(!demo.series.nov8.some((sample) => sample.missing), "Demonstration mode should have a position at every scheduled time.");

  DATES.forEach((date) => {
    const analysis = analyzeDate(demo.series[date.id]);
    const noon = solarNoonMinutes(date.year, date.month, date.day, LOCATION.longitude, LOCATION.utcOffsetHours);
    check(analysis.minShadow.defined, `${date.iso} should have a minimum shadow.`);
    const nearest = Math.min(...analysis.minShadow.times.map((minutes) => Math.abs(minutes - noon)));
    check(nearest <= 2, `${date.iso} shortest sampled shadow should fall within 2 minutes of model solar noon.`);
    check(analysis.maxAltitude.times.every((minutes) => analysis.minShadow.times.includes(minutes)), `${date.iso} maximum altitude and minimum shadow should coincide in the smooth model.`);
  });

  const template = stellariumTemplateCsv();
  const templateRows = template.trim().split("\n");
  check(templateRows.length === 79, "The Stellarium template should have a header plus 78 rows.");
  const parsedTemplate = parseStellariumCsv(template);
  check(parsedTemplate.validCount === 0 && parsedTemplate.errors.length === 0, "A blank template should not invent Stellarium readings or report malformed rows.");
  const emptyStellarium = createStellariumDataset(parsedTemplate);
  check(emptyStellarium.series.nov8.every((sample) => sample.missing), "Blank Stellarium rows should stay missing.");
  check(
    emptyStellarium.series.nov8.every((sample, index) => sample.altitude !== demo.series.nov8[index].altitude),
    "Demonstration altitudes must not be copied into missing Stellarium rows."
  );

  const sexagesimal = parseAngle(`35°30'30"`);
  check(sexagesimal.value && close(sexagesimal.value, 35.508333333, 1e-9), "Degrees-minutes-seconds input should convert to decimal degrees.");
  const negative = parseAngle("-12°30'0\"");
  check(negative.value && close(negative.value, -12.5, 1e-12), "A negative altitude in DMS should keep its sign.");

  const partial = parseStellariumCsv([
    "date,time,altitude_deg,azimuth_deg",
    "2026-11-08,12:00 PM,45,180",
    "2026-11-08,10:00,30,100",
    "2026-11-08,10:00,31,100",
    "2026-11-08,10:30,bad,180",
    "2026-11-08,09:00,20,90",
    "2026-11-22,12:00,30°30'0\",180"
  ].join("\n"));
  const partialData = createStellariumDataset(partial);
  const noonSample = partialData.series.nov8.find((sample) => sample.minutes === 12 * 60);
  const morningSample = partialData.series.nov8.find((sample) => sample.minutes === 10 * 60);
  const halfHour = partialData.series.nov8.find((sample) => sample.minutes === 10 * 60 + 30);
  const laterNoon = partialData.series.nov22.find((sample) => sample.minutes === 12 * 60);
  check(noonSample && !noonSample.missing && noonSample.altitude === 45 && noonSample.source === "stellarium", "A valid Stellarium row should be used exactly.");
  check(close(noonSample.shadow.length, 1, 1e-12), "The 45° Stellarium altitude should still produce a 1 m shadow.");
  check(morningSample.missing, "Conflicting duplicate Stellarium rows should be rejected.");
  check(halfHour.missing, "A malformed altitude should not become an observation.");
  check(laterNoon && close(laterNoon.altitude, 30.5, 1e-12), "DMS altitudes in the CSV should be accepted.");
  check(partial.errors.length >= 2, "Duplicates and malformed values should be reported.");
  check(partialData.series.nov8.filter((sample) => !sample.missing).every((sample) => sample.source === "stellarium"), "Loaded observations should remain labeled Stellarium.");
  check(POLE_HEIGHT_M === 1, "The pole height used by the model should be 1 m.");

  return { failures, count };
}
