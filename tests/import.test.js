const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { extractWorkoutFromFit } = require('../parsers/fit');
const { extractWorkoutFromGpx } = require('../parsers/gpx');

describe('extractWorkoutFromFit', () => {
  const mockFitData = {
    activity: {
      sessions: [
        {
          start_time: '2025-06-15T08:30:00.000Z',
          sport: 'running',
          total_distance: 10.5,
          total_elapsed_time: 3600,
          avg_heart_rate: 155,
        },
      ],
    },
  };

  it('extracts workout fields correctly', () => {
    const result = extractWorkoutFromFit(mockFitData);
    assert.equal(result.date, '2025-06-15T08:30:00.000Z');
    assert.equal(result.type, 'run');
    assert.equal(result.distance_km, 10.5);
    assert.equal(result.duration_min, 60);
    assert.equal(result.avg_heart_rate, 155);
    assert.equal(result.source, 'fit');
  });

  it('throws on missing session', () => {
    assert.throws(() => extractWorkoutFromFit({}), {
      message: 'No session found',
    });
    assert.throws(() => extractWorkoutFromFit({ activity: {} }), {
      message: 'No session found',
    });
    assert.throws(
      () => extractWorkoutFromFit({ activity: { sessions: [] } }),
      { message: 'No session found' }
    );
  });

  it('maps running to run', () => {
    const data = structuredClone(mockFitData);
    data.activity.sessions[0].sport = 'running';
    assert.equal(extractWorkoutFromFit(data).type, 'run');
  });

  it('maps cycling to bike', () => {
    const data = structuredClone(mockFitData);
    data.activity.sessions[0].sport = 'cycling';
    assert.equal(extractWorkoutFromFit(data).type, 'bike');
  });

  it('maps swimming to swim', () => {
    const data = structuredClone(mockFitData);
    data.activity.sessions[0].sport = 'swimming';
    assert.equal(extractWorkoutFromFit(data).type, 'swim');
  });

  it('maps unknown sport to other', () => {
    const data = structuredClone(mockFitData);
    data.activity.sessions[0].sport = 'yoga';
    assert.equal(extractWorkoutFromFit(data).type, 'other');
  });
});

describe('extractWorkoutFromGpx', () => {
  const gpxXml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk>
    <trkseg>
      <trkpt lat="55.6761" lon="12.5683">
        <time>2025-06-15T08:00:00Z</time>
        <extensions>
          <gpxtpx:TrackPointExtension>
            <gpxtpx:hr>140</gpxtpx:hr>
          </gpxtpx:TrackPointExtension>
        </extensions>
      </trkpt>
      <trkpt lat="55.6771" lon="12.5693">
        <time>2025-06-15T08:05:00Z</time>
        <extensions>
          <gpxtpx:TrackPointExtension>
            <gpxtpx:hr>150</gpxtpx:hr>
          </gpxtpx:TrackPointExtension>
        </extensions>
      </trkpt>
      <trkpt lat="55.6781" lon="12.5703">
        <time>2025-06-15T08:10:00Z</time>
        <extensions>
          <gpxtpx:TrackPointExtension>
            <gpxtpx:hr>160</gpxtpx:hr>
          </gpxtpx:TrackPointExtension>
        </extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

  it('extracts workout from GPX with correct fields', () => {
    const result = extractWorkoutFromGpx(Buffer.from(gpxXml));
    assert.equal(result.source, 'gpx');
    assert.equal(result.type, 'run');
    assert.equal(result.date, '2025-06-15T08:00:00.000Z');
    assert.equal(result.duration_min, 10);
    assert.ok(result.distance_km > 0, 'distance should be greater than 0');
    assert.equal(result.avg_heart_rate, 150);
  });

  it('throws on missing track', () => {
    const noTrack = `<?xml version="1.0"?><gpx></gpx>`;
    assert.throws(() => extractWorkoutFromGpx(Buffer.from(noTrack)), {
      message: 'No track found',
    });
  });

  it('throws on fewer than 2 points', () => {
    const onePoint = `<?xml version="1.0"?>
<gpx><trk><trkseg>
  <trkpt lat="55.6761" lon="12.5683"><time>2025-06-15T08:00:00Z</time></trkpt>
</trkseg></trk></gpx>`;
    assert.throws(() => extractWorkoutFromGpx(Buffer.from(onePoint)), {
      message: 'Track has fewer than 2 points',
    });
  });
});
