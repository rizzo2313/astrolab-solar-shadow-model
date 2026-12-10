// Shadow of a vertical pole in parallel sunlight.
//
// The pole, the ground, and the ray that passes the top of the pole
// form a right triangle:
//
//   tan(α) = H / L    =>    L = H / tan(α)
//
// α is the solar altitude. The shadow points away from the Sun, so its
// compass azimuth is the solar azimuth plus 180°, wrapped to 0–360.
// North is 0°, east is 90°, south is 180°, and west is 270°.

export function shadowGeometry(altitudeDeg, azimuthDeg, heightM) {
  if (!Number.isFinite(altitudeDeg) || !Number.isFinite(azimuthDeg) || !Number.isFinite(heightM)) {
    return { defined: false, reason: "invalid" };
  }

  const solarAzimuth = ((azimuthDeg % 360) + 360) % 360;

  if (altitudeDeg <= 0) {
    return {
      defined: false,
      reason: "below-horizon",
      solarAzimuth,
      altitude: altitudeDeg
    };
  }

  if (altitudeDeg >= 90) {
    return {
      defined: true,
      length: 0,
      azimuth: (solarAzimuth + 180) % 360,
      east: 0,
      north: 0,
      solarAzimuth,
      altitude: altitudeDeg
    };
  }

  const altitudeRad = (altitudeDeg * Math.PI) / 180;
  const length = heightM / Math.tan(altitudeRad);
  const azimuth = (solarAzimuth + 180) % 360;
  const azimuthRad = (azimuth * Math.PI) / 180;

  return {
    defined: true,
    length,
    azimuth,
    east: length * Math.sin(azimuthRad),
    north: length * Math.cos(azimuthRad),
    solarAzimuth,
    altitude: altitudeDeg
  };
}
