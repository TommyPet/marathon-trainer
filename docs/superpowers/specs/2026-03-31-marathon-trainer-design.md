# Marathon Trainer Web App — Design Spec
**Date:** 2026-03-31

## Overview
A single-user web app for logging workouts and following an adaptive marathon training plan, with Claude AI coaching and Garmin Fenix 8 integration.

## Stack
- **Backend:** Node.js + Express
- **Database:** SQLite (via `better-sqlite3`)
- **Frontend:** Plain HTML/CSS/JS (no framework)
- **File parsing:** `fit-file-parser` for .fit, `gpxparser` for .gpx

## Project Structure
```
Demo Projekt/
├── server.js          # Express API + static file server
├── db.js              # SQLite setup & queries
├── package.json
├── public/
│   ├── index.html     # Dashboard (charts, recent workouts)
│   ├── log.html       # Manual workout entry + .fit/.gpx upload
│   ├── plan.html      # Training plan view + Claude suggestions
│   └── settings.html  # Claude API key + system prompt config
└── data/
    └── marathon.db    # SQLite database (gitignored)
```

## Database Schema

### workouts
| column | type | notes |
|--------|------|-------|
| id | INTEGER PRIMARY KEY | |
| date | TEXT | ISO 8601 |
| type | TEXT | run / bike / swim / other |
| distance_km | REAL | |
| duration_min | REAL | |
| avg_heart_rate | INTEGER | nullable |
| notes | TEXT | nullable |
| source | TEXT | manual / gpx / fit / garmin-sync |
| created_at | TEXT | ISO 8601 |

### plan_weeks
| column | type | notes |
|--------|------|-------|
| id | INTEGER PRIMARY KEY | |
| week_number | INTEGER | 1–16 |
| target_distance_km | REAL | weekly total |
| long_run_km | REAL | |
| intensity | TEXT | easy / moderate / hard |
| status | TEXT | on-track / behind / ahead (computed) |
| notes | TEXT | Claude suggestions or manual notes |

### settings
| column | type | notes |
|--------|------|-------|
| key | TEXT PRIMARY KEY | |
| value | TEXT | |

Keys: `claude_api_key`, `claude_system_prompt`, `marathon_date`

## API Routes

| method | path | description |
|--------|------|-------------|
| GET | /api/workouts | List all workouts, newest first |
| POST | /api/workouts | Create a workout manually |
| DELETE | /api/workouts/:id | Delete a workout |
| POST | /api/import | Upload .fit or .gpx file, parse & save |
| GET | /api/plan | Get all 16 plan weeks |
| PUT | /api/plan/:week | Update a specific week |
| POST | /api/claude | Proxy call to Claude API |
| GET | /api/settings | Get all settings |
| PUT | /api/settings | Update settings (key/value pairs) |

## Frontend Pages

### Dashboard (`index.html`)
- Countdown to marathon date
- Weekly mileage bar chart — last 8 weeks (Chart.js)
- Heart rate trend line — last 8 weeks
- Last 5 workouts table

### Log Workout (`log.html`)
- Manual form: date, type, distance, duration, heart rate, notes
- File upload section: drag-and-drop or browse for `.fit` / `.gpx`
- On upload: parse file server-side, show preview, confirm save

### Training Plan (`plan.html`)
- 16-week table: week, dates, target distance, long run, intensity, status, notes
- Status badges: on-track (green) / behind (red) / ahead (blue)
- "Ask Claude" button — sends last 4 weeks of workouts + full plan to Claude, streams response into a panel below
- Edit button per week to override targets/notes manually

### Settings (`settings.html`)
- Marathon date picker
- Claude API key input (masked)
- System prompt textarea (pre-filled with marathon coaching instructions)
- Save button

## Claude Integration
- API key and system prompt stored in SQLite settings table
- `/api/claude` endpoint receives `{ message }`, loads key + prompt from DB, calls `claude-sonnet-4-6` (or configurable), streams response back
- Default system prompt:
  > "You are an expert marathon running coach. You have access to the athlete's recent workout data and training plan. Analyze their performance, identify trends, and suggest specific adjustments to upcoming training weeks. Be concise and practical. Focus on realistic goals based on actual performance data."

## Garmin Integration
- **Phase 1 (now):** Upload `.fit` files exported from Garmin Connect. Parsed server-side with `fit-file-parser`.
- **Phase 2 (later):** Garmin Connect OAuth 2.0 sync. Placeholder route `/api/garmin/connect` noted in server.js but not implemented.

## Plan Status Calculation
Each week's status is computed at read time:
- Sum logged `distance_km` for runs in that calendar week
- If actual >= 90% of target → `on-track`
- If actual < 90% of target and week is in the past → `behind`
- If actual > 110% of target → `ahead`
- Future weeks → `pending`

## Non-Goals (v1)
- Multi-user / authentication
- Garmin Connect API OAuth (Phase 2)
- Mobile app
- Strava or other integrations
