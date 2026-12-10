import { readFileSync } from "node:fs";
import { DATES, LOCATION } from "../js/config.js";
import { runChecks } from "../js/checks.js";
import { createDemonstrationDataset, createStellariumDataset, frameAt, parseStellariumCsv } from "../js/dataset.js";
import { analyzeDate, compareAnalyses, findingsParagraphs } from "../js/analysis.js";
import { solarNoonMinutes, solarPosition } from "../js/solar.js";
import { formatClock } from "../js/time.js";

const result = runChecks();
if (result.failures.length) {
  console.error(result.failures.join("\n"));
  console.error(`${result.failures.length} of ${result.count} checks failed.`);
  process.exit(1);
}

const demo = createDemonstrationDataset();
const nov8 = analyzeDate(demo.series.nov8);
const nov22 = analyzeDate(demo.series.nov22);
const comparison = compareAnalyses(nov8, nov22);
const findings = findingsParagraphs(nov8, nov22, comparison, "calculated demonstration");

for (const date of DATES) {
  const noon = solarNoonMinutes(date.year, date.month, date.day, LOCATION.longitude, LOCATION.utcOffsetHours);
  const position = solarPosition({
    year: date.year,
    month: date.month,
    day: date.day,
    hour: 12,
    minute: 0,
    second: 0,
    latitude: LOCATION.latitude,
    longitude: LOCATION.longitude,
    utcOffsetHours: LOCATION.utcOffsetHours
  });
  console.log(
    `${date.iso}  declination ${position.declination.toFixed(3)}°  ` +
    `equation of time ${position.equationOfTime.toFixed(2)} min  ` +
    `solar noon ${formatClock(noon, { seconds: true })}  ` +
    `noon altitude ${position.altitude.toFixed(3)}°  azimuth ${position.azimuth.toFixed(3)}°`
  );
}

console.log(
  `Nov 8 minimum shadow ${nov8.minShadow.value.toFixed(4)} m at ${nov8.minShadow.times.map((minutes) => formatClock(minutes)).join(", ")}`
);
console.log(
  `Nov 22 minimum shadow ${nov22.minShadow.value.toFixed(4)} m at ${nov22.minShadow.times.map((minutes) => formatClock(minutes)).join(", ")}`
);
const noonFrame = frameAt(demo.series.nov8, 12 * 60);
const between = frameAt(demo.series.nov8, 12 * 60 + 0.5);
if (noonFrame.interpolated || !between.interpolated) {
  console.error("Noon should be a sample and the half-minute between samples should be interpolated.");
  process.exit(1);
}
const onDisk = createStellariumDataset(parseStellariumCsv(readFileSync(new URL("../stellarium-data.csv", import.meta.url), "utf8")));
if (onDisk.validCount !== 78 || onDisk.errors.length || onDisk.source !== "stellarium") {
  console.error("stellarium-data.csv is not a complete 78-row Stellarium file.");
  console.error(onDisk.errors.join("\n"));
  process.exit(1);
}
const observedNov8 = analyzeDate(onDisk.series.nov8);
const observedNov22 = analyzeDate(onDisk.series.nov22);
const observedComparison = compareAnalyses(observedNov8, observedNov22);
function expectNear(actual, expected, tolerance, label) {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
    console.error(`${label}: got ${actual}, expected about ${expected}`);
    process.exit(1);
  }
}
expectNear(observedNov8.maxAltitude.value, 35.89, 0.02, "November 8 maximum altitude");
expectNear(observedNov8.minShadow.value, 1.382, 0.002, "November 8 shortest shadow");
expectNear(observedNov22.maxAltitude.value, 32.38, 0.02, "November 22 maximum altitude");
expectNear(observedNov22.minShadow.value, 1.577, 0.002, "November 22 shortest shadow");
expectNear(observedComparison.shadowPercent, 14.11, 0.05, "Shortest-shadow increase");
if (formatClock(observedNov8.minShadow.times[0]) !== "11:52 AM" || formatClock(observedNov22.minShadow.times[0]) !== "11:54 AM") {
  console.error("The shortest shadows did not fall at 11:52 AM and 11:54 AM.");
  process.exit(1);
}
console.log(findings.join(" "));
console.log(`${result.count} checks passed.`);
