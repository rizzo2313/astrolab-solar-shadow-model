// Scientific results are computed only from scheduled samples.
// Interpolated animation frames never enter these functions.

import { NOON_MINUTE, compassPoint, formatClock, formatMeters, noonOffsetLabel } from "./time.js";

const TIE_EPSILON = 1e-8;

function presentSamples(series) {
  return series.filter((sample) => !sample.missing);
}

function extreme(items, valueOf, mode) {
  if (!items.length) return { defined: false, value: null, times: [], tied: false };
  let best = mode === "max" ? -Infinity : Infinity;
  items.forEach((item) => {
    const value = valueOf(item);
    if (mode === "max" ? value > best : value < best) best = value;
  });
  const tiedItems = items.filter((item) => Math.abs(valueOf(item) - best) <= TIE_EPSILON);
  return {
    defined: true,
    value: best,
    times: tiedItems.map((item) => item.minutes),
    tied: tiedItems.length > 1
  };
}

export function analyzeDate(series) {
  const present = presentSamples(series);
  const shadowed = present.filter((sample) => sample.shadow.defined);
  const noon = series.find((sample) => sample.minutes === NOON_MINUTE);

  let noonShadow;
  if (!noon || noon.missing) noonShadow = { status: "missing" };
  else if (!noon.shadow.defined) noonShadow = { status: "below-horizon" };
  else noonShadow = { status: "defined", length: noon.shadow.length };

  return {
    observed: present.length,
    expected: series.length,
    maxAltitude: extreme(present, (sample) => sample.altitude, "max"),
    minShadow: extreme(shadowed, (sample) => sample.shadow.length, "min"),
    noonShadow
  };
}

export function compareAnalyses(nov8, nov22) {
  const comparison = {
    shadowDiff: null,
    shadowPercent: null,
    timingDiff: null,
    timingTie: false,
    altitudeDiff: null
  };

  if (nov8.minShadow.defined && nov22.minShadow.defined) {
    comparison.shadowDiff = nov22.minShadow.value - nov8.minShadow.value;
    comparison.shadowPercent = nov8.minShadow.value === 0
      ? null
      : (comparison.shadowDiff / nov8.minShadow.value) * 100;
    if (nov8.minShadow.tied || nov22.minShadow.tied) comparison.timingTie = true;
    else comparison.timingDiff = nov22.minShadow.times[0] - nov8.minShadow.times[0];
  }

  if (nov8.maxAltitude.defined && nov22.maxAltitude.defined) {
    comparison.altitudeDiff = nov22.maxAltitude.value - nov8.maxAltitude.value;
  }

  return comparison;
}

function timeList(times) {
  if (!times.length) return "—";
  return times.map((minutes) => formatClock(minutes)).join(", ");
}

function offsetList(times) {
  if (!times.length) return "—";
  return times.map((minutes) => noonOffsetLabel(minutes)).join("; ");
}

function signedMeters(value) {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatMeters(Math.abs(value))}`;
}

function signedDegrees(value) {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(2)}°`;
}

function timingPhrase(minutes) {
  if (minutes === 0) return "same clock time";
  const amount = Math.abs(minutes);
  const word = minutes > 0 ? "later" : "earlier";
  return `${amount} min ${word} on November 22`;
}

export function resultsTable(nov8, nov22, comparison) {
  const altitudeTimes = (analysis) => (
    analysis.maxAltitude.defined ? timeList(analysis.maxAltitude.times) : "—"
  );
  const shadowTimes = (analysis) => (
    analysis.minShadow.defined ? timeList(analysis.minShadow.times) : "—"
  );

  let timingComparison = "—";
  if (comparison.timingTie) timingComparison = "Not a single time (tie)";
  else if (comparison.timingDiff != null) timingComparison = timingPhrase(comparison.timingDiff);

  let percent = "—";
  if (comparison.shadowPercent != null) {
    const sign = comparison.shadowPercent > 0 ? "+" : comparison.shadowPercent < 0 ? "−" : "";
    percent = `${sign}${Math.abs(comparison.shadowPercent).toFixed(2)}% vs November 8`;
  }

  const noonText = (analysis) => {
    if (analysis.noonShadow.status === "missing") return "No observation";
    if (analysis.noonShadow.status === "below-horizon") return "Below horizon";
    return formatMeters(analysis.noonShadow.length);
  };

  const noonDiff = nov8.noonShadow.status === "defined" && nov22.noonShadow.status === "defined"
    ? signedMeters(nov22.noonShadow.length - nov8.noonShadow.length)
    : "—";

  return [
    {
      label: "Maximum sampled solar altitude",
      nov8: nov8.maxAltitude.defined ? `${nov8.maxAltitude.value.toFixed(2)}°` : "—",
      nov22: nov22.maxAltitude.defined ? `${nov22.maxAltitude.value.toFixed(2)}°` : "—",
      difference: signedDegrees(comparison.altitudeDiff)
    },
    {
      label: "Time of maximum sampled altitude",
      nov8: altitudeTimes(nov8),
      nov22: altitudeTimes(nov22),
      difference: "—"
    },
    {
      label: "Minimum sampled shadow length",
      nov8: nov8.minShadow.defined ? formatMeters(nov8.minShadow.value) : "—",
      nov22: nov22.minShadow.defined ? formatMeters(nov22.minShadow.value) : "—",
      difference: signedMeters(comparison.shadowDiff)
    },
    {
      label: "Time of minimum sampled shadow",
      nov8: shadowTimes(nov8),
      nov22: shadowTimes(nov22),
      difference: timingComparison
    },
    {
      label: "That time relative to 12:00 PM",
      nov8: nov8.minShadow.defined ? offsetList(nov8.minShadow.times) : "—",
      nov22: nov22.minShadow.defined ? offsetList(nov22.minShadow.times) : "—",
      difference: "—"
    },
    {
      label: "Shadow length at 12:00 PM",
      nov8: noonText(nov8),
      nov22: noonText(nov22),
      difference: noonDiff
    },
    {
      label: "Change in minimum shadow vs November 8",
      nov8: "—",
      nov22: "—",
      difference: percent
    }
  ];
}

export function compactFindings(nov8, nov22) {
  const altitude = (analysis) => (
    analysis.maxAltitude.defined ? `${analysis.maxAltitude.value.toFixed(2)}°` : "—"
  );
  const shadow = (analysis) => (
    analysis.minShadow.defined ? formatMeters(analysis.minShadow.value) : "—"
  );
  const when = (analysis) => (
    analysis.minShadow.defined ? timeList(analysis.minShadow.times) : "—"
  );
  const offset = (analysis) => (
    analysis.minShadow.defined ? offsetList(analysis.minShadow.times) : "—"
  );
  return [
    { label: "Maximum solar altitude", nov8: altitude(nov8), nov22: altitude(nov22) },
    { label: "Shortest shadow", nov8: shadow(nov8), nov22: shadow(nov22) },
    { label: "Time of shortest shadow", nov8: when(nov8), nov22: when(nov22) },
    { label: "Minutes before or after noon", nov8: offset(nov8), nov22: offset(nov22) }
  ];
}

function noonRelation(analysis) {
  if (!analysis.minShadow.defined) return "unknown";
  const signs = analysis.minShadow.times.map((minutes) => Math.sign(Math.round(minutes) - NOON_MINUTE));
  if (signs.every((sign) => sign === 0)) return "at";
  if (signs.every((sign) => sign < 0)) return "before";
  if (signs.every((sign) => sign > 0)) return "after";
  return "mixed";
}

function shadowAt(series, minutes) {
  const sample = series?.find((item) => item.minutes === minutes);
  if (!sample || sample.missing || !sample.shadow?.defined) return null;
  return sample.shadow.azimuth;
}

const SPOKEN_DIRECTION = {
  N: "north",
  NNE: "north-northeast",
  NE: "northeast",
  ENE: "east-northeast",
  E: "east",
  ESE: "east-southeast",
  SE: "southeast",
  SSE: "south-southeast",
  S: "south",
  SSW: "south-southwest",
  SW: "southwest",
  WSW: "west-southwest",
  W: "west",
  WNW: "west-northwest",
  NW: "northwest",
  NNW: "north-northwest"
};

function spokenDirection(azimuth) {
  return SPOKEN_DIRECTION[compassPoint(azimuth)] || compassPoint(azimuth);
}

export function conclusionText(nov8, nov22, comparison, series) {
  if (!nov8.minShadow.defined || !nov22.minShadow.defined) {
    return "I could compare the shortest shadows only where both dates had a defined shadow. Blank Stellarium readings stay blank.";
  }

  let season;
  if (comparison.altitudeDiff != null && comparison.altitudeDiff < -0.05) {
    const percent = comparison.shadowPercent == null
      ? ""
      : ` The shortest shadow grew longer by about ${Math.abs(Math.round(comparison.shadowPercent))} percent.`;
    season = `Over these two weeks the Sun sat lower in the sky.${percent}`;
  } else if (comparison.altitudeDiff != null && comparison.altitudeDiff > 0.05) {
    const percent = comparison.shadowPercent == null
      ? ""
      : ` The shortest shadow grew shorter by about ${Math.abs(Math.round(comparison.shadowPercent))} percent.`;
    season = `Over these two weeks the Sun sat higher in the sky.${percent}`;
  } else {
    season = "The Sun reached about the same height on both dates, so the shortest shadows were nearly the same length.";
  }

  const first = noonRelation(nov8);
  const second = noonRelation(nov22);
  let noon;
  if (first === "before" && second === "before") {
    noon = "I kept expecting the shortest shadow at exactly 12:00 PM, but on both dates it came a few minutes earlier. Noon on the clock follows the 120° W meridian, and Mountain View is farther west, so solar noon is not the same as clock noon.";
  } else if (first === "after" && second === "after") {
    noon = "I kept expecting the shortest shadow at exactly 12:00 PM, but on both dates it came a few minutes later. Noon on the clock follows the 120° W meridian, and that is not the same moment as solar noon in Mountain View.";
  } else if (first === "at" && second === "at") {
    noon = "On both dates the shortest shadow did land at exactly 12:00 PM. That will not be true at every longitude, because clock noon follows the 120° W meridian and solar noon follows the Sun.";
  } else {
    noon = "The shortest shadow was not simply 12:00 PM on both dates. Clock noon follows the 120° W meridian, so it is not the same moment as solar noon in Mountain View.";
  }

  const morning = shadowAt(series?.nov8, 10 * 60);
  const midday = shadowAt(series?.nov8, 12 * 60);
  const afternoon = shadowAt(series?.nov8, 14 * 60);
  const laterAfternoon = shadowAt(series?.nov22, 14 * 60);
  const sameAfternoon = afternoon != null && laterAfternoon != null
    && spokenDirection(afternoon) === spokenDirection(laterAfternoon);
  let direction = "Through the day the shadow swung from the morning side of north, through north near the shortest shadow, and then toward the east.";
  if (morning != null && midday != null && afternoon != null) {
    const afternoonWords = sameAfternoon
      ? spokenDirection(afternoon)
      : `${spokenDirection(afternoon)} on November 8 and ${spokenDirection(laterAfternoon)} on November 22`;
    direction = `The direction changed through the day, too. At 10:00 AM the shadow pointed ${spokenDirection(morning)}, around noon it pointed ${spokenDirection(midday)}, and by 2:00 PM it pointed ${afternoonWords}. The Sun was moving west, so the shadow moved the other way.`;
  }

  return `${season} ${noon} ${direction}`;
}

export function findingsParagraphs(nov8, nov22, comparison, sourceLabel) {
  const paragraphs = [
    `Every value in this table comes from the scheduled samples in the ${sourceLabel}. Frames drawn between those samples are only for animation.`
  ];

  if (!nov8.minShadow.defined || !nov22.minShadow.defined) {
    paragraphs.push("A numerical comparison of the shortest shadows needs a defined shadow on both dates. Missing Stellarium readings stay blank.");
    return paragraphs;
  }

  if (comparison.shadowDiff === 0) {
    paragraphs.push("The minimum sampled shadow lengths are the same on both dates.");
  } else {
    const direction = comparison.shadowDiff > 0 ? "longer" : "shorter";
    const percent = comparison.shadowPercent;
    const percentText = percent == null
      ? ""
      : ` (${percent > 0 ? "+" : "−"}${Math.abs(percent).toFixed(2)}% relative to November 8)`;
    paragraphs.push(
      `The shortest sampled shadow on November 22 is ${formatMeters(Math.abs(comparison.shadowDiff))} ${direction} than on November 8${percentText}.`
    );
  }

  if (comparison.timingTie) {
    paragraphs.push("At least one date has two or more samples tied for the shortest shadow. Each tied clock time is listed, and no single timing difference is forced.");
  } else if (comparison.timingDiff === 0) {
    paragraphs.push("On both dates the shortest sampled shadow falls at the same clock time.");
  } else if (comparison.timingDiff != null) {
    const amount = Math.abs(comparison.timingDiff);
    const word = comparison.timingDiff > 0 ? "later" : "earlier";
    paragraphs.push(
      `The shortest sampled shadow on November 22 occurs ${amount} minute${amount === 1 ? "" : "s"} ${word} than on November 8.`
    );
  }

  if (comparison.altitudeDiff != null) {
    if (Math.abs(comparison.altitudeDiff) <= TIE_EPSILON) {
      paragraphs.push("The maximum sampled solar altitudes are the same.");
    } else {
      const word = comparison.altitudeDiff < 0 ? "lower" : "higher";
      paragraphs.push(
        `The maximum sampled solar altitude on November 22 is ${Math.abs(comparison.altitudeDiff).toFixed(2)}° ${word} than on November 8.`
      );
    }
  }

  paragraphs.push("The one-minute samples near midday can place the shortest shadow on the nearest observed minute. They do not resolve the minimum more finely than that, and an exact tie is reported as a tie.");
  return paragraphs;
}

export function exportCsv(dataset) {
  const lines = ["date,time,altitude_deg,azimuth_deg,shadow_length_m,shadow_azimuth_deg,data_source"];
  for (const dateId of ["nov8", "nov22"]) {
    dataset.series[dateId].forEach((sample) => {
      const time = formatHHMMExport(sample.minutes);
      if (sample.missing) {
        lines.push([sample.iso, time, "", "", "", "", dataset.source].join(","));
        return;
      }
      const altitude = roundExport(sample.altitude);
      const azimuth = roundExport(sample.azimuth);
      if (!sample.shadow.defined) {
        lines.push([sample.iso, time, altitude, azimuth, "", "", dataset.source].join(","));
        return;
      }
      lines.push([
        sample.iso,
        time,
        altitude,
        azimuth,
        roundExport(sample.shadow.length),
        roundExport(sample.shadow.azimuth),
        dataset.source
      ].join(","));
    });
  }
  return `${lines.join("\n")}\n`;
}

function formatHHMMExport(minutes) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function roundExport(value) {
  return String(Math.round(value * 1e8) / 1e8);
}
