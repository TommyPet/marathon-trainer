const { describe, it, before } = require('node:test')
const assert = require('node:assert/strict')
const {
  createDb,
  listWorkouts,
  createWorkout,
  deleteWorkout,
  getSetting,
  setSetting,
  getAllSettings,
  getPlan,
  seedPlanIfEmpty,
} = require('../db')

describe('database module', () => {
  let db

  before(async () => {
    const result = await createDb(':memory:')
    db = result.db
  })

  describe('createDb', () => {
    it('creates all tables', () => {
      const tables = []
      const stmt = db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
      )
      while (stmt.step()) tables.push(stmt.getAsObject().name)
      stmt.free()

      assert.ok(tables.includes('workouts'), 'workouts table exists')
      assert.ok(tables.includes('plan_weeks'), 'plan_weeks table exists')
      assert.ok(tables.includes('settings'), 'settings table exists')
    })
  })

  describe('workouts', () => {
    it('createWorkout and listWorkouts round-trip', () => {
      const w = createWorkout(db, {
        date: '2025-06-01',
        type: 'run',
        distance_km: 10.5,
        duration_min: 55,
        avg_heart_rate: 145,
        notes: 'Morning jog',
        source: 'manual',
      })

      assert.ok(w.id, 'created workout has id')
      assert.equal(w.date, '2025-06-01')
      assert.equal(w.type, 'run')
      assert.equal(w.distance_km, 10.5)
      assert.equal(w.duration_min, 55)
      assert.equal(w.avg_heart_rate, 145)
      assert.equal(w.notes, 'Morning jog')

      const list = listWorkouts(db)
      assert.ok(list.length >= 1, 'listWorkouts returns at least one workout')
      assert.equal(list[0].id, w.id)
    })

    it('deleteWorkout returns true for existing and false for missing', () => {
      const w = createWorkout(db, {
        date: '2025-06-02',
        type: 'run',
        distance_km: 5,
        duration_min: 30,
        source: 'manual',
      })

      assert.equal(deleteWorkout(db, w.id), true)
      assert.equal(deleteWorkout(db, w.id), false)
      assert.equal(deleteWorkout(db, 99999), false)
    })
  })

  describe('settings', () => {
    it('get/set round-trip', () => {
      assert.equal(getSetting(db, 'theme'), null)

      setSetting(db, 'theme', 'dark')
      assert.equal(getSetting(db, 'theme'), 'dark')

      setSetting(db, 'theme', 'light')
      assert.equal(getSetting(db, 'theme'), 'light')
    })

    it('getAllSettings returns object', () => {
      setSetting(db, 'lang', 'en')
      const all = getAllSettings(db)
      assert.equal(typeof all, 'object')
      assert.equal(all.lang, 'en')
      assert.equal(all.theme, 'light')
    })
  })

  describe('seedPlanIfEmpty', () => {
    it('populates 16 weeks', () => {
      seedPlanIfEmpty(db)
      const plan = getPlan(db)
      assert.equal(plan.length, 16)
      assert.equal(plan[0].week_number, 1)
      assert.equal(plan[15].week_number, 16)
      assert.equal(plan[0].target_distance_km, 32)
    })

    it('does not duplicate if called again', () => {
      seedPlanIfEmpty(db)
      const plan = getPlan(db)
      assert.equal(plan.length, 16)
    })
  })
})
