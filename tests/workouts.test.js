const { test, describe, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { createDb, seedPlanIfEmpty } = require('../db')
const { createApp } = require('../server')

let app

beforeEach(async () => {
  const { db, save } = await createDb(':memory:')
  seedPlanIfEmpty(db)
  app = createApp(db, save)
})

describe('GET /api/workouts', () => {
  test('returns empty array initially', async () => {
    const res = await request(app).get('/api/workouts')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.body))
    assert.equal(res.body.length, 0)
  })
})

describe('POST /api/workouts', () => {
  test('creates a workout and returns 201', async () => {
    const workout = {
      date: '2026-03-30',
      type: 'run',
      distance_km: 10,
      duration_min: 55,
    }
    const res = await request(app).post('/api/workouts').send(workout)
    assert.equal(res.status, 201)
    assert.equal(res.body.date, '2026-03-30')
    assert.equal(res.body.type, 'run')
    assert.equal(res.body.distance_km, 10)
    assert.equal(res.body.duration_min, 55)
    assert.ok(res.body.id)
  })

  test('returns 400 when required fields are missing', async () => {
    const res = await request(app).post('/api/workouts').send({ date: '2026-03-30' })
    assert.equal(res.status, 400)
    assert.ok(res.body.error)
  })
})

describe('DELETE /api/workouts/:id', () => {
  test('returns 204 when workout exists', async () => {
    const created = await request(app).post('/api/workouts').send({
      date: '2026-03-30',
      type: 'run',
      distance_km: 5,
      duration_min: 30,
    })
    const id = created.body.id
    const res = await request(app).delete(`/api/workouts/${id}`)
    assert.equal(res.status, 204)
  })

  test('returns 404 for non-existent workout', async () => {
    const res = await request(app).delete('/api/workouts/9999')
    assert.equal(res.status, 404)
  })
})
