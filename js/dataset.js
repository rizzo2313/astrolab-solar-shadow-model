// Demonstration calculations and Stellarium CSV observations stay in
// separate datasets. A missing Stellarium cell is never filled with a
// calculated Sun position.

import { DATES, DATE_BY_ISO, LOCATION, POLE_HEIGHT_M } from "./config.js";
import { solarPosition } from "./solar.js";
import { shadowGeometry } from "./shadow.js";
import { SCHEDULE, formatHHMM, lerpAngle } from "./time.js";

function sampleFromAngles(date, minutes, altitude, azimuth, source) {
  return {
    iso: date.iso,
    dateId: date.id,
    minutes,
    missing: false,
    altitude,
    azimuth,
    shadow: shadowGeometry(altitude, azimuth, POLE_HEIGHT_M),
    source
  };
}

function missingSample(date, minutes, source) {
  return {
    iso: date.iso,
    dateId: date.id,
    minutes,
    missing: true,
    altitude: null,
    azimuth: null,
    shadow: { defined: false, reason: "missing" },
    source
  };
}

export function createDemonstrationDataset() {
  const series = {};
  for (const date of DATES) {
    series[date.id] = SCHEDULE.map((minutes) => {
      const hour = Math.floor(minutes / 60);
      const minute = minutes % 60;
      const position = solarPosition({
        year: date.year,
        month: date.month,
        day: date.day,
        hour,
        minute,
        second: 0,
        latitude: LOCATION.latitude,
        longitude: LOCATION.longitude,
        utcOffsetHours: LOCATION.utcOffsetHours
      });
      return sampleFromAngles(date, minutes, position.altitude, position.azimuth, "demonstration");
    });
  }

  return {
    source: "demonstration",
    label: "Calculated demonstration",
    series,
    errors: [],
    warnings: [],
    validCount: DATES.length * SCHEDULE.length,
    expectedCount: DATES.length * SCHEDULE.length
  };
}

export function stellariumTemplateCsv() {
  const lines = ["date,time,altitude_deg,azimuth_deg"];
  for (const date of DATES) {
    for (const minutes of SCHEDULE) {
      lines.push(`${date.iso},${formatHHMM(minutes)},,`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function parseCsv(text) {
  const source = String(text).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let line = 1;

  function pushField() {
    row.push(field);
    field = "";
  }

  function pushRow() {
    const hasContent = row.some((value) => value.trim() !== "") || field.trim() !== "";
    pushField();
    if (hasContent) rows.push({ line, cells: row });
    row = [];
    line += 1;
  }

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"') {
      if (field === "") {
        inQuotes = true;
      } else {
        field += character;
      }
    } else if (character === ",") pushField();
    else if (character === "\n") pushRow();
    else field += character;
  }
  if (field.length || row.length) pushRow();
  return rows;
}

function parseDate(value) {
  const text = value.trim();
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return canonicalDate(match[1], match[2], match[3]);
  match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) return canonicalDate(match[3], match[1], match[2]);
  return null;
}

function canonicalDate(year, month, day) {
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return DATE_BY_ISO[iso] || null;
}

function parseClock(value) {
  const text = value.trim().toUpperCase();
  const match = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return { invalid: true, reason: "time is not HH:MM" };
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] == null ? 0 : Number(match[3]);
  const suffix = match[4];
  if (minute > 59 || second > 59) return { invalid: true, reason: "time is out of range" };
  if (suffix) {
    if (hour < 1 || hour > 12) return { invalid: true, reason: "time is out of range" };
    if (suffix === "AM") hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
  } else if (hour > 23) {
    return { invalid: true, reason: "time is out of range" };
  }
  if (second !== 0) return { invalid: true, reason: "observations are scheduled on the minute" };
  return { minutes: hour * 60 + minute };
}

export function parseAngle(value) {
  const raw = String(value ?? "").trim();
  if (raw === "") return { missing: true };
  const text = raw
    .replace(/[º˚]/g, "°")
    .replace(/[′’]/g, "'")
    .replace(/[″“”]/g, '"');

  let match = text.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*°?\s*$/);
  if (match) return { value: Number(match[1]) };

  match = text.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:°|d|deg)?\s*(\d+(?:\.\d+)?)\s*(?:'|m|min)\s*(\d+(?:\.\d+)?)\s*(?:"|s|sec)?\s*$/i);
  if (match) return fromSexagesimal(match[1], match[2], match[3]);

  match = text.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:°|d|deg)\s*(\d+(?:\.\d+)?)\s*(?:'|m|min)?\s*$/i);
  if (match) return fromSexagesimal(match[1], match[2], "0");

  match = text.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/);
  if (match) return fromSexagesimal(match[1], match[2], match[3]);

  return { invalid: true, reason: "angle is not decimal degrees or degrees-minutes-seconds" };
}

function fromSexagesimal(degreeText, minuteText, secondText) {
  const degrees = Number(degreeText);
  const minutes = Number(minuteText);
  const seconds = Number(secondText);
  if (minutes >= 60 || seconds >= 60) {
    return { invalid: true, reason: "minutes or seconds are 60 or more" };
  }
  const sign = degrees < 0 ? -1 : 1;
  return { value: sign * (Math.abs(degrees) + minutes / 60 + seconds / 3600) };
}

function headerIndex(headers, names) {
  return headers.findIndex((header) => names.includes(header));
}

function anglesClose(a, b) {
  return Math.abs(a - b) <= 1e-6;
}

export function parseStellariumCsv(text) {
  const errors = [];
  const warnings = [];
  const table = parseCsv(text);
  if (!table.length) {
    return { readings: new Map(), errors: ["The CSV is empty."], warnings, validCount: 0 };
  }

  const headers = table[0].cells.map((cell) => cell.trim().toLowerCase());
  const dateIndex = headerIndex(headers, ["date"]);
  const timeIndex = headerIndex(headers, ["time", "local_time"]);
  const altitudeIndex = headerIndex(headers, ["altitude_deg", "altitude", "solar_altitude"]);
  const azimuthIndex = headerIndex(headers, ["azimuth_deg", "azimuth", "solar_azimuth"]);

  if (dateIndex < 0 || timeIndex < 0 || altitudeIndex < 0 || azimuthIndex < 0) {
    return {
      readings: new Map(),
      errors: ["The CSV needs the columns date, time, altitude_deg, and azimuth_deg."],
      warnings,
      validCount: 0
    };
  }

  const grouped = new Map();

  table.slice(1).forEach((record) => {
    const cells = record.cells;
    const dateText = cells[dateIndex] ?? "";
    const timeText = cells[timeIndex] ?? "";
    const altitudeText = cells[altitudeIndex] ?? "";
    const azimuthText = cells[azimuthIndex] ?? "";
    const where = `line ${record.line}`;

    if ([dateText, timeText, altitudeText, azimuthText].every((value) => value.trim() === "")) return;

    const date = parseDate(dateText);
    if (!date) {
      errors.push(`${where}: "${dateText.trim() || "blank"}" is not one of the two observation dates.`);
      return;
    }
    const clock = parseClock(timeText);
    if (clock.invalid) {
      errors.push(`${where}: ${clock.reason} ("${timeText.trim()}").`);
      return;
    }
    if (!SCHEDULE.includes(clock.minutes)) {
      warnings.push(`${where}: ${date.iso} ${formatHHMM(clock.minutes)} is outside the observation schedule and was ignored.`);
      return;
    }

    const altitude = parseAngle(altitudeText);
    const azimuth = parseAngle(azimuthText);
    if (altitude.missing && azimuth.missing) return;
    if (altitude.missing || azimuth.missing) {
      errors.push(`${where}: ${date.iso} ${formatHHMM(clock.minutes)} is missing ${altitude.missing ? "altitude" : "azimuth"}.`);
      return;
    }
    if (altitude.invalid || azimuth.invalid) {
      errors.push(`${where}: ${altitude.invalid ? altitude.reason : azimuth.reason}.`);
      return;
    }
    if (altitude.value < -90 || altitude.value > 90) {
      errors.push(`${where}: altitude ${altitude.value}° is outside −90° to 90°.`);
      return;
    }
    if (azimuth.value < 0 || azimuth.value > 360) {
      errors.push(`${where}: azimuth ${azimuth.value}° is outside 0° to 360°.`);
      return;
    }

    const key = `${date.iso}|${clock.minutes}`;
    const reading = {
      date,
      minutes: clock.minutes,
      altitude: altitude.value,
      azimuth: azimuth.value === 360 ? 0 : azimuth.value,
      line: record.line
    };
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(reading);
  });

  const readings = new Map();
  grouped.forEach((items, key) => {
    const [iso, minuteText] = key.split("|");
    const label = `${iso} ${formatHHMM(Number(minuteText))}`;
    if (items.length === 1) {
      readings.set(key, items[0]);
      return;
    }
    const same = items.every((item) => (
      anglesClose(item.altitude, items[0].altitude) && anglesClose(item.azimuth, items[0].azimuth)
    ));
    if (same) {
      warnings.push(`Identical duplicate rows for ${label}; one copy was kept.`);
      readings.set(key, items[0]);
      return;
    }
    errors.push(`Conflicting duplicate rows for ${label}; none of those rows were used.`);
  });

  return { readings, errors, warnings, validCount: readings.size };
}

export function createStellariumDataset(parsed) {
  const series = {};
  for (const date of DATES) {
    series[date.id] = SCHEDULE.map((minutes) => {
      const reading = parsed.readings.get(`${date.iso}|${minutes}`);
      if (!reading) return missingSample(date, minutes, "stellarium");
      return sampleFromAngles(date, minutes, reading.altitude, reading.azimuth, "stellarium");
    });
  }

  return {
    source: "stellarium",
    label: "Stellarium observations",
    series,
    errors: parsed.errors,
    warnings: parsed.warnings,
    validCount: parsed.validCount,
    expectedCount: DATES.length * SCHEDULE.length
  };
}

export function frameAt(series, minutes) {
  if (minutes < SCHEDULE[0] || minutes > SCHEDULE[SCHEDULE.length - 1]) {
    return { available: false, reason: "outside", interpolated: false };
  }

  let upper = 0;
  while (upper < SCHEDULE.length && SCHEDULE[upper] < minutes) upper += 1;

  const exactIndex = [upper, upper - 1].find((index) => (
    index >= 0 && index < SCHEDULE.length && Math.abs(SCHEDULE[index] - minutes) <= 0.02
  ));
  if (exactIndex != null) {
    const sample = series[exactIndex];
    if (sample.missing) return { available: false, reason: "missing", interpolated: false, minutes };
    return { ...sample, available: true, interpolated: false };
  }

  const lower = upper - 1;
  if (lower < 0 || upper >= SCHEDULE.length) {
    return { available: false, reason: "outside", interpolated: false, minutes };
  }
  const left = series[lower];
  const right = series[upper];
  if (left.missing || right.missing) {
    return {
      available: false,
      reason: "gap",
      interpolated: true,
      minutes,
      from: SCHEDULE[lower],
      to: SCHEDULE[upper]
    };
  }

  const span = SCHEDULE[upper] - SCHEDULE[lower];
  const t = (minutes - SCHEDULE[lower]) / span;
  const altitude = left.altitude + (right.altitude - left.altitude) * t;
  const azimuth = lerpAngle(left.azimuth, right.azimuth, t);
  return {
    iso: left.iso,
    dateId: left.dateId,
    minutes,
    missing: false,
    altitude,
    azimuth,
    shadow: shadowGeometry(altitude, azimuth, POLE_HEIGHT_M),
    source: left.source,
    available: true,
    interpolated: true,
    from: SCHEDULE[lower],
    to: SCHEDULE[upper]
  };
}

export function trajectorySegments(series) {
  const segments = [];
  let current = null;

  series.forEach((sample, index) => {
    const usable = !sample.missing && sample.altitude > 0;
    if (!usable) {
      if (current && current.length > 1) segments.push(current);
      current = null;
      return;
    }
    if (!current) {
      current = [{ altitude: sample.altitude, azimuth: sample.azimuth }];
      return;
    }
    const previous = series[index - 1];
    const steps = Math.max(4, Math.round((sample.minutes - previous.minutes) / 2));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      current.push({
        altitude: previous.altitude + (sample.altitude - previous.altitude) * t,
        azimuth: lerpAngle(previous.azimuth, sample.azimuth, t)
      });
    }
  });

  if (current && current.length > 1) segments.push(current);
  return segments;
}
