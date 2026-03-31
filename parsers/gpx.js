const { XMLParser } = require('fast-xml-parser');

/**
 * Haversine distance between two lat/lon points in km.
 */
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const toRad = (deg) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Try to extract heart rate from a trackpoint's extensions.
 * Garmin extensions can appear under several namespace prefixes.
 */
function getHeartRate(trkpt) {
  const ext = trkpt && trkpt.extensions;
  if (!ext) return null;

  // Try multiple known paths for Garmin TrackPointExtension heart rate
  const paths = [
    () => ext['gpxtpx:TrackPointExtension'] && ext['gpxtpx:TrackPointExtension']['gpxtpx:hr'],
    () => ext['TrackPointExtension'] && ext['TrackPointExtension']['hr'],
    () => ext['ns3:TrackPointExtension'] && ext['ns3:TrackPointExtension']['ns3:hr'],
  ];

  for (const tryPath of paths) {
    try {
      const val = tryPath();
      if (val != null) return Number(val);
    } catch {
      // ignore and try next
    }
  }

  return null;
}

/**
 * Parse a GPX buffer and extract a normalized workout.
 * @param {Buffer} buffer - Raw .gpx file contents
 * @returns {object} Normalized workout
 */
function extractWorkoutFromGpx(buffer) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    isArray: (name) => name === 'trkpt' || name === 'trkseg',
  });

  const parsed = parser.parse(buffer.toString());
  const trk = parsed && parsed.gpx && parsed.gpx.trk;

  if (!trk) {
    throw new Error('No track found');
  }

  // Collect all trackpoints across all segments
  const segments = trk.trkseg;
  if (!segments || segments.length === 0) {
    throw new Error('No track found');
  }

  const allPoints = [];
  for (const seg of segments) {
    if (seg.trkpt) {
      allPoints.push(...seg.trkpt);
    }
  }

  if (allPoints.length < 2) {
    throw new Error('Track has fewer than 2 points');
  }

  // Calculate total distance using haversine
  let totalDistance = 0;
  for (let i = 1; i < allPoints.length; i++) {
    const prev = allPoints[i - 1];
    const curr = allPoints[i];
    totalDistance += haversine(
      Number(prev['@_lat']),
      Number(prev['@_lon']),
      Number(curr['@_lat']),
      Number(curr['@_lon'])
    );
  }

  // Calculate duration from first to last timestamp
  const firstTime = new Date(allPoints[0].time);
  const lastTime = new Date(allPoints[allPoints.length - 1].time);
  const durationMin = (lastTime - firstTime) / 1000 / 60;

  // Extract heart rates
  const heartRates = [];
  for (const pt of allPoints) {
    const hr = getHeartRate(pt);
    if (hr != null) {
      heartRates.push(hr);
    }
  }

  const avgHr =
    heartRates.length > 0
      ? Math.round(heartRates.reduce((a, b) => a + b, 0) / heartRates.length)
      : null;

  return {
    date: firstTime.toISOString(),
    type: 'run',
    distance_km: Math.round(totalDistance * 1000) / 1000,
    duration_min: Math.round(durationMin * 100) / 100,
    avg_heart_rate: avgHr,
    source: 'gpx',
  };
}

module.exports = { extractWorkoutFromGpx };
