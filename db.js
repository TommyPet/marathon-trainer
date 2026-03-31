const initSqlJs = require('sql.js')
const fs = require('fs')
const path = require('path')

// ── Helpers ──────────────────────────────────────────────────────────────────

function queryAll(db, sql, params = []) {
  const stmt = db.prepare(sql)
  if (params.length) stmt.bind(params)
  const results = []
  while (stmt.step()) results.push(stmt.getAsObject())
  stmt.free()
  return results
}

function queryOne(db, sql, params = []) {
  const rows = queryAll(db, sql, params)
  return rows.length > 0 ? rows[0] : null
}

// ── Schema ───────────────────────────────────────────────────────────────────

const SCHEMA = `
CREATE TABLE IF NOT EXISTS workouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  type TEXT NOT NULL,
  distance_km REAL NOT NULL,
  duration_min REAL NOT NULL,
  avg_heart_rate INTEGER,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS plan_weeks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_number INTEGER NOT NULL UNIQUE,
  target_distance_km REAL NOT NULL,
  long_run_km REAL NOT NULL,
  intensity TEXT NOT NULL,
  notes TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

// ── createDb ─────────────────────────────────────────────────────────────────

async function createDb(filePath) {
  const SQL = await initSqlJs()

  let db
  if (filePath && filePath !== ':memory:') {
    const resolved = path.resolve(filePath)
    if (fs.existsSync(resolved)) {
      const fileData = fs.readFileSync(resolved)
      db = new SQL.Database(new Uint8Array(fileData))
    } else {
      db = new SQL.Database()
    }
  } else {
    db = new SQL.Database()
  }

  // Create schema
  db.run(SCHEMA)

  function save() {
    if (filePath && filePath !== ':memory:') {
      const resolved = path.resolve(filePath)
      const data = db.export()
      fs.mkdirSync(path.dirname(resolved), { recursive: true })
      fs.writeFileSync(resolved, Buffer.from(data))
    }
  }

  return { db, save }
}

// ── Workouts ─────────────────────────────────────────────────────────────────

function listWorkouts(db) {
  return queryAll(db, 'SELECT * FROM workouts ORDER BY date DESC, created_at DESC')
}

function createWorkout(db, w) {
  db.run(
    `INSERT INTO workouts (date, type, distance_km, duration_min, avg_heart_rate, notes, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [w.date, w.type, w.distance_km, w.duration_min, w.avg_heart_rate ?? null, w.notes ?? null, w.source ?? 'manual']
  )
  const id = db.exec('SELECT last_insert_rowid() AS id')[0].values[0][0]
  return queryOne(db, 'SELECT * FROM workouts WHERE id = ?', [id])
}

function deleteWorkout(db, id) {
  const exists = queryOne(db, 'SELECT id FROM workouts WHERE id = ?', [id])
  if (!exists) return false
  db.run('DELETE FROM workouts WHERE id = ?', [id])
  return true
}

// ── Plan ─────────────────────────────────────────────────────────────────────

function getPlan(db) {
  return queryAll(db, 'SELECT * FROM plan_weeks ORDER BY week_number')
}

function getPlanWithStatus(db) {
  const weeks = getPlan(db)
  const startDateStr = getSetting(db, 'plan_start_date')
  if (!startDateStr) {
    return weeks.map(w => ({ ...w, status: 'pending', is_current: false }))
  }

  const startDate = new Date(startDateStr)
  const now = new Date()

  // Get ISO week start (Monday) for a date
  function getWeekStart(d) {
    const dt = new Date(d)
    const day = dt.getDay()
    const diff = day === 0 ? -6 : 1 - day // Monday = 1
    dt.setDate(dt.getDate() + diff)
    dt.setHours(0, 0, 0, 0)
    return dt
  }

  const planStart = getWeekStart(startDate)
  const currentWeekStart = getWeekStart(now)

  // How many weeks since plan start
  const msPerWeek = 7 * 24 * 60 * 60 * 1000
  const currentWeekIndex = Math.floor((currentWeekStart - planStart) / msPerWeek)

  return weeks.map(w => {
    const weekIndex = w.week_number - 1
    const weekStart = new Date(planStart.getTime() + weekIndex * msPerWeek)
    const weekEnd = new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000)

    const startStr = weekStart.toISOString().slice(0, 10)
    const endStr = weekEnd.toISOString().slice(0, 10)

    const isCurrent = weekIndex === currentWeekIndex
    const isFuture = weekIndex > currentWeekIndex

    if (isFuture) {
      return { ...w, status: 'pending', is_current: false, week_start: startStr, week_end: endStr }
    }

    // Sum run distances for this week
    const row = queryOne(
      db,
      `SELECT COALESCE(SUM(distance_km), 0) AS total
       FROM workouts
       WHERE type = 'run' AND date >= ? AND date <= ?`,
      [startStr, endStr]
    )
    const actual = row ? row.total : 0
    const target = w.target_distance_km

    let status
    if (actual > target * 1.1) {
      status = 'ahead'
    } else if (actual >= target * 0.9) {
      status = 'on-track'
    } else {
      status = 'behind'
    }

    return { ...w, status, is_current: isCurrent, week_start: startStr, week_end: endStr, actual_km: actual }
  })
}

function updatePlanWeek(db, weekNumber, updates) {
  const fields = []
  const values = []
  for (const [key, val] of Object.entries(updates)) {
    if (['target_distance_km', 'long_run_km', 'intensity', 'notes'].includes(key)) {
      fields.push(`${key} = ?`)
      values.push(val)
    }
  }
  if (fields.length === 0) return queryOne(db, 'SELECT * FROM plan_weeks WHERE week_number = ?', [weekNumber])

  values.push(weekNumber)
  db.run(`UPDATE plan_weeks SET ${fields.join(', ')} WHERE week_number = ?`, values)
  return queryOne(db, 'SELECT * FROM plan_weeks WHERE week_number = ?', [weekNumber])
}

// ── Settings ─────────────────────────────────────────────────────────────────

function getSetting(db, key) {
  const row = queryOne(db, 'SELECT value FROM settings WHERE key = ?', [key])
  return row ? row.value : null
}

function setSetting(db, key, value) {
  db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value])
}

function getAllSettings(db) {
  const rows = queryAll(db, 'SELECT key, value FROM settings')
  const result = {}
  for (const row of rows) {
    result[row.key] = row.value
  }
  return result
}

// ── Seed ─────────────────────────────────────────────────────────────────────

const SEED_PLAN = [
  { week_number: 1,  target_distance_km: 32, long_run_km: 14, intensity: 'easy',     notes: 'Aerobic foundation' },
  { week_number: 2,  target_distance_km: 36, long_run_km: 16, intensity: 'easy',     notes: 'Base build' },
  { week_number: 3,  target_distance_km: 40, long_run_km: 18, intensity: 'moderate', notes: 'Endurance + tempo intro' },
  { week_number: 4,  target_distance_km: 28, long_run_km: 12, intensity: 'easy',     notes: 'Recovery week' },
  { week_number: 5,  target_distance_km: 44, long_run_km: 20, intensity: 'moderate', notes: 'Threshold + volume build' },
  { week_number: 6,  target_distance_km: 46, long_run_km: 22, intensity: 'hard',     notes: 'Threshold work' },
  { week_number: 7,  target_distance_km: 48, long_run_km: 24, intensity: 'moderate', notes: 'Aerobic peak' },
  { week_number: 8,  target_distance_km: 32, long_run_km: 16, intensity: 'easy',     notes: 'Recovery week' },
  { week_number: 9,  target_distance_km: 52, long_run_km: 26, intensity: 'hard',     notes: 'Speed + long run' },
  { week_number: 10, target_distance_km: 56, long_run_km: 28, intensity: 'hard',     notes: 'Peak volume' },
  { week_number: 11, target_distance_km: 58, long_run_km: 30, intensity: 'hard',     notes: 'Peak endurance' },
  { week_number: 12, target_distance_km: 38, long_run_km: 18, intensity: 'easy',     notes: 'Recovery week' },
  { week_number: 13, target_distance_km: 60, long_run_km: 32, intensity: 'hard',     notes: 'Peak long run' },
  { week_number: 14, target_distance_km: 64, long_run_km: 32, intensity: 'hard',     notes: 'Final peak' },
  { week_number: 15, target_distance_km: 40, long_run_km: 20, intensity: 'easy',     notes: 'Taper begins' },
  { week_number: 16, target_distance_km: 20, long_run_km: 42, intensity: 'easy',     notes: 'Race week' },
]

function seedPlanIfEmpty(db) {
  const count = queryOne(db, 'SELECT COUNT(*) AS cnt FROM plan_weeks')
  if (count && count.cnt > 0) return

  for (const w of SEED_PLAN) {
    db.run(
      'INSERT INTO plan_weeks (week_number, target_distance_km, long_run_km, intensity, notes) VALUES (?, ?, ?, ?, ?)',
      [w.week_number, w.target_distance_km, w.long_run_km, w.intensity, w.notes]
    )
  }
}

// ── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  createDb,
  listWorkouts,
  createWorkout,
  deleteWorkout,
  getPlan,
  getPlanWithStatus,
  updatePlanWeek,
  getSetting,
  setSetting,
  getAllSettings,
  seedPlanIfEmpty,
}
