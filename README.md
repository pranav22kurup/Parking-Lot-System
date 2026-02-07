# Smart Parking Lot Backend

This backend implements the low-level design in [design.md](design.md) using Node.js, Express, and SQLite. It supports spot allocation, entry/exit tracking, fee calculation, and real-time availability.

## Features

- Automatic spot allocation by vehicle size.
- Entry/exit session tracking with timestamps.
- Fee calculation based on duration and vehicle type.
- Real-time availability counts per floor.
- Seeded demo data (floors, spots, rate card).

## Requirements

- Node.js 18+ (Node 20+ recommended)
- npm 9+

## Quick Start

1. Install dependencies:
    - `npm install`
2. Start server:
    - `npm start`

The SQLite database file is created in the project root as `parking_lot.db`.

## Scripts

- `npm start` — start the server
- `npm run dev` — start with file watch
- `npm test` — run automated tests

## Configuration

Environment variables:

- `PORT` (optional) — server port (default: 3000)

## API

Base URL: `http://localhost:3000`

### Health

`GET /health`

Response:
```json
{ "status": "ok" }
```

### Entry

`POST /api/v1/parking/entry`

Request:
```json
{ "plateNumber": "ABC-1234", "vehicleType": "CAR" }
```

Response (new session):
```json
{
   "ticketId": "...",
   "spotLabel": "F1-C-11",
   "entryTime": "2026-02-07T11:47:06.765Z",
   "existingSession": false
}
```

Response (already parked):
```json
{
   "ticketId": "...",
   "spotLabel": "F1-C-11",
   "entryTime": "2026-02-07T11:47:06.765Z",
   "existingSession": true
}
```

Errors:

- `409` — no available spots or vehicle type mismatch

### Exit

`POST /api/v1/parking/exit`

Request:
```json
{ "plateNumber": "ABC-1234" }
```

Response:
```json
{
   "ticketId": "...",
   "spotLabel": "F1-C-11",
   "entryTime": "2026-02-07T11:47:06.765Z",
   "exitTime": "2026-02-07T12:10:06.783Z",
   "feeCents": 200,
   "existingSession": false
}
```

Errors:

- `404` — active session not found

### Availability

`GET /api/v1/parking/availability`

Response:
```json
{
   "availability": [
      {
         "floorId": "...",
         "level": 1,
         "available": { "MOTORCYCLE": 10, "CAR": 50, "BUS": 5 }
      }
   ]
}
```

## Data Model (SQLite)

Key tables:

- `parking_lot`, `floor`, `spot`
- `vehicle`, `parking_session`
- `rate_card`

The schema is initialized in [src/db.js](src/db.js) on server startup.

## Allocation & Pricing

- Spot selection prefers the smallest size that fits the vehicle.
- Fee calculation uses a per-type rate card with base time and per-minute rates.
- Daily caps are supported via `max_daily_cents`.

## Testing

Run the test suite:

- `npm test`

Tests are located in [tests/parking.test.js](tests/parking.test.js).

## Project Structure

```
src/
   app.js                # Express app (for tests)
   index.js              # Server startup
   db.js                 # SQLite schema + seed data
   routes/
      parkingRoutes.js    # API routes
   services/
      allocationService.js
      pricingService.js
      availabilityService.js
   utils/
      time.js
tests/
   parking.test.js
```

## Notes

- Database file: `parking_lot.db` in the project root.
- For a fresh database, delete `parking_lot.db` and restart the server.
- This project is designed for local/demo usage; swap SQLite for Postgres for production.
