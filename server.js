const express = require('express')
const path = require('path')
const multer = require('multer')
const { parseFitFile, extractWorkoutFromFit } = require('./parsers/fit')
const { extractWorkoutFromGpx } = require('./parsers/gpx')
const {
  createDb,
  listWorkouts,
  createWorkout,
  deleteWorkout,
  getPlanWithStatus,
  updatePlanWeek,
  getSetting,
  setSetting,
  getAllSettings,
  seedPlanIfEmpty,
} = require('./db')

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } })

function createApp(db, save = () => {}) {
  const app = express()

  app.use(express.json())
  app.use(express.static(path.join(__dirname, 'public')))

  // ── Workouts ────────────────────────────────────────────────────────────────

  app.get('/api/workouts', (_req, res) => {
    res.json(listWorkouts(db))
  })

  app.post('/api/workouts', (req, res) => {
    const { date, type, distance_km, duration_min } = req.body
    if (!date || !type || distance_km == null || duration_min == null) {
      return res.status(400).json({ error: 'Missing required fields: date, type, distance_km, duration_min' })
    }
    const workout = createWorkout(db, req.body)
    save()
    res.status(201).json(workout)
  })

  app.delete('/api/workouts/:id', (req, res) => {
    const deleted = deleteWorkout(db, Number(req.params.id))
    if (!deleted) return res.status(404).json({ error: 'Workout not found' })
    save()
    res.status(204).end()
  })

  // ── File Import ─────────────────────────────────────────────────────────────

  app.post('/api/import', upload.single('file'), async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' })
    }

    const ext = path.extname(req.file.originalname).toLowerCase()

    try {
      let workout
      if (ext === '.fit') {
        const fitData = await parseFitFile(req.file.buffer)
        workout = extractWorkoutFromFit(fitData)
      } else if (ext === '.gpx') {
        workout = extractWorkoutFromGpx(req.file.buffer)
      } else {
        return res.status(400).json({ error: `Unsupported file format: ${ext}` })
      }
      res.json(workout)
    } catch (err) {
      res.status(422).json({ error: `Parse error: ${err.message}` })
    }
  })

  // ── Training Plan ───────────────────────────────────────────────────────────

  app.get('/api/plan', (_req, res) => {
    res.json(getPlanWithStatus(db))
  })

  app.put('/api/plan/:week', (req, res) => {
    const week = Number(req.params.week)
    if (!Number.isInteger(week) || week < 1 || week > 16) {
      return res.status(400).json({ error: 'Week must be an integer between 1 and 16' })
    }
    const { target_distance_km, long_run_km, intensity } = req.body
    if (target_distance_km == null || long_run_km == null || !intensity) {
      return res.status(400).json({ error: 'Missing required fields: target_distance_km, long_run_km, intensity' })
    }
    const updated = updatePlanWeek(db, week, req.body)
    save()
    res.json(updated)
  })

  // ── Settings ────────────────────────────────────────────────────────────────

  const ALLOWED_SETTINGS = [
    'claude_api_key',
    'claude_system_prompt',
    'claude_model',
    'marathon_date',
    'marathon_name',
    'plan_start_date',
    'goal_time',
  ]

  app.get('/api/settings', (_req, res) => {
    res.json(getAllSettings(db))
  })

  app.put('/api/settings', (req, res) => {
    const body = req.body
    for (const [key, value] of Object.entries(body)) {
      if (ALLOWED_SETTINGS.includes(key)) {
        setSetting(db, key, value)
      }
    }
    save()
    res.json(getAllSettings(db))
  })

  // ── Claude Proxy ────────────────────────────────────────────────────────────

  app.post('/api/claude', async (req, res) => {
    const { message } = req.body
    if (!message) {
      return res.status(400).json({ error: 'Missing required field: message' })
    }

    const apiKey = getSetting(db, 'claude_api_key')
    if (!apiKey) {
      return res.status(400).json({ error: 'Claude API key not configured. Set it in Settings.' })
    }

    const model = getSetting(db, 'claude_model') || 'claude-sonnet-4-20250514'
    const systemPrompt = getSetting(db, 'claude_system_prompt') || 'You are a helpful marathon training coach.'

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          system: systemPrompt,
          messages: [{ role: 'user', content: message }],
        }),
      })

      if (!response.ok) {
        const err = await response.text()
        return res.status(502).json({ error: `Anthropic API error: ${err}` })
      }

      const data = await response.json()
      const text = data.content && data.content[0] && data.content[0].text
      res.json({ text: text || '' })
    } catch (err) {
      res.status(502).json({ error: `Failed to reach Anthropic API: ${err.message}` })
    }
  })

  // ── Garmin Placeholder ──────────────────────────────────────────────────────

  app.get('/api/garmin/connect', (_req, res) => {
    res.status(501).json({ error: 'not yet implemented' })
  })

  return app
}

// ── Entry Point ───────────────────────────────────────────────────────────────

if (require.main === module) {
  (async () => {
    const { db, save } = await createDb('marathon.db')
    seedPlanIfEmpty(db)
    save()
    const app = createApp(db, save)
    app.listen(3000, () => console.log('Marathon Trainer → http://localhost:3000'))
  })()
}

module.exports = { createApp }
