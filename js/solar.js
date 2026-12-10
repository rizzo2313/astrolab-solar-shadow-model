// Solar position from the NOAA Global Monitoring Laboratory solar calculator.
// https://gml.noaa.gov/grad/solcalc/
//
// The formulas are the public "low accuracy" equations used by that calculator.
// Azimuth is degrees east of north (0° north, 90° east, 180° south, 270° west).
// `altitude` is the apparent altitude: the geometric altitude plus NOAA's
// atmospheric refraction correction. `geometricAltitude` is the unrefracted value.
//
// Local civil time is converted with the supplied UTC offset. The computer's
// time zone is not consulted.

function degToRad(degrees) {
  return (Math.PI * degrees) / 180;
}

function radToDeg(radians) {
  return (180 * radians) / Math.PI;
}

export function julianDayAtUtcMidnight(year, month, day) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const century = Math.floor(y / 100);
  const gregorian = 2 - century + Math.floor(century / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    gregorian -
    1524.5
  );
}

function julianCentury(julianDay) {
  return (julianDay - 2451545.0) / 36525.0;
}

function geomMeanLongSun(t) {
  let longitude = 280.46646 + t * (36000.76983 + t * 0.0003032);
  longitude %= 360;
  if (longitude < 0) longitude += 360;
  return longitude;
}

function geomMeanAnomalySun(t) {
  return 357.52911 + t * (35999.05029 - 0.0001537 * t);
}

function eccentricityEarthOrbit(t) {
  return 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
}

function sunEquationOfCenter(t) {
  const anomaly = degToRad(geomMeanAnomalySun(t));
  const sinM = Math.sin(anomaly);
  const sin2M = Math.sin(2 * anomaly);
  const sin3M = Math.sin(3 * anomaly);
  return (
    sinM * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    sin2M * (0.019993 - 0.000101 * t) +
    sin3M * 0.000289
  );
}

function sunApparentLongitude(t) {
  const trueLongitude = geomMeanLongSun(t) + sunEquationOfCenter(t);
  const omega = 125.04 - 1934.136 * t;
  return trueLongitude - 0.00569 - 0.00478 * Math.sin(degToRad(omega));
}

function meanObliquity(t) {
  const seconds = 21.448 - t * (46.815 + t * (0.00059 - t * 0.001813));
  return 23 + (26 + seconds / 60) / 60;
}

function obliquityCorrection(t) {
  const omega = 125.04 - 1934.136 * t;
  return meanObliquity(t) + 0.00256 * Math.cos(degToRad(omega));
}

function sunDeclination(t) {
  const obliquity = obliquityCorrection(t);
  const lambda = sunApparentLongitude(t);
  const sine = Math.sin(degToRad(obliquity)) * Math.sin(degToRad(lambda));
  return radToDeg(Math.asin(sine));
}

function equationOfTimeMinutes(t) {
  const epsilon = obliquityCorrection(t);
  const meanLong = geomMeanLongSun(t);
  const eccentricity = eccentricityEarthOrbit(t);
  const anomaly = geomMeanAnomalySun(t);
  let y = Math.tan(degToRad(epsilon) / 2);
  y *= y;

  const l0 = degToRad(meanLong);
  const m = degToRad(anomaly);
  const eTime =
    y * Math.sin(2 * l0) -
    2 * eccentricity * Math.sin(m) +
    4 * eccentricity * y * Math.sin(m) * Math.cos(2 * l0) -
    0.5 * y * y * Math.sin(4 * l0) -
    1.25 * eccentricity * eccentricity * Math.sin(2 * m);

  return radToDeg(eTime) * 4;
}

function refractionDegrees(elevation) {
  if (elevation > 85) return 0;
  const tangent = Math.tan(degToRad(elevation));
  let correction;
  if (elevation > 5) {
    const tangent2 = tangent * tangent;
    const tangent3 = tangent2 * tangent;
    correction = 58.1 / tangent - 0.07 / tangent3 + 0.000086 / (tangent3 * tangent2);
  } else if (elevation > -0.575) {
    correction = 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)));
  } else {
    correction = -20.774 / tangent;
  }
  return correction / 3600;
}

function wrapMinutes(minutes) {
  const wrapped = minutes % 1440;
  return wrapped < 0 ? wrapped + 1440 : wrapped;
}

export function solarNoonMinutes(year, month, day, longitude, utcOffsetHours) {
  const julian = julianDayAtUtcMidnight(year, month, day);
  const firstEstimate = equationOfTimeMinutes(julianCentury(julian - longitude / 360));
  const noonOffset = 720 - longitude * 4 - firstEstimate;
  const refined = equationOfTimeMinutes(julianCentury(julian - 0.5 + noonOffset / 1440));
  return wrapMinutes(720 - longitude * 4 - refined + utcOffsetHours * 60);
}

export function solarPosition({
  year,
  month,
  day,
  hour = 0,
  minute = 0,
  second = 0,
  latitude,
  longitude,
  utcOffsetHours
}) {
  const timeLocal = hour * 60 + minute + second / 60;
  const julian = julianDayAtUtcMidnight(year, month, day) + timeLocal / 1440 - utcOffsetHours / 24;
  const t = julianCentury(julian);
  const eqTime = equationOfTimeMinutes(t);
  const declination = sunDeclination(t);
  const solarTimeFix = eqTime + 4 * longitude - 60 * utcOffsetHours;
  const trueSolarTime = wrapMinutes(timeLocal + solarTimeFix);

  let hourAngle = trueSolarTime / 4 - 180;
  if (hourAngle < -180) hourAngle += 360;

  const latitudeRad = degToRad(latitude);
  const declinationRad = degToRad(declination);
  const hourAngleRad = degToRad(hourAngle);
  let cosineZenith =
    Math.sin(latitudeRad) * Math.sin(declinationRad) +
    Math.cos(latitudeRad) * Math.cos(declinationRad) * Math.cos(hourAngleRad);
  cosineZenith = Math.min(1, Math.max(-1, cosineZenith));
  const zenith = radToDeg(Math.acos(cosineZenith));

  const azimuthDenominator = Math.cos(latitudeRad) * Math.sin(degToRad(zenith));
  let azimuth;
  if (Math.abs(azimuthDenominator) > 0.001) {
    let cosineAzimuth =
      (Math.sin(latitudeRad) * Math.cos(degToRad(zenith)) - Math.sin(declinationRad)) / azimuthDenominator;
    cosineAzimuth = Math.min(1, Math.max(-1, cosineAzimuth));
    azimuth = 180 - radToDeg(Math.acos(cosineAzimuth));
    if (hourAngle > 0) azimuth = -azimuth;
  } else {
    azimuth = latitude > 0 ? 180 : 0;
  }
  if (azimuth < 0) azimuth += 360;

  const geometricAltitude = 90 - zenith;
  const refraction = refractionDegrees(geometricAltitude);

  return {
    altitude: geometricAltitude + refraction,
    geometricAltitude,
    azimuth,
    declination,
    equationOfTime: eqTime,
    hourAngle,
    refraction
  };
}
