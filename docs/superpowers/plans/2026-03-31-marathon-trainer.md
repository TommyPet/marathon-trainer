# Marathon Trainer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single-user Node.js/Express web app for logging workouts, following an adaptive 16-week marathon training plan, with .fit/.gpx file import and Claude AI coaching.

**Architecture:** Express server with SQLite (better-sqlite3) serves both the REST API and static HTML pages. The app factory pattern (`createApp(db)`) makes the server fully testable. Frontend is plain HTML/CSS/JS referencing a shared design system extracted from the mockup.

**Tech Stack:** Node.js 18+, Express 4, better-sqlite3, fit-file-parser, fast-xml-parser, multer, supertest (tests), Chart.js 4 (CDN)

---

## File Structure

```
Demo Projekt/
├── package.json
├── .gitignore
├── server.js              # Express app factory + entry point (node server.js)
├── db.js                  # SQLite: schema, all query functions, seed data
├── parsers/
│   ├── fit.js             # .fit file parsing  → { date, type, distance_km, duration_min, avg_heart_rate, source }
│   └── gpx.js             # .gpx file parsing  → same shape
├── public/
│   ├── index.html         # Dashboard: countdown, stats, charts, recent workouts
│   ├── log.html           # Log workout: manual form + .fit/.gpx upload + preview
│   ├── plan.html          # Training plan: 16-week table + Claude coach panel
│   ├── settings.html      # Settings: marathon config, Claude API key + prompt
│   ├── style.css          # Shared design system (extracted from mockup.html)
│   └── app.js             # Shared JS: active nav highlighting, api.get/post/put/delete, formatDate, formatDuration
├── tests/
│   ├── db.test.js         # Schema, workout CRUD, settings queries
│   ├── workouts.test.js   # GET/POST/DELETE /api/workouts
│   ├── plan.test.js       # GET /api/plan with status calc, PUT /api/plan/:week
│   └── settings.test.js   # GET/PUT /api/settings, POST /api/claude error handling
└── data/                  # Created at runtime — gitignored
    └── marathon.db
```

---

## Task 1: Project Setup

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `.claude/launch.json`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "marathon-trainer",
  "version": "1.0.0",
  "description": "Marathon training log with adaptive plan and Claude coaching",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "test": "node --test tests/*.test.js"
  },
  "dependencies": {
    "better-sqlite3": "^9.4.3",
    "express": "^4.18.2",
    "fast-xml-parser": "^4.3.4",
    "fit-file-parser": "^1.10.0",
    "multer": "^1.4.5-lts.1"
  },
  "devDependencies": {
    "supertest": "^6.3.4"
  }
}
```

- [ ] **Step 2: Create .gitignore**

```
node_modules/
data/
.env
```

- [ ] **Step 3: Create .claude/launch.json**

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "marathon-trainer",
      "runtimeExecutable": "node",
      "runtimeArgs": ["server.js"],
      "port": 3000
    }
  ]
}
```

- [ ] **Step 4: Install dependencies**

```bash
cd "C:/repos/Demo Projekt"
npm install
```

Expected: `node_modules/` created, no errors.

- [ ] **Step 5: Commit**

```bash
git init
git add package.json .gitignore .claude/launch.json
git commit -m "chore: project setup with dependencies"
```

---

## Task 2: Database Module

**Files:**
- Create: `db.js`
- Create: `tests/db.test.js`

- [ ] **Step 1: Write the failing test**

Create `tests/db.test.js`:

```js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createDb, listWorkouts, createWorkout, deleteWorkout, getAllSettings, setSetting, getSetting, getPlan } = require('../db')

test('createDb creates all tables', (t) => {
  const db = createDb(':memory:')
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name)
  assert.ok(tables.includes('workouts'))
  assert.ok(tables.includes('plan_weeks'))
  assert.ok(tables.includes('settings'))
  db.close()
})

test('createWorkout and listWorkouts round-trip', (t) => {
  const db = createDb(':memory:')
  const w = createWorkout(db, { date: '2026-03-31', type: 'run', distance_km: 10, duration_min: 60, avg_heart_rate: 142, notes: 'Easy run', source: 'manual' })
  assert.equal(w.type, 'run')
  assert.equal(w.distance_km, 10)
  const list = listWorkouts(db)
  assert.equal(list.length, 1)
  assert.equal(list[0].id, w.id)
  db.close()
})

test('deleteWorkout returns true on success, false when not found', (t) => {
  const db = createDb(':memory:')
  const w = createWorkout(db, { date: '2026-03-31', type: 'run', distance_km: 5, duration_min: 30, source: 'manual' })
  assert.equal(deleteWorkout(db, w.id), true)
  assert.equal(deleteWorkout(db, 9999), false)
  db.close()
})

test('settings get/set round-trip', (t) => {
  const db = createDb(':memory:')
  setSetting(db, 'marathon_date', '2026-09-27')
  assert.equal(getSetting(db, 'marathon_date'), '2026-09-27')
  assert.equal(getSetting(db, 'nonexistent'), null)
  db.close()
})

test('seedPlanIfEmpty populates 16 weeks', (t) => {
  const { seedPlanIfEmpty } = require('../db')
  const db = createDb(':memory:')
  seedPlanIfEmpty(db)
  const plan = getPlan(db)
  assert.equal(plan.length, 16)
  assert.equal(plan[0].week_number, 1)
  assert.equal(plan[15].week_number, 16)
  db.close()
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/db.test.js
```

Expected: `Error: Cannot find module '../db'`

- [ ] **Step 3: Implement db.js**

Create `db.js`:

```js
const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')

function createDb(dbPath) {
  const resolvedPath = dbPath || path.join(__dirname, 'data', 'marathon.db')
  if (resolvedPath !== ':memory:') {
    const dir = path.dirname(resolvedPath)
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  }
  const db = new Database(resolvedPath)
  db.pragma('journal_mode = WAL')
  initSchema(db)
  return db
}

function initSchema(db) {
  db.exec(`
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
  `)
}

function listWorkouts(db) {
  return db.prepare('SELECT * FROM workouts ORDER BY date DESC, created_at DESC').all()
}

function createWorkout(db, w) {
  const stmt = db.prepare(`
    INSERT INTO workouts (date, type, distance_km, duration_min, avg_heart_rate, notes, source)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const result = stmt.run(w.date, w.type, w.distance_km, w.duration_min, w.avg_heart_rate || null, w.notes || null, w.source || 'manual')
  return db.prepare('SELECT * FROM workouts WHERE id = ?').get(result.lastInsertRowid)
}

function deleteWorkout(db, id) {
  const result = db.prepare('DELETE FROM workouts WHERE id = ?').run(id)
  return result.changes > 0
}

function getPlan(db) {
  return db.prepare('SELECT * FROM plan_weeks ORDER BY week_number').all()
}

function getPlanWithStatus(db) {
  const weeks = getPlan(db)
  const startDateStr = getSetting(db, 'plan_start_date')
  if (!startDateStr) return weeks.map(w => ({ ...w, status: 'pending' }))

  const startDate = new Date(startDateStr + 'T00:00:00')
  const now = new Date()
  now.setHours(23, 59, 59, 0)

  return weeks.map(w => {
    const weekStart = new Date(startDate)
    weekStart.setDate(startDate.getDate() + (w.week_number - 1) * 7)
    const weekEnd = new Date(weekStart)
    weekEnd.setDate(weekStart.getDate() + 6)
    weekEnd.setHours(23, 59, 59, 0)

    const startStr = weekStart.toISOString().split('T')[0]
    const endStr = weekEnd.toISOString().split('T')[0]
    const isCurrent = weekStart <= now && now <= weekEnd
    const isPast = weekEnd < now

    if (isPast || isCurrent) {
      const row = db.prepare(`
        SELECT COALESCE(SUM(distance_km), 0) as total FROM workouts
        WHERE type = 'run' AND date >= ? AND date <= ?
      `).get(startStr, endStr)
      const actual = row.total

      let status
      if (actual > w.target_distance_km * 1.1) status = 'ahead'
      else if (actual >= w.target_distance_km * 0.9) status = 'on-track'
      else status = 'behind'

      return { ...w, status, actual_km: actual, week_start: startStr, week_end: endStr, is_current: isCurrent }
    }
    return { ...w, status: 'pending', week_start: startStr, week_end: endStr }
  })
}

function updatePlanWeek(db, weekNumber, updates) {
  db.prepare(`
    UPDATE plan_weeks SET target_distance_km = ?, long_run_km = ?, intensity = ?, notes = ?
    WHERE week_number = ?
  `).run(updates.target_distance_km, updates.long_run_km, updates.intensity, updates.notes || null, weekNumber)
  return db.prepare('SELECT * FROM plan_weeks WHERE week_number = ?').get(weekNumber)
}

function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? row.value : null
}

function setSetting(db, key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value))
}

function getAllSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  return Object.fromEntries(rows.map(r => [r.key, r.value]))
}

function seedPlanIfEmpty(db) {
  const count = db.prepare('SELECT COUNT(*) as n FROM plan_weeks').get().n
  if (count > 0) return
  const plan = [
    { week: 1,  target: 32, long: 14, intensity: 'easy',     focus: 'Aerobic foundation' },
    { week: 2,  target: 36, long: 16, intensity: 'easy',     focus: 'Base build' },
    { week: 3,  target: 40, long: 18, intensity: 'moderate', focus: 'Endurance + tempo intro' },
    { week: 4,  target: 28, long: 12, intensity: 'easy',     focus: 'Recovery week' },
    { week: 5,  target: 44, long: 20, intensity: 'moderate', focus: 'Threshold + volume build' },
    { week: 6,  target: 46, long: 22, intensity: 'hard',     focus: 'Threshold work' },
    { week: 7,  target: 48, long: 24, intensity: 'moderate', focus: 'Aerobic peak' },
    { week: 8,  target: 32, long: 16, intensity: 'easy',     focus: 'Recovery week' },
    { week: 9,  target: 52, long: 26, intensity: 'hard',     focus: 'Speed + long run' },
    { week: 10, target: 56, long: 28, intensity: 'hard',     focus: 'Peak volume' },
    { week: 11, target: 58, long: 30, intensity: 'hard',     focus: 'Peak endurance' },
    { week: 12, target: 38, long: 18, intensity: 'easy',     focus: 'Recovery week' },
    { week: 13, target: 60, long: 32, intensity: 'hard',     focus: 'Peak long run' },
    { week: 14, target: 64, long: 32, intensity: 'hard',     focus: 'Final peak' },
    { week: 15, target: 40, long: 20, intensity: 'easy',     focus: 'Taper begins' },
    { week: 16, target: 20, long: 42, intensity: 'easy',     focus: 'Race week' },
  ]
  const stmt = db.prepare('INSERT INTO plan_weeks (week_number, target_distance_km, long_run_km, intensity, notes) VALUES (?, ?, ?, ?, ?)')
  for (const w of plan) {
    stmt.run(w.week, w.target, w.long, w.intensity, w.focus)
  }
}

module.exports = { createDb, listWorkouts, createWorkout, deleteWorkout, getPlan, getPlanWithStatus, updatePlanWeek, getSetting, setSetting, getAllSettings, seedPlanIfEmpty }
```

- [ ] **Step 4: Run tests**

```bash
node --test tests/db.test.js
```

Expected: 5 passing tests.

- [ ] **Step 5: Commit**

```bash
git add db.js tests/db.test.js
git commit -m "feat: database module with schema, queries, and 16-week seed plan"
```

---

## Task 3: Express Server + Workouts API

**Files:**
- Create: `server.js`
- Create: `tests/workouts.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/workouts.test.js`:

```js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { createDb } = require('../db')
const { createApp } = require('../server')

function makeApp() {
  const db = createDb(':memory:')
  return { app: createApp(db), db }
}

test('GET /api/workouts returns empty array', async () => {
  const { app } = makeApp()
  const res = await request(app).get('/api/workouts')
  assert.equal(res.status, 200)
  assert.deepEqual(res.body, [])
})

test('POST /api/workouts creates workout', async () => {
  const { app } = makeApp()
  const res = await request(app).post('/api/workouts').send({
    date: '2026-03-31', type: 'run', distance_km: 10, duration_min: 60, avg_heart_rate: 142
  })
  assert.equal(res.status, 201)
  assert.equal(res.body.type, 'run')
  assert.equal(res.body.distance_km, 10)
  assert.ok(res.body.id)
})

test('POST /api/workouts returns 400 when missing required fields', async () => {
  const { app } = makeApp()
  const res = await request(app).post('/api/workouts').send({ date: '2026-03-31' })
  assert.equal(res.status, 400)
})

test('DELETE /api/workouts/:id deletes workout', async () => {
  const { app, db } = makeApp()
  const { createWorkout } = require('../db')
  const w = createWorkout(db, { date: '2026-03-31', type: 'run', distance_km: 5, duration_min: 30, source: 'manual' })
  const res = await request(app).delete(`/api/workouts/${w.id}`)
  assert.equal(res.status, 204)
})

test('DELETE /api/workouts/:id returns 404 for missing workout', async () => {
  const { app } = makeApp()
  const res = await request(app).delete('/api/workouts/9999')
  assert.equal(res.status, 404)
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/workouts.test.js
```

Expected: `Error: Cannot find module '../server'`

- [ ] **Step 3: Implement server.js**

Create `server.js`:

```js
const express = require('express')
const path = require('path')
const multer = require('multer')
const { listWorkouts, createWorkout, deleteWorkout, getPlanWithStatus, updatePlanWeek, getSetting, setSetting, getAllSettings, seedPlanIfEmpty, createDb } = require('./db')

const DEFAULT_SYSTEM_PROMPT = `You are an expert marathon running coach. You have access to the athlete's recent workout data and training plan. Analyze their performance, identify trends, and suggest specific adjustments to upcoming training weeks. Be concise and practical. Focus on realistic goals based on actual performance data.

The athlete is training for a marathon. Key areas to monitor: weekly mileage progression, heart rate trends, recovery, and long run quality. Flag any signs of overtraining or undertraining immediately.`

const ALLOWED_SETTINGS = ['claude_api_key', 'claude_system_prompt', 'claude_model', 'marathon_date', 'marathon_name', 'plan_start_date', 'goal_time']

function createApp(db) {
  const app = express()
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } })

  app.use(express.json())
  app.use(express.static(path.join(__dirname, 'public')))

  // ── Workouts ──────────────────────────────────────────────────────────────
  app.get('/api/workouts', (req, res) => {
    res.json(listWorkouts(db))
  })

  app.post('/api/workouts', (req, res) => {
    const { date, type, distance_km, duration_min } = req.body
    if (!date || !type || distance_km == null || duration_min == null) {
      return res.status(400).json({ error: 'date, type, distance_km, duration_min are required' })
    }
    const workout = createWorkout(db, req.body)
    res.status(201).json(workout)
  })

  app.delete('/api/workouts/:id', (req, res) => {
    const deleted = deleteWorkout(db, parseInt(req.params.id))
    if (!deleted) return res.status(404).json({ error: 'Workout not found' })
    res.status(204).end()
  })

  // ── File Import ────────────────────────────────────────────────────────────
  app.post('/api/import', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'file is required' })
    const ext = path.extname(req.file.originalname).toLowerCase()
    try {
      let workout
      if (ext === '.fit') {
        const { parseFitFile, extractWorkoutFromFit } = require('./parsers/fit')
        const fitData = await parseFitFile(req.file.buffer)
        workout = extractWorkoutFromFit(fitData)
      } else if (ext === '.gpx') {
        const { extractWorkoutFromGpx } = require('./parsers/gpx')
        workout = extractWorkoutFromGpx(req.file.buffer)
      } else {
        return res.status(400).json({ error: 'Only .fit and .gpx files are supported' })
      }
      res.json(workout) // preview only — not saved yet
    } catch (err) {
      res.status(422).json({ error: err.message })
    }
  })

  // ── Training Plan ──────────────────────────────────────────────────────────
  app.get('/api/plan', (req, res) => {
    res.json(getPlanWithStatus(db))
  })

  app.put('/api/plan/:week', (req, res) => {
    const week = parseInt(req.params.week)
    if (isNaN(week) || week < 1 || week > 16) {
      return res.status(400).json({ error: 'week must be 1–16' })
    }
    const { target_distance_km, long_run_km, intensity, notes } = req.body
    if (target_distance_km == null || long_run_km == null || !intensity) {
      return res.status(400).json({ error: 'target_distance_km, long_run_km, intensity are required' })
    }
    const updated = updatePlanWeek(db, week, req.body)
    res.json(updated)
  })

  // ── Settings ───────────────────────────────────────────────────────────────
  app.get('/api/settings', (req, res) => {
    res.json(getAllSettings(db))
  })

  app.put('/api/settings', (req, res) => {
    for (const [key, value] of Object.entries(req.body)) {
      if (ALLOWED_SETTINGS.includes(key) && value != null) {
        setSetting(db, key, value)
      }
    }
    res.json(getAllSettings(db))
  })

  // ── Claude ─────────────────────────────────────────────────────────────────
  app.post('/api/claude', async (req, res) => {
    const { message } = req.body
    if (!message) return res.status(400).json({ error: 'message is required' })

    const apiKey = getSetting(db, 'claude_api_key')
    if (!apiKey) return res.status(400).json({ error: 'Claude API key not configured. Go to Settings.' })

    const systemPrompt = getSetting(db, 'claude_system_prompt') || DEFAULT_SYSTEM_PROMPT
    const model = getSetting(db, 'claude_model') || 'claude-sonnet-4-6'

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          system: systemPrompt,
          messages: [{ role: 'user', content: message }],
        }),
      })
      if (!response.ok) {
        const errText = await response.text()
        return res.status(response.status).json({ error: `Claude API error: ${errText}` })
      }
      const data = await response.json()
      res.json({ text: data.content[0].text })
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  // ── Garmin placeholder ─────────────────────────────────────────────────────
  app.get('/api/garmin/connect', (req, res) => {
    res.status(501).json({ error: 'Garmin Connect OAuth sync not yet implemented' })
  })

  return app
}

if (require.main === module) {
  const db = createDb()
  seedPlanIfEmpty(db)
  const app = createApp(db)
  const PORT = process.env.PORT || 3000
  app.listen(PORT, () => console.log(`Marathon Trainer → http://localhost:${PORT}`))
}

module.exports = { createApp }
```

- [ ] **Step 4: Run tests**

```bash
node --test tests/workouts.test.js
```

Expected: 5 passing tests.

- [ ] **Step 5: Commit**

```bash
git add server.js tests/workouts.test.js
git commit -m "feat: Express server with workouts API"
```

---

## Task 4: File Parsers (.fit and .gpx)

**Files:**
- Create: `parsers/fit.js`
- Create: `parsers/gpx.js`
- Create: `tests/import.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/import.test.js`:

```js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { extractWorkoutFromFit } = require('../parsers/fit')
const { extractWorkoutFromGpx } = require('../parsers/gpx')

// Test fit extraction with mock fit-file-parser output
test('extractWorkoutFromFit parses session data correctly', () => {
  const mockFitData = {
    activity: {
      sessions: [{
        start_time: new Date('2026-03-30T07:00:00Z'),
        total_distance: 18.4,
        total_elapsed_time: 6720, // 112 minutes in seconds
        avg_heart_rate: 138,
        sport: 'running',
      }]
    }
  }
  const result = extractWorkoutFromFit(mockFitData)
  assert.equal(result.type, 'run')
  assert.equal(result.distance_km, 18.4)
  assert.equal(result.avg_heart_rate, 138)
  assert.equal(result.source, 'fit')
  assert.match(result.date, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(result.duration_min > 0)
})

test('extractWorkoutFromFit throws on missing session', () => {
  assert.throws(() => extractWorkoutFromFit({ activity: {} }), /No session/)
})

test('extractWorkoutFromFit maps sport types correctly', () => {
  const base = { start_time: new Date(), total_distance: 10, total_elapsed_time: 2400, sport: '' }
  const cases = [
    ['running', 'run'], ['cycling', 'bike'], ['swimming', 'swim'], ['yoga', 'other']
  ]
  for (const [sport, expected] of cases) {
    const result = extractWorkoutFromFit({ activity: { sessions: [{ ...base, sport }] } })
    assert.equal(result.type, expected, `sport=${sport}`)
  }
})

// GPX test with inline XML
test('extractWorkoutFromGpx parses distance and heart rate', () => {
  const gpxXml = `<?xml version="1.0"?>
<gpx xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk>
    <trkseg>
      <trkpt lat="52.5200" lon="13.4050">
        <time>2026-03-30T07:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>135</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="52.5210" lon="13.4060">
        <time>2026-03-30T07:05:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="52.5220" lon="13.4070">
        <time>2026-03-30T07:10:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>145</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`
  const result = extractWorkoutFromGpx(Buffer.from(gpxXml))
  assert.equal(result.date, '2026-03-30')
  assert.equal(result.duration_min, 10)
  assert.equal(result.source, 'gpx')
  assert.equal(result.avg_heart_rate, 140) // avg of 135, 140, 145
  assert.ok(result.distance_km > 0)
  assert.ok(result.distance_km < 5) // ~0.2km for these test coords
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/import.test.js
```

Expected: `Error: Cannot find module '../parsers/fit'`

- [ ] **Step 3: Create parsers/fit.js**

```bash
mkdir -p "C:/repos/Demo Projekt/parsers"
```

Create `parsers/fit.js`:

```js
const FitParser = require('fit-file-parser').default

const SPORT_MAP = { running: 'run', cycling: 'bike', swimming: 'swim' }

function parseFitFile(buffer) {
  return new Promise((resolve, reject) => {
    const parser = new FitParser({
      force: true,
      speedUnit: 'km/h',
      lengthUnit: 'km',
      temperatureUnit: 'celsius',
      elapsedRecordField: true,
      mode: 'cascade',
    })
    parser.parse(buffer, (err, data) => {
      if (err) return reject(new Error(`Failed to parse .fit file: ${err}`))
      resolve(data)
    })
  })
}

function extractWorkoutFromFit(fitData) {
  const session = fitData?.activity?.sessions?.[0]
  if (!session) throw new Error('No session found in .fit file')

  const startTime = new Date(session.start_time)
  const date = startTime.toISOString().split('T')[0]
  const distance_km = session.total_distance || 0
  const duration_min = (session.total_elapsed_time || 0) / 60
  const avg_heart_rate = session.avg_heart_rate || null
  const type = SPORT_MAP[session.sport] || 'other'

  return { date, type, distance_km, duration_min, avg_heart_rate, source: 'fit' }
}

module.exports = { parseFitFile, extractWorkoutFromFit }
```

- [ ] **Step 4: Create parsers/gpx.js**

Create `parsers/gpx.js`:

```js
const { XMLParser } = require('fast-xml-parser')

function extractWorkoutFromGpx(buffer) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    isArray: (name) => name === 'trkpt' || name === 'trkseg',
  })
  const doc = parser.parse(buffer.toString())

  const trk = doc?.gpx?.trk
  if (!trk) throw new Error('No track found in .gpx file')

  const segs = [].concat(trk.trkseg || [])
  const trkpts = segs.flatMap(seg => [].concat(seg.trkpt || []))
  if (trkpts.length < 2) throw new Error('Track has fewer than 2 points')

  const times = trkpts.map(p => p.time ? new Date(p.time) : null).filter(Boolean)
  const date = times[0].toISOString().split('T')[0]
  const duration_min = (times[times.length - 1] - times[0]) / 60000

  let distance_km = 0
  for (let i = 1; i < trkpts.length; i++) {
    const lat1 = parseFloat(trkpts[i - 1]['@_lat'])
    const lon1 = parseFloat(trkpts[i - 1]['@_lon'])
    const lat2 = parseFloat(trkpts[i]['@_lat'])
    const lon2 = parseFloat(trkpts[i]['@_lon'])
    if (!isNaN(lat1) && !isNaN(lon1) && !isNaN(lat2) && !isNaN(lon2)) {
      distance_km += haversine(lat1, lon1, lat2, lon2)
    }
  }

  const hrs = trkpts.map(p => {
    const ext = p.extensions
    if (!ext) return null
    // Try common Garmin extension path
    const hr = ext['gpxtpx:TrackPointExtension']?.['gpxtpx:hr']
      || ext['TrackPointExtension']?.['hr']
      || ext['ns3:TrackPointExtension']?.['ns3:hr']
    return hr ? parseInt(hr) : null
  }).filter(n => n !== null && !isNaN(n))

  const avg_heart_rate = hrs.length
    ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length)
    : null

  return { date, type: 'run', distance_km: Math.round(distance_km * 100) / 100, duration_min: Math.round(duration_min * 10) / 10, avg_heart_rate, source: 'gpx' }
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.asin(Math.sqrt(a))
}

module.exports = { extractWorkoutFromGpx }
```

- [ ] **Step 5: Run tests**

```bash
node --test tests/import.test.js
```

Expected: 4 passing tests.

- [ ] **Step 6: Commit**

```bash
git add parsers/ tests/import.test.js
git commit -m "feat: .fit and .gpx file parsers"
```

---

## Task 5: Plan API + Settings API Tests

**Files:**
- Create: `tests/plan.test.js`
- Create: `tests/settings.test.js`

- [ ] **Step 1: Write plan tests**

Create `tests/plan.test.js`:

```js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { createDb, seedPlanIfEmpty, setSetting, createWorkout } = require('../db')
const { createApp } = require('../server')

function makeApp() {
  const db = createDb(':memory:')
  seedPlanIfEmpty(db)
  return { app: createApp(db), db }
}

test('GET /api/plan returns 16 weeks', async () => {
  const { app } = makeApp()
  const res = await request(app).get('/api/plan')
  assert.equal(res.status, 200)
  assert.equal(res.body.length, 16)
})

test('GET /api/plan without plan_start_date returns all pending', async () => {
  const { app } = makeApp()
  const res = await request(app).get('/api/plan')
  assert.ok(res.body.every(w => w.status === 'pending'))
})

test('GET /api/plan calculates on-track status for past week with sufficient runs', async () => {
  const { app, db } = makeApp()
  // Set plan start 7 days ago so week 1 is in the past
  const start = new Date()
  start.setDate(start.getDate() - 7)
  setSetting(db, 'plan_start_date', start.toISOString().split('T')[0])
  // Add a run covering 100% of week 1 target (32km)
  const runDate = new Date(start)
  runDate.setDate(start.getDate() + 2)
  createWorkout(db, { date: runDate.toISOString().split('T')[0], type: 'run', distance_km: 32, duration_min: 180, source: 'manual' })

  const res = await request(app).get('/api/plan')
  assert.equal(res.body[0].status, 'on-track')
})

test('GET /api/plan calculates behind status for past week with insufficient runs', async () => {
  const { app, db } = makeApp()
  const start = new Date()
  start.setDate(start.getDate() - 7)
  setSetting(db, 'plan_start_date', start.toISOString().split('T')[0])
  // Add only 10km when target is 32km
  const runDate = new Date(start)
  runDate.setDate(start.getDate() + 2)
  createWorkout(db, { date: runDate.toISOString().split('T')[0], type: 'run', distance_km: 10, duration_min: 60, source: 'manual' })

  const res = await request(app).get('/api/plan')
  assert.equal(res.body[0].status, 'behind')
})

test('PUT /api/plan/:week updates a week', async () => {
  const { app } = makeApp()
  const res = await request(app).put('/api/plan/3').send({
    target_distance_km: 45, long_run_km: 20, intensity: 'hard', notes: 'Updated by test'
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.target_distance_km, 45)
  assert.equal(res.body.intensity, 'hard')
})

test('PUT /api/plan/:week returns 400 for week out of range', async () => {
  const { app } = makeApp()
  const res = await request(app).put('/api/plan/17').send({ target_distance_km: 50, long_run_km: 25, intensity: 'hard' })
  assert.equal(res.status, 400)
})
```

- [ ] **Step 2: Write settings tests**

Create `tests/settings.test.js`:

```js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { createDb } = require('../db')
const { createApp } = require('../server')

function makeApp() {
  const db = createDb(':memory:')
  return { app: createApp(db), db }
}

test('GET /api/settings returns empty object initially', async () => {
  const { app } = makeApp()
  const res = await request(app).get('/api/settings')
  assert.equal(res.status, 200)
  assert.deepEqual(res.body, {})
})

test('PUT /api/settings saves and returns settings', async () => {
  const { app } = makeApp()
  const res = await request(app).put('/api/settings').send({
    marathon_date: '2026-09-27',
    marathon_name: 'Berlin Marathon',
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.marathon_date, '2026-09-27')
  assert.equal(res.body.marathon_name, 'Berlin Marathon')
})

test('PUT /api/settings ignores unknown keys', async () => {
  const { app } = makeApp()
  const res = await request(app).put('/api/settings').send({
    marathon_date: '2026-09-27',
    secret_hack: 'DROP TABLE workouts',
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.marathon_date, '2026-09-27')
  assert.equal(res.body.secret_hack, undefined)
})

test('POST /api/claude returns 400 without API key configured', async () => {
  const { app } = makeApp()
  const res = await request(app).post('/api/claude').send({ message: 'Analyze my training' })
  assert.equal(res.status, 400)
  assert.match(res.body.error, /API key/)
})

test('POST /api/claude returns 400 without message', async () => {
  const { app } = makeApp()
  const res = await request(app).post('/api/claude').send({})
  assert.equal(res.status, 400)
})
```

- [ ] **Step 3: Run all tests**

```bash
node --test tests/plan.test.js tests/settings.test.js
```

Expected: 11 passing tests.

- [ ] **Step 4: Commit**

```bash
git add tests/plan.test.js tests/settings.test.js
git commit -m "test: plan API and settings API test coverage"
```

---

## Task 6: Shared CSS and JavaScript

**Files:**
- Create: `public/style.css`
- Create: `public/app.js`

- [ ] **Step 1: Extract style.css from mockup**

Open `public/mockup.html`, copy the entire contents between `<style>` and `</style>` tags, and save as `public/style.css`. Do not include the `<style>` or `</style>` tags themselves.

- [ ] **Step 2: Create public/app.js**

Create `public/app.js`:

```js
// Active navigation highlighting
document.addEventListener('DOMContentLoaded', () => {
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const pageMap = { '/': 'dashboard', '/index.html': 'dashboard', '/log.html': 'log', '/plan.html': 'plan', '/settings.html': 'settings' }
  const current = pageMap[path] || 'dashboard'
  document.querySelectorAll('[data-page]').forEach(el => {
    if (el.dataset.page === current) el.classList.add('active')
  })
})

// API helpers
const api = {
  async get(path) {
    const res = await fetch(path)
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`)
    return res.json()
  },
  async post(path, body) {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || res.statusText) }
    return res.json()
  },
  async put(path, body) {
    const res = await fetch(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || res.statusText) }
    return res.json()
  },
  async delete(path) {
    const res = await fetch(path, { method: 'DELETE' })
    if (!res.ok) throw new Error(`DELETE ${path} failed: ${res.status}`)
    return res.status === 204 ? null : res.json()
  },
  async upload(path, formData) {
    const res = await fetch(path, { method: 'POST', body: formData })
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || res.statusText) }
    return res.json()
  },
}

// Formatters
function formatDate(dateStr) {
  if (!dateStr) return '—'
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function formatDuration(min) {
  if (!min) return '—'
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function formatDistance(km) {
  return km != null ? km.toFixed(1) + ' km' : '—'
}

function typeBadge(type) {
  const map = { run: ['type-run', '▶ Run'], bike: ['type-bike', '◈ Bike'], swim: ['type-swim', '~ Swim'], other: ['type-other', '· Other'] }
  const [cls, label] = map[type] || map.other
  return `<span class="type-badge ${cls}">${label}</span>`
}

function statusBadge(status) {
  const map = { 'on-track': ['status-on', '✓ on track'], 'behind': ['status-behind', '✗ behind'], 'ahead': ['status-ahead', '↑ ahead'], 'pending': ['status-pending', 'pending'] }
  const [cls, label] = map[status] || map.pending
  return `<span class="status-badge ${cls}">${label}</span>`
}

function intensityPill(intensity) {
  const map = { easy: 'int-easy', moderate: 'int-moderate', hard: 'int-hard' }
  return `<span class="intensity-pill ${map[intensity] || ''}">${intensity}</span>`
}
```

- [ ] **Step 3: Commit**

```bash
git add public/style.css public/app.js
git commit -m "feat: shared CSS design system and JS utilities"
```

---

## Task 7: Dashboard (index.html)

**Files:**
- Create: `public/index.html`

- [ ] **Step 1: Create public/index.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Marathon Trainer — Dashboard</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@300;400;500&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css">
</head>
<body>

<nav class="topnav">
  <a href="/" class="logo"><span class="logo-dot"></span>MARATHON</a>
  <div class="nav-links">
    <a href="/" class="nav-link" data-page="dashboard">Dashboard</a>
    <a href="/log.html" class="nav-link" data-page="log">Log</a>
    <a href="/plan.html" class="nav-link" data-page="plan">Training Plan</a>
    <a href="/settings.html" class="nav-link" data-page="settings">Settings</a>
  </div>
</nav>

<nav class="bottomnav">
  <a href="/" class="bottom-link" data-page="dashboard">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
    Dash
  </a>
  <a href="/log.html" class="bottom-link" data-page="log">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
    Log
  </a>
  <a href="/plan.html" class="bottom-link" data-page="plan">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
    Plan
  </a>
  <a href="/settings.html" class="bottom-link" data-page="settings">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
    Settings
  </a>
</nav>

<div class="page active">
  <div class="page-title">DASHBOARD</div>
  <div class="page-sub" id="plan-sub">// loading...</div>

  <div class="countdown-banner">
    <div>
      <div class="countdown-label">Days to Marathon</div>
      <div class="countdown-num" id="countdown-days">—</div>
      <div class="countdown-suffix" id="marathon-info">// configure marathon date in Settings</div>
    </div>
    <div class="progress-ring-wrap">
      <svg width="72" height="72" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r="30" fill="none" stroke="#2C2C2C" stroke-width="5"/>
        <circle id="progress-ring" cx="36" cy="36" r="30" fill="none" stroke="#C9F731" stroke-width="5"
          stroke-dasharray="188.5" stroke-dashoffset="188.5"
          stroke-linecap="round" transform="rotate(-90 36 36)"/>
        <text id="progress-pct" x="36" y="41" text-anchor="middle" font-family="Bebas Neue" font-size="16" fill="#F0F0F0">0%</text>
      </svg>
      <div class="progress-meta">
        <div class="progress-stat" id="plan-week-stat">Plan: <span>—</span></div>
        <div class="progress-stat" id="plan-status-stat">Status: <span>—</span></div>
        <div class="progress-stat" id="plan-phase-stat">Phase: <span>—</span></div>
      </div>
    </div>
  </div>

  <div class="stat-grid">
    <div class="stat-card">
      <div class="stat-label">This Week</div>
      <div class="stat-value"><span id="this-week-km">—</span><span style="font-size:20px;color:var(--text-dim)">km</span></div>
      <div class="stat-unit" id="this-week-sub"> </div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Weekly Target</div>
      <div class="stat-value accent"><span id="week-target">—</span><span style="font-size:20px">km</span></div>
      <div class="stat-unit" id="week-target-sub"> </div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Avg Heart Rate</div>
      <div class="stat-value"><span id="avg-hr">—</span><span style="font-size:16px;color:var(--text-dim)">bpm</span></div>
      <div class="stat-unit">last 20 runs</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Total This Plan</div>
      <div class="stat-value"><span id="total-km">—</span><span style="font-size:20px;color:var(--text-dim)">km</span></div>
      <div class="stat-unit" id="total-km-sub"> </div>
    </div>
  </div>

  <div class="chart-grid">
    <div class="chart-card">
      <div class="chart-header"><div class="chart-title">WEEKLY MILEAGE</div><div class="chart-badge">8 WEEKS</div></div>
      <div style="position:relative;height:160px;"><canvas id="mileageChart"></canvas></div>
    </div>
    <div class="chart-card">
      <div class="chart-header"><div class="chart-title">AVG HEART RATE</div><div class="chart-badge">8 WEEKS</div></div>
      <div style="position:relative;height:160px;"><canvas id="hrChart"></canvas></div>
    </div>
  </div>

  <div class="workouts-card">
    <div class="workouts-header">
      <h3>RECENT WORKOUTS</h3>
      <a href="/log.html" class="btn btn-ghost" style="text-decoration:none">+ LOG</a>
    </div>
    <div class="workout-row header-row">
      <div>Date</div><div>Type</div><div>Distance</div><div>Duration</div><div>Avg HR</div><div>Source</div>
    </div>
    <div id="recent-workouts">
      <div style="padding:24px;text-align:center;font-family:'DM Mono',monospace;font-size:12px;color:var(--text-dimmer)">Loading workouts...</div>
    </div>
  </div>
</div>

<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
<script src="/app.js"></script>
<script>
const CHART_DEFAULTS = {
  responsive: true, maintainAspectRatio: false,
  plugins: { legend: { display: false }, tooltip: {
    backgroundColor: '#1C1C1C', borderColor: '#2C2C2C', borderWidth: 1,
    titleColor: '#888', bodyColor: '#F0F0F0', padding: 10,
    titleFont: { family: 'DM Mono', size: 10 }, bodyFont: { family: 'DM Mono', size: 12 },
  }},
  scales: {
    x: { grid: { color: '#1C1C1C' }, ticks: { color: '#4A4A4A', font: { family: 'DM Mono', size: 10 } } },
    y: { grid: { color: '#1C1C1C' }, ticks: { color: '#4A4A4A', font: { family: 'DM Mono', size: 10 } } },
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const [workouts, settings, plan] = await Promise.all([
    api.get('/api/workouts').catch(() => []),
    api.get('/api/settings').catch(() => ({})),
    api.get('/api/plan').catch(() => []),
  ])

  // Countdown
  if (settings.marathon_date) {
    const marathon = new Date(settings.marathon_date + 'T00:00:00')
    const days = Math.ceil((marathon - new Date()) / 86400000)
    document.getElementById('countdown-days').textContent = days > 0 ? days : 0
    document.getElementById('marathon-info').textContent =
      `// ${settings.marathon_name || 'Marathon'} · ${marathon.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
  }

  // Progress ring + plan status
  const currentWeek = plan.find(w => w.is_current)
  const latestWeek = plan.find(w => w.status !== 'pending') || plan[0]
  const displayWeek = currentWeek || latestWeek
  if (displayWeek) {
    const pct = Math.round((displayWeek.week_number / 16) * 100)
    const circumference = 2 * Math.PI * 30
    document.getElementById('progress-ring').setAttribute('stroke-dashoffset', circumference * (1 - pct / 100))
    document.getElementById('progress-pct').textContent = pct + '%'
    document.getElementById('plan-week-stat').innerHTML = `Plan: <span>week ${displayWeek.week_number}/16</span>`
    document.getElementById('plan-status-stat').innerHTML = `Status: <span style="color:${displayWeek.status === 'on-track' ? 'var(--accent)' : displayWeek.status === 'behind' ? 'var(--red)' : 'var(--blue)'}">${displayWeek.status}</span>`
    document.getElementById('plan-phase-stat').innerHTML = `Focus: <span>${displayWeek.notes || '—'}</span>`
    document.getElementById('plan-sub').textContent = `// week ${displayWeek.week_number} of 16${settings.marathon_name ? ' · ' + settings.marathon_name : ''}${settings.marathon_date ? ' · ' + settings.marathon_date : ''}`
  }

  // This week stats
  if (currentWeek) {
    const thisWeekRuns = workouts.filter(w => w.type === 'run' && w.date >= currentWeek.week_start && w.date <= currentWeek.week_end)
    const thisWeekKm = thisWeekRuns.reduce((s, w) => s + w.distance_km, 0)
    document.getElementById('this-week-km').textContent = thisWeekKm.toFixed(1)
    document.getElementById('week-target').textContent = currentWeek.target_distance_km
    const remaining = Math.max(0, currentWeek.target_distance_km - thisWeekKm)
    document.getElementById('week-target-sub').textContent = remaining > 0 ? `${remaining.toFixed(1)}km remaining` : 'target reached!'
    document.getElementById('this-week-sub').textContent = `${(thisWeekKm / currentWeek.target_distance_km * 100).toFixed(0)}% of target`
  } else if (latestWeek) {
    document.getElementById('week-target').textContent = latestWeek.target_distance_km
  }

  // Avg HR
  const runsWithHr = workouts.filter(w => w.avg_heart_rate).slice(0, 20)
  if (runsWithHr.length) {
    const avg = Math.round(runsWithHr.reduce((s, w) => s + w.avg_heart_rate, 0) / runsWithHr.length)
    document.getElementById('avg-hr').textContent = avg
  }

  // Total km
  const totalKm = workouts.reduce((s, w) => s + w.distance_km, 0)
  document.getElementById('total-km').textContent = Math.round(totalKm)
  const runCount = workouts.length
  document.getElementById('total-km-sub').textContent = `across ${runCount} workout${runCount !== 1 ? 's' : ''}`

  // Charts — last 8 weeks from plan
  const last8 = plan.filter(w => w.week_start).slice(-8)
  const labels = last8.map(w => `W${w.week_number}`)
  const actualKms = last8.map(w => {
    const weekRuns = workouts.filter(r => r.type === 'run' && r.date >= w.week_start && r.date <= w.week_end)
    return weekRuns.reduce((s, r) => s + r.distance_km, 0)
  })
  const targetKms = last8.map(w => w.target_distance_km)
  const avgHrs = last8.map(w => {
    const wRuns = workouts.filter(r => r.avg_heart_rate && r.date >= w.week_start && r.date <= w.week_end)
    return wRuns.length ? Math.round(wRuns.reduce((s, r) => s + r.avg_heart_rate, 0) / wRuns.length) : null
  })

  new Chart(document.getElementById('mileageChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { data: actualKms, backgroundColor: actualKms.map((_, i) => last8[i]?.is_current ? '#C9F731' : 'rgba(201,247,49,0.25)'), borderRadius: 3, borderSkipped: false },
        { data: targetKms, type: 'line', borderColor: '#2C2C2C', borderDash: [4, 4], pointRadius: 0, tension: 0.4, borderWidth: 1.5 },
      ]
    },
    options: { ...CHART_DEFAULTS }
  })

  const hrLabels = last8.filter((_, i) => avgHrs[i] !== null).map(w => `W${w.week_number}`)
  const hrData = avgHrs.filter(v => v !== null)
  if (hrData.length > 0) {
    new Chart(document.getElementById('hrChart'), {
      type: 'line',
      data: {
        labels: hrLabels,
        datasets: [{ data: hrData, borderColor: '#C9F731', backgroundColor: 'rgba(201,247,49,0.08)', borderWidth: 2, pointBackgroundColor: '#C9F731', pointRadius: 4, tension: 0.4, fill: true }]
      },
      options: { ...CHART_DEFAULTS }
    })
  }

  // Recent workouts
  const recentEl = document.getElementById('recent-workouts')
  if (workouts.length === 0) {
    recentEl.innerHTML = `<div style="padding:24px;text-align:center;font-family:'DM Mono',monospace;font-size:12px;color:var(--text-dimmer)">No workouts yet. <a href="/log.html" style="color:var(--accent)">Log your first one →</a></div>`
  } else {
    recentEl.innerHTML = workouts.slice(0, 5).map(w => `
      <div class="workout-row">
        <div class="data-dim">${formatDate(w.date)}</div>
        <div>${typeBadge(w.type)}</div>
        <div class="data-num">${formatDistance(w.distance_km)}</div>
        <div class="data-num">${formatDuration(w.duration_min)}</div>
        <div class="data-num">${w.avg_heart_rate ? w.avg_heart_rate + ' bpm' : '—'}</div>
        <div class="data-dim" style="font-size:10px">${w.source}</div>
      </div>`).join('')
  }
})
</script>
</body>
</html>
```

- [ ] **Step 2: Start server and verify in browser**

```bash
node server.js
```

Open `http://localhost:3000` — dashboard should load with empty state, charts visible, "No workouts yet" message.

- [ ] **Step 3: Commit**

```bash
git add public/index.html
git commit -m "feat: dashboard page with charts and recent workouts"
```

---

## Task 8: Log Page (log.html)

**Files:**
- Create: `public/log.html`

- [ ] **Step 1: Create public/log.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Marathon Trainer — Log Workout</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@300;400;500&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css">
</head>
<body>

<nav class="topnav">
  <a href="/" class="logo"><span class="logo-dot"></span>MARATHON</a>
  <div class="nav-links">
    <a href="/" class="nav-link" data-page="dashboard">Dashboard</a>
    <a href="/log.html" class="nav-link" data-page="log">Log</a>
    <a href="/plan.html" class="nav-link" data-page="plan">Training Plan</a>
    <a href="/settings.html" class="nav-link" data-page="settings">Settings</a>
  </div>
</nav>

<nav class="bottomnav">
  <a href="/" class="bottom-link" data-page="dashboard">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
    Dash
  </a>
  <a href="/log.html" class="bottom-link" data-page="log">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
    Log
  </a>
  <a href="/plan.html" class="bottom-link" data-page="plan">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
    Plan
  </a>
  <a href="/settings.html" class="bottom-link" data-page="settings">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
    Settings
  </a>
</nav>

<div class="page active">
  <div class="page-title">LOG WORKOUT</div>
  <div class="page-sub">// manual entry or import from garmin</div>

  <div id="success-banner" style="display:none" class="countdown-banner" style="border-left-color:var(--accent)">
    <span id="success-msg" style="font-family:'DM Mono',monospace;font-size:13px;color:var(--accent)">Workout saved!</span>
    <a href="/" class="btn btn-ghost" style="text-decoration:none;font-size:11px">View Dashboard →</a>
  </div>

  <div class="card">
    <h3 style="margin-bottom:16px">MANUAL ENTRY</h3>
    <form id="manual-form">
      <div class="form-grid">
        <div class="form-group">
          <label>Date</label>
          <input type="date" id="f-date" required>
        </div>
        <div class="form-group">
          <label>Activity Type</label>
          <select id="f-type">
            <option value="run">Run</option>
            <option value="bike">Bike</option>
            <option value="swim">Swim</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div class="form-group">
          <label>Distance (km)</label>
          <input type="number" id="f-distance" placeholder="0.0" step="0.1" min="0" required>
        </div>
        <div class="form-group">
          <label>Duration (min)</label>
          <input type="number" id="f-duration" placeholder="0" min="0" required>
        </div>
        <div class="form-group">
          <label>Avg Heart Rate (bpm)</label>
          <input type="number" id="f-hr" placeholder="optional" min="0" max="250">
        </div>
        <div class="form-group">
          <label>&nbsp;</label>
          <div style="display:flex;align-items:center;height:40px;font-family:'DM Mono',monospace;font-size:11px;color:var(--text-dimmer)">Source: manual</div>
        </div>
        <div class="form-group full">
          <label>Notes</label>
          <textarea id="f-notes" placeholder="How did it feel? Any issues?"></textarea>
        </div>
      </div>
      <div class="row">
        <button type="submit" class="btn btn-primary">Save Workout</button>
        <button type="reset" class="btn btn-ghost">Clear</button>
      </div>
      <div id="form-error" style="display:none;margin-top:12px;font-family:'DM Mono',monospace;font-size:12px;color:var(--red)"></div>
    </form>
  </div>

  <div class="section-divider">or import file</div>

  <div id="upload-zone" class="upload-zone">
    <div class="upload-icon">📂</div>
    <div class="upload-title">DROP .FIT OR .GPX FILE</div>
    <div class="upload-sub">Exported from Garmin Connect · drag &amp; drop or click to browse</div>
    <div style="margin-top:16px">
      <button type="button" class="btn btn-ghost" onclick="document.getElementById('file-input').click()">Browse Files</button>
    </div>
    <input type="file" id="file-input" accept=".fit,.gpx" style="display:none">
  </div>
  <div id="upload-error" style="display:none;margin-top:8px;font-family:'DM Mono',monospace;font-size:12px;color:var(--red)"></div>

  <div id="preview-card" class="card mt-16" style="display:none;border-color:var(--accent);border-left-width:3px;background:var(--accent-dim2)">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
      <span id="preview-type-badge"></span>
      <span style="font-family:'DM Mono',monospace;font-size:11px;color:var(--text-dim)" id="preview-filename"></span>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px" id="preview-stats"></div>
    <div class="row">
      <button type="button" class="btn btn-primary" id="confirm-btn">Confirm &amp; Save</button>
      <button type="button" class="btn btn-ghost" id="discard-btn">Discard</button>
    </div>
  </div>
</div>

<script src="/app.js"></script>
<script>
// Set today's date as default
document.getElementById('f-date').value = new Date().toISOString().split('T')[0]

// Manual form submit
document.getElementById('manual-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const errEl = document.getElementById('form-error')
  errEl.style.display = 'none'
  try {
    await api.post('/api/workouts', {
      date: document.getElementById('f-date').value,
      type: document.getElementById('f-type').value,
      distance_km: parseFloat(document.getElementById('f-distance').value),
      duration_min: parseFloat(document.getElementById('f-duration').value),
      avg_heart_rate: document.getElementById('f-hr').value ? parseInt(document.getElementById('f-hr').value) : null,
      notes: document.getElementById('f-notes').value || null,
      source: 'manual',
    })
    document.getElementById('manual-form').reset()
    document.getElementById('f-date').value = new Date().toISOString().split('T')[0]
    showSuccess('Workout saved!')
  } catch (err) {
    errEl.textContent = err.message
    errEl.style.display = 'block'
  }
})

// File upload
let parsedWorkout = null

function handleFile(file) {
  const errEl = document.getElementById('upload-error')
  errEl.style.display = 'none'
  const formData = new FormData()
  formData.append('file', file)
  api.upload('/api/import', formData).then(workout => {
    parsedWorkout = { ...workout, source: file.name.endsWith('.gpx') ? 'gpx' : 'fit' }
    showPreview(parsedWorkout, file.name)
  }).catch(err => {
    errEl.textContent = err.message
    errEl.style.display = 'block'
  })
}

function showPreview(w, filename) {
  document.getElementById('preview-type-badge').innerHTML = typeBadge(w.type)
  document.getElementById('preview-filename').textContent = `Parsed from ${filename}`
  document.getElementById('preview-stats').innerHTML = `
    <div><div class="stat-label">Date</div><div class="data-num">${formatDate(w.date)}</div></div>
    <div><div class="stat-label">Distance</div><div class="data-num">${formatDistance(w.distance_km)}</div></div>
    <div><div class="stat-label">Duration</div><div class="data-num">${formatDuration(w.duration_min)}</div></div>
    <div><div class="stat-label">Avg HR</div><div class="data-num">${w.avg_heart_rate ? w.avg_heart_rate + ' bpm' : '—'}</div></div>
  `
  document.getElementById('preview-card').style.display = 'block'
}

document.getElementById('confirm-btn').addEventListener('click', async () => {
  if (!parsedWorkout) return
  try {
    await api.post('/api/workouts', parsedWorkout)
    document.getElementById('preview-card').style.display = 'none'
    parsedWorkout = null
    showSuccess('Workout imported!')
  } catch (err) {
    document.getElementById('upload-error').textContent = err.message
    document.getElementById('upload-error').style.display = 'block'
  }
})

document.getElementById('discard-btn').addEventListener('click', () => {
  document.getElementById('preview-card').style.display = 'none'
  parsedWorkout = null
})

// Drag and drop
const zone = document.getElementById('upload-zone')
zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.style.borderColor = 'var(--accent)' })
zone.addEventListener('dragleave', () => { zone.style.borderColor = '' })
zone.addEventListener('drop', (e) => { e.preventDefault(); zone.style.borderColor = ''; const f = e.dataTransfer.files[0]; if (f) handleFile(f) })
document.getElementById('file-input').addEventListener('change', (e) => { if (e.target.files[0]) handleFile(e.target.files[0]) })
zone.addEventListener('click', () => document.getElementById('file-input').click())

function showSuccess(msg) {
  document.getElementById('success-msg').textContent = msg
  document.getElementById('success-banner').style.display = 'flex'
  setTimeout(() => { document.getElementById('success-banner').style.display = 'none' }, 5000)
}
</script>
</body>
</html>
```

- [ ] **Step 2: Verify manually — log a test workout**

Start server (`node server.js`), go to `http://localhost:3000/log.html`, fill in a run, submit. Check dashboard shows the new workout.

- [ ] **Step 3: Commit**

```bash
git add public/log.html
git commit -m "feat: log workout page with manual form and file upload"
```

---

## Task 9: Training Plan Page (plan.html)

**Files:**
- Create: `public/plan.html`

- [ ] **Step 1: Create public/plan.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Marathon Trainer — Training Plan</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@300;400;500&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css">
  <style>
    .edit-btn { background: none; border: 1px solid var(--border); color: var(--text-dim); font-family: 'DM Mono',monospace; font-size: 10px; padding: 3px 8px; border-radius: 4px; cursor: pointer; text-transform: uppercase; letter-spacing: 0.5px; }
    .edit-btn:hover { border-color: var(--accent); color: var(--accent); }
    .inline-edit { background: var(--surface-2); border: 1px solid var(--accent); border-radius: 4px; padding: 4px 8px; color: var(--text); font-family: 'DM Mono',monospace; font-size: 12px; width: 70px; outline: none; }
  </style>
</head>
<body>

<nav class="topnav">
  <a href="/" class="logo"><span class="logo-dot"></span>MARATHON</a>
  <div class="nav-links">
    <a href="/" class="nav-link" data-page="dashboard">Dashboard</a>
    <a href="/log.html" class="nav-link" data-page="log">Log</a>
    <a href="/plan.html" class="nav-link" data-page="plan">Training Plan</a>
    <a href="/settings.html" class="nav-link" data-page="settings">Settings</a>
  </div>
</nav>

<nav class="bottomnav">
  <a href="/" class="bottom-link" data-page="dashboard">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
    Dash
  </a>
  <a href="/log.html" class="bottom-link" data-page="log">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
    Log
  </a>
  <a href="/plan.html" class="bottom-link" data-page="plan">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
    Plan
  </a>
  <a href="/settings.html" class="bottom-link" data-page="settings">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
    Settings
  </a>
</nav>

<div class="page active">
  <div class="page-title">TRAINING PLAN</div>
  <div class="page-sub">// 16-week marathon program · adaptive · claude-powered</div>

  <div class="plan-table-wrap mb-16">
    <div class="plan-row header-row">
      <div>Wk</div><div>Dates</div><div>Focus</div><div>Target km</div><div>Long Run</div><div>Intensity</div><div>Status</div>
    </div>
    <div id="plan-rows">
      <div style="padding:24px;text-align:center;font-family:'DM Mono',monospace;font-size:12px;color:var(--text-dimmer)">Loading plan...</div>
    </div>
  </div>

  <div class="claude-panel">
    <div class="claude-header">
      <div class="claude-title"><span class="ai-dot"></span>CLAUDE COACH</div>
      <span id="claude-last-updated" style="font-family:'DM Mono',monospace;font-size:10px;color:var(--text-dimmer)"></span>
    </div>
    <div class="claude-body" id="claude-body">
      <span style="color:var(--text-dimmer)">Click "Ask Claude" to get an analysis of your training and suggested plan adjustments. Requires a Claude API key in Settings.</span>
    </div>
    <div class="claude-footer">
      <button class="btn btn-primary" id="ask-claude-btn">Ask Claude</button>
      <button class="btn btn-ghost" id="refresh-btn">Refresh Plan</button>
    </div>
  </div>
</div>

<script src="/app.js"></script>
<script>
let planData = []

async function loadPlan() {
  planData = await api.get('/api/plan').catch(() => [])
  const container = document.getElementById('plan-rows')
  container.innerHTML = planData.map(w => {
    const dates = w.week_start ? `${formatDate(w.week_start)}–${formatDate(w.week_end)}` : '—'
    const isCurrent = w.is_current
    return `<div class="plan-row${isCurrent ? ' current-week' : ''}" data-week="${w.week_number}">
      <div class="week-num${isCurrent ? ' current' : ''}">${w.week_number}</div>
      <div class="data-dim" style="font-size:11px">${dates}</div>
      <div class="data-dim" style="${isCurrent ? 'color:var(--accent)' : ''}">${w.notes || '—'}</div>
      <div class="data-num">${w.target_distance_km} km</div>
      <div class="data-num">${w.long_run_km} km</div>
      <div>${intensityPill(w.intensity)}</div>
      <div>${statusBadge(w.status)}</div>
    </div>`
  }).join('')
}

document.getElementById('refresh-btn').addEventListener('click', loadPlan)

document.getElementById('ask-claude-btn').addEventListener('click', async () => {
  const btn = document.getElementById('ask-claude-btn')
  const body = document.getElementById('claude-body')
  btn.disabled = true
  btn.textContent = 'Thinking...'
  body.innerHTML = '<span style="color:var(--text-dimmer)">Analyzing your training data...</span>'

  try {
    const [workouts] = await Promise.all([api.get('/api/workouts')])
    const recentRuns = workouts.filter(w => w.type === 'run').slice(0, 28) // last 28 runs
    const currentWeek = planData.find(w => w.is_current) || planData.find(w => w.status !== 'pending')
    const upcomingWeeks = planData.filter(w => w.status === 'pending').slice(0, 8)

    const message = `Here is my recent training data:

RECENT RUNS (last ${recentRuns.length}):
${recentRuns.map(r => `- ${r.date}: ${r.distance_km}km in ${Math.round(r.duration_min)}min${r.avg_heart_rate ? `, avg HR ${r.avg_heart_rate}bpm` : ''}`).join('\n') || 'No runs logged yet.'}

CURRENT PLAN STATUS:
Current week: ${currentWeek ? `Week ${currentWeek.week_number} — target ${currentWeek.target_distance_km}km, actual ${currentWeek.actual_km || 0}km, status: ${currentWeek.status}` : 'Not set'}

PAST WEEKS PERFORMANCE:
${planData.filter(w => ['on-track','behind','ahead'].includes(w.status)).map(w => `Week ${w.week_number}: target ${w.target_distance_km}km, actual ${w.actual_km || 0}km (${w.status})`).join('\n') || 'No completed weeks yet.'}

UPCOMING WEEKS (next 8):
${upcomingWeeks.map(w => `Week ${w.week_number}: ${w.target_distance_km}km target, ${w.long_run_km}km long run, ${w.intensity} intensity`).join('\n') || 'No upcoming weeks.'}

Please analyze my training and suggest specific adjustments to the upcoming weeks based on my performance.`

    const result = await api.post('/api/claude', { message })
    body.innerHTML = result.text.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    document.getElementById('claude-last-updated').textContent = `Last updated: ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  } catch (err) {
    body.innerHTML = `<span style="color:var(--red)">${err.message}</span>`
  } finally {
    btn.disabled = false
    btn.textContent = 'Ask Claude'
  }
})

loadPlan()
</script>
</body>
</html>
```

- [ ] **Step 2: Verify plan loads**

Go to `http://localhost:3000/plan.html` — 16 weeks should display. If `plan_start_date` is not set, all show "pending".

- [ ] **Step 3: Commit**

```bash
git add public/plan.html
git commit -m "feat: training plan page with status table and Claude coach panel"
```

---

## Task 10: Settings Page (settings.html)

**Files:**
- Create: `public/settings.html`

- [ ] **Step 1: Create public/settings.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Marathon Trainer — Settings</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@300;400;500&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css">
</head>
<body>

<nav class="topnav">
  <a href="/" class="logo"><span class="logo-dot"></span>MARATHON</a>
  <div class="nav-links">
    <a href="/" class="nav-link" data-page="dashboard">Dashboard</a>
    <a href="/log.html" class="nav-link" data-page="log">Log</a>
    <a href="/plan.html" class="nav-link" data-page="plan">Training Plan</a>
    <a href="/settings.html" class="nav-link" data-page="settings">Settings</a>
  </div>
</nav>

<nav class="bottomnav">
  <a href="/" class="bottom-link" data-page="dashboard">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
    Dash
  </a>
  <a href="/log.html" class="bottom-link" data-page="log">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
    Log
  </a>
  <a href="/plan.html" class="bottom-link" data-page="plan">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
    Plan
  </a>
  <a href="/settings.html" class="bottom-link" data-page="settings">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
    Settings
  </a>
</nav>

<div class="page active">
  <div class="page-title">SETTINGS</div>
  <div class="page-sub">// api keys · marathon config · integrations</div>

  <div id="save-banner" style="display:none" class="countdown-banner">
    <span style="font-family:'DM Mono',monospace;font-size:13px;color:var(--accent)">Settings saved!</span>
  </div>

  <!-- Marathon Config -->
  <div class="settings-section">
    <div class="settings-title">MARATHON CONFIG</div>
    <div class="form-grid">
      <div class="form-group">
        <label>Marathon Date</label>
        <input type="date" id="s-marathon-date">
      </div>
      <div class="form-group">
        <label>Marathon Name</label>
        <input type="text" id="s-marathon-name" placeholder="e.g. Berlin Marathon 2026">
      </div>
      <div class="form-group">
        <label>Goal Time (hh:mm:ss)</label>
        <input type="text" id="s-goal-time" placeholder="e.g. 3:45:00">
      </div>
      <div class="form-group">
        <label>Plan Start Date</label>
        <input type="date" id="s-plan-start">
      </div>
    </div>
    <div class="mt-16">
      <button class="btn btn-primary" id="save-marathon-btn">Save Marathon Config</button>
    </div>
  </div>

  <!-- Claude AI -->
  <div class="settings-section">
    <div class="settings-title">CLAUDE AI</div>
    <div class="form-group mb-16">
      <label>Claude API Key</label>
      <div class="key-input-wrap">
        <input type="password" id="s-api-key" placeholder="sk-ant-api03-...">
        <span class="key-reveal" id="key-reveal-btn">reveal</span>
      </div>
    </div>
    <div class="form-group mb-16">
      <label>Model</label>
      <select id="s-model">
        <option value="claude-sonnet-4-6">claude-sonnet-4-6 (recommended)</option>
        <option value="claude-opus-4-6">claude-opus-4-6 (most capable)</option>
        <option value="claude-haiku-4-5-20251001">claude-haiku-4-5 (fastest)</option>
      </select>
    </div>
    <div class="form-group">
      <label>System Prompt — Coach Instructions</label>
      <textarea id="s-prompt" style="min-height:140px;font-size:12px;line-height:1.6"></textarea>
      <div class="prompt-hint">This prompt is sent with every Claude request. Edit it to customize coaching style, add your goals, or include specific constraints.</div>
    </div>
    <div class="mt-16">
      <button class="btn btn-primary" id="save-claude-btn">Save Claude Settings</button>
    </div>
  </div>

  <!-- Garmin -->
  <div class="settings-section">
    <div class="settings-title">GARMIN INTEGRATION</div>
    <div class="garmin-card mb-16">
      <div class="garmin-info">
        <div class="garmin-label">📂 Manual .fit / .gpx Import</div>
        <div class="garmin-status">Export files from Garmin Connect → upload on the Log page</div>
      </div>
      <span style="color:var(--accent);font-size:12px;font-family:'DM Mono',monospace;">✓ Active</span>
    </div>
    <div class="garmin-card">
      <div class="garmin-info">
        <div class="garmin-label">🔄 Garmin Connect API Sync</div>
        <div class="garmin-status">Auto-sync workouts from Garmin Fenix 8 via OAuth</div>
      </div>
      <span class="coming-soon">Coming Soon</span>
    </div>
  </div>

  <!-- Danger zone -->
  <div class="settings-section">
    <div class="settings-title" style="color:var(--red)">DANGER ZONE</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button class="btn btn-danger" id="export-btn">Export All Data</button>
      <button class="btn btn-danger" id="clear-btn">Clear All Workouts</button>
    </div>
  </div>
</div>

<script src="/app.js"></script>
<script>
const DEFAULT_PROMPT = `You are an expert marathon running coach. You have access to the athlete's recent workout data and training plan. Analyze their performance, identify trends, and suggest specific adjustments to upcoming training weeks. Be concise and practical. Focus on realistic goals based on actual performance data.

The athlete is training for a marathon. Key areas to monitor: weekly mileage progression, heart rate trends, recovery, and long run quality. Flag any signs of overtraining or undertraining immediately.`

// Load settings on page load
api.get('/api/settings').then(settings => {
  if (settings.marathon_date) document.getElementById('s-marathon-date').value = settings.marathon_date
  if (settings.marathon_name) document.getElementById('s-marathon-name').value = settings.marathon_name
  if (settings.goal_time) document.getElementById('s-goal-time').value = settings.goal_time
  if (settings.plan_start_date) document.getElementById('s-plan-start').value = settings.plan_start_date
  if (settings.claude_api_key) document.getElementById('s-api-key').value = settings.claude_api_key
  if (settings.claude_model) document.getElementById('s-model').value = settings.claude_model
  document.getElementById('s-prompt').value = settings.claude_system_prompt || DEFAULT_PROMPT
})

// Save handlers
document.getElementById('save-marathon-btn').addEventListener('click', async () => {
  await api.put('/api/settings', {
    marathon_date: document.getElementById('s-marathon-date').value,
    marathon_name: document.getElementById('s-marathon-name').value,
    goal_time: document.getElementById('s-goal-time').value,
    plan_start_date: document.getElementById('s-plan-start').value,
  })
  showSaved()
})

document.getElementById('save-claude-btn').addEventListener('click', async () => {
  await api.put('/api/settings', {
    claude_api_key: document.getElementById('s-api-key').value,
    claude_model: document.getElementById('s-model').value,
    claude_system_prompt: document.getElementById('s-prompt').value,
  })
  showSaved()
})

// Reveal API key
let revealed = false
document.getElementById('key-reveal-btn').addEventListener('click', () => {
  const input = document.getElementById('s-api-key')
  revealed = !revealed
  input.type = revealed ? 'text' : 'password'
  document.getElementById('key-reveal-btn').textContent = revealed ? 'hide' : 'reveal'
})

// Export
document.getElementById('export-btn').addEventListener('click', async () => {
  const workouts = await api.get('/api/workouts')
  const blob = new Blob([JSON.stringify(workouts, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `marathon-workouts-${new Date().toISOString().split('T')[0]}.json`
  a.click()
})

// Clear workouts
document.getElementById('clear-btn').addEventListener('click', async () => {
  if (!confirm('Delete ALL workouts? This cannot be undone.')) return
  const workouts = await api.get('/api/workouts')
  await Promise.all(workouts.map(w => api.delete(`/api/workouts/${w.id}`)))
  showSaved('All workouts cleared.')
})

function showSaved(msg = 'Settings saved!') {
  const banner = document.getElementById('save-banner')
  banner.querySelector('span').textContent = msg
  banner.style.display = 'flex'
  setTimeout(() => { banner.style.display = 'none' }, 3000)
}
</script>
</body>
</html>
```

- [ ] **Step 2: Verify settings save and persist**

Go to `http://localhost:3000/settings.html`, enter a marathon date and plan start date, save. Reload the page — values should persist. Check the dashboard updates with the countdown.

- [ ] **Step 3: Run full test suite**

```bash
node --test tests/*.test.js
```

Expected: All tests passing.

- [ ] **Step 4: Commit**

```bash
git add public/settings.html
git commit -m "feat: settings page with marathon config, Claude API key, and system prompt"
```

---

## Task 11: Final Wiring + README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Verify the full user journey**

Start the server, then manually test this sequence:
1. Go to Settings → enter a marathon date (e.g. 2026-09-27), marathon name, and plan start date (today minus ~7 weeks). Save.
2. Go to Log → add a few runs manually with different dates spread across the past weeks.
3. Go to Dashboard → confirm countdown shows correct days, charts show bars, recent workouts appear.
4. Go to Training Plan → confirm past weeks show on-track/behind/ahead status based on runs logged.
5. (Optional) Add a Claude API key in Settings, go to Plan → click "Ask Claude".

- [ ] **Step 2: Create README.md**

```markdown
# Marathon Trainer

A personal web app for logging workouts and following an adaptive 16-week marathon training plan with Claude AI coaching.

## Quick Start

```bash
npm install
node server.js
```

Open http://localhost:3000

## First-Time Setup

1. Go to **Settings** and set your marathon date and plan start date.
2. Start logging workouts on the **Log** page.
3. (Optional) Add a Claude API key in Settings to enable AI coaching on the Training Plan page.

## Garmin Import

Export activity files from Garmin Connect (Activity → Export → `.fit` or `.gpx`) and upload them on the Log page.

## Data

Workouts are stored in `data/marathon.db` (SQLite). Export a JSON backup from Settings > Export All Data.
```

- [ ] **Step 3: Final commit**

```bash
git add README.md
git commit -m "docs: add README with setup instructions"
```

---

## Self-Review

**Spec coverage check:**
- ✅ Dashboard with countdown, weekly stats, Chart.js charts, recent workouts table
- ✅ Log page with manual form + .fit/.gpx upload + confirm preview
- ✅ Training plan with 16 weeks, status badges (on-track/behind/ahead/pending)
- ✅ Claude integration: API key + system prompt in settings, proxy endpoint, Ask Claude button
- ✅ Settings: marathon date, plan start, Claude key, model selection, system prompt
- ✅ Garmin .fit import (Phase 1) implemented; Phase 2 OAuth deferred with 501 placeholder
- ✅ Responsive design via shared style.css from mockup (mobile bottom nav, responsive grids)
- ✅ Single user, no auth
- ✅ SQLite with data/ gitignored

**No placeholders found.** All code blocks are complete.

**Type consistency:** `createWorkout`, `listWorkouts`, `deleteWorkout`, `getPlanWithStatus`, `updatePlanWeek`, `getSetting`, `setSetting`, `getAllSettings`, `seedPlanIfEmpty` — all used consistently across db.js, server.js, and tests.
