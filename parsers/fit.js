const FitParser = require('fit-file-parser').default;

/**
 * Parse a .fit file buffer into structured data.
 * @param {Buffer} buffer - Raw .fit file contents
 * @returns {Promise<object>} Parsed FIT data
 */
function parseFitFile(buffer) {
  return new Promise((resolve, reject) => {
    const fitParser = new FitParser({
      force: true,
      speedUnit: 'km/h',
      lengthUnit: 'km',
      temperatureUnit: 'celsius',
      elapsedRecordField: true,
      mode: 'cascade',
    });

    fitParser.parse(buffer, (error, data) => {
      if (error) {
        reject(error);
      } else {
        resolve(data);
      }
    });
  });
}

const SPORT_MAP = {
  running: 'run',
  cycling: 'bike',
  swimming: 'swim',
};

/**
 * Extract a normalized workout object from parsed FIT data.
 * @param {object} fitData - Output of parseFitFile
 * @returns {object} Normalized workout
 */
function extractWorkoutFromFit(fitData) {
  const session =
    fitData &&
    fitData.activity &&
    fitData.activity.sessions &&
    fitData.activity.sessions[0];

  if (!session) {
    throw new Error('No session found');
  }

  const sport = (session.sport || '').toLowerCase();
  const type = SPORT_MAP[sport] || 'other';

  return {
    date: session.start_time || session.timestamp,
    type,
    distance_km: session.total_distance,
    duration_min: session.total_elapsed_time / 60,
    avg_heart_rate: session.avg_heart_rate,
    source: 'fit',
  };
}

module.exports = { parseFitFile, extractWorkoutFromFit };
