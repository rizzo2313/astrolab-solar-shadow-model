// Observation schedule and clock formatting.
// All clock arithmetic uses minutes from local midnight. Nothing here
// reads the computer's time zone.

export const WINDOW_START = 10 * 60;
export const WINDOW_END = 14 * 60;
export const NOON_MINUTE = 12 * 60;
export const DENSE_START = 11 * 60 + 40;
export const DENSE_END = 12 * 60 + 10;

const COMPASS_POINTS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"
];

function halfHourMinutes() {
  const minutes = [];
  for (let minute = WINDOW_START; minute <= WINDOW_END; minute += 30) {
    minutes.push(minute);
  }
  return minutes;
}

function denseMinutes() {
  const minutes = [];
  for (let minute = DENSE_START; minute <= DENSE_END; minute += 1) {
    minutes.push(minute);
  }
  return minutes;
}

export const HALF_HOUR_MINUTES = halfHourMinutes();
export const DENSE_MINUTES = denseMinutes();

export const SCHEDULE = [...new Set([...HALF_HOUR_MINUTES, ...DENSE_MINUTES])].sort((a, b) => a - b);

export function pad(value) {
  return String(value).padStart(2, "0");
}

export function formatHHMM(minutes) {
  const rounded = Math.round(minutes);
  const hour = Math.floor(rounded / 60);
  const minute = rounded % 60;
  return `${pad(hour)}:${pad(minute)}`;
}

export function formatClock(minutes, { seconds = false } = {}) {
  const totalSeconds = Math.round(minutes * 60);
  const wrapped = ((totalSeconds % 86400) + 86400) % 86400;
  const hour24 = Math.floor(wrapped / 3600);
  const minute = Math.floor(wrapped / 60) % 60;
  const second = wrapped % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  const clock = seconds
    ? `${hour12}:${pad(minute)}:${pad(second)}`
    : `${hour12}:${pad(minute)}`;
  return `${clock} ${suffix}`;
}

export function formatDegrees(value, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}°`;
}

export function formatMeters(value, digits = 3) {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)} m`;
}

export function compassPoint(azimuth) {
  if (!Number.isFinite(azimuth)) return "—";
  const wrapped = ((azimuth % 360) + 360) % 360;
  const index = Math.round(wrapped / 22.5) % 16;
  return COMPASS_POINTS[index];
}

export function lerpAngle(start, end, t) {
  const delta = ((end - start + 540) % 360) - 180;
  return (start + delta * t + 360) % 360;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function noonOffsetLabel(minutes) {
  const delta = Math.round(minutes) - NOON_MINUTE;
  if (delta === 0) return "0 min (at 12:00 PM)";
  const word = delta < 0 ? "before" : "after";
  const amount = Math.abs(delta);
  return `${amount} min ${word} 12:00 PM`;
}
