# Smart Parking Lot Backend — Low-Level Design

Date: 2026-02-07

## 1. Overview
This document defines the low-level architecture for a smart parking lot backend that manages vehicle entry/exit, spot allocation, fee calculation, and real-time availability. The design targets high concurrency, correctness, and operational observability.

## 2. Core Concepts
- **Vehicle**: An incoming object with a `type` (motorcycle, car, bus) and `plateNumber`.
- **Spot**: A physical parking space with a `size` category and an occupancy state.
- **Ticket (ParkingSession)**: A transaction that records entry/exit times, spot assignment, and calculated fee.
- **Floor**: Logical grouping of spots.

## 3. Data Model (Relational Schema)
> The schema below is normalized and supports high-concurrency updates.

### 3.1 Tables
#### `parking_lot`
| Column | Type | Notes |
|---|---|---|
| id | UUID (PK) | Parking lot identifier |
| name | VARCHAR | Human-readable name |
| address | VARCHAR | Physical address |
| created_at | TIMESTAMP | Creation time |

#### `floor`
| Column | Type | Notes |
|---|---|---|
| id | UUID (PK) | Floor identifier |
| parking_lot_id | UUID (FK) | References `parking_lot.id` |
| level | INT | Floor number |
| created_at | TIMESTAMP | Creation time |

#### `spot`
| Column | Type | Notes |
|---|---|---|
| id | UUID (PK) | Spot identifier |
| floor_id | UUID (FK) | References `floor.id` |
| size | ENUM('MOTORCYCLE','CAR','BUS') | Spot size |
| status | ENUM('AVAILABLE','OCCUPIED','RESERVED') | Current state |
| label | VARCHAR | Physical label (e.g., "B2-045") |
| updated_at | TIMESTAMP | Last update time |

Indexes:
- `spot(floor_id, size, status)` for availability queries
- `spot(status)` for monitoring

#### `vehicle`
| Column | Type | Notes |
|---|---|---|
| id | UUID (PK) | Vehicle identifier |
| plate_number | VARCHAR | Unique vehicle identifier |
| type | ENUM('MOTORCYCLE','CAR','BUS') | Vehicle type |
| created_at | TIMESTAMP | First seen |

Unique:
- `vehicle(plate_number)`

#### `parking_session`
| Column | Type | Notes |
|---|---|---|
| id | UUID (PK) | Ticket ID |
| vehicle_id | UUID (FK) | References `vehicle.id` |
| spot_id | UUID (FK) | References `spot.id` |
| entry_time | TIMESTAMP | Time of entry |
| exit_time | TIMESTAMP | Time of exit (nullable) |
| fee_cents | BIGINT | Fee in cents (nullable until exit) |
| status | ENUM('ACTIVE','CLOSED','CANCELLED') | Session state |
| created_at | TIMESTAMP | Creation time |

Indexes:
- `parking_session(vehicle_id, status)`
- `parking_session(spot_id, status)`
- `parking_session(status)`

#### `rate_card`
| Column | Type | Notes |
|---|---|---|
| id | UUID (PK) | Rate plan ID |
| vehicle_type | ENUM('MOTORCYCLE','CAR','BUS') | Vehicle type |
| base_minutes | INT | Base time before rate applies |
| base_fee_cents | INT | Base fee |
| per_minute_cents | INT | Per-minute rate |
| max_daily_cents | INT | Optional daily cap |
| created_at | TIMESTAMP | Creation time |

#### `availability_snapshot` (optional cache)
| Column | Type | Notes |
|---|---|---|
| floor_id | UUID (FK) | References `floor.id` |
| size | ENUM('MOTORCYCLE','CAR','BUS') | Spot size |
| available_count | INT | Current count |
| updated_at | TIMESTAMP | Last update time |

## 4. Service Responsibilities

### 4.1 Entry Service
- Validates vehicle.
- Allocates a spot.
- Creates a `parking_session` with `entry_time`.
- Transitions `spot.status` to `OCCUPIED`.

### 4.2 Exit Service
- Locates active session by `plate_number`.
- Calculates fee.
- Updates `parking_session.exit_time`, `fee_cents`, `status=CLOSED`.
- Transitions `spot.status` to `AVAILABLE`.

### 4.3 Allocation Service
- Chooses best-fit spot by size and availability.
- Locks spot to avoid double allocation.

### 4.4 Pricing Service
- Calculates fee based on duration and vehicle type.
- Supports caps, grace periods, and tiered rates.

### 4.5 Availability Service
- Maintains real-time counts in cache or `availability_snapshot`.

## 5. Spot Allocation Algorithm

### 5.1 Requirements
- Match vehicle type to spot size.
- Prefer smallest possible size that fits.
- Ensure atomic allocation under concurrency.

### 5.2 Mapping
- MOTORCYCLE → MOTORCYCLE, CAR, BUS
- CAR → CAR, BUS
- BUS → BUS only

### 5.3 Pseudocode
1. Determine allowed sizes by vehicle type.
2. Query for `AVAILABLE` spot where `size IN allowedSizes`.
3. Order by size priority (smallest first), floor preference, distance, etc.
4. Atomically set to `OCCUPIED` and return if successful.

Example SQL (PostgreSQL):
```
WITH candidate AS (
  SELECT id
  FROM spot
  WHERE status = 'AVAILABLE'
    AND size = ANY(:allowed_sizes)
  ORDER BY size_priority ASC, floor_id ASC, label ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED
)
UPDATE spot s
SET status = 'OCCUPIED', updated_at = NOW()
FROM candidate c
WHERE s.id = c.id
RETURNING s.*;
```

## 6. Fee Calculation Logic

### 6.1 Inputs
- `entry_time`, `exit_time`, `vehicle_type`
- `rate_card` for type

### 6.2 Example Formula
Let duration in minutes be $D$.

If $D \le base\_minutes$ then
$$fee = base\_fee$$
Else
$$fee = base\_fee + (D - base\_minutes) * per\_minute\_cents$$

If $max\_daily\_cents$ is set, apply:
$$fee = \min(fee, max\_daily\_cents)$$

## 7. Concurrency Handling

### 7.1 Entry Concurrency
- Use row-level locking (`FOR UPDATE SKIP LOCKED`) to avoid two vehicles taking the same spot.
- Make `spot.status` update and `parking_session` creation in a single transaction.

### 7.2 Exit Concurrency
- Lock the active `parking_session` row for a vehicle.
- Update `spot.status` and `parking_session` in a single transaction.

### 7.3 Idempotency
- Entry requests can include a client-generated idempotency key.
- Exit requests for same session should return same fee if already closed.

## 8. API Endpoints (REST Example)

### 8.1 Entry
`POST /api/v1/parking/entry`
```json
{
  "plateNumber": "ABC-1234",
  "vehicleType": "CAR"
}
```
Response:
```json
{
  "ticketId": "...",
  "spotLabel": "B2-045",
  "entryTime": "2026-02-07T10:15:00Z"
}
```

### 8.2 Exit
`POST /api/v1/parking/exit`
```json
{
  "plateNumber": "ABC-1234"
}
```
Response:
```json
{
  "ticketId": "...",
  "spotLabel": "B2-045",
  "entryTime": "2026-02-07T10:15:00Z",
  "exitTime": "2026-02-07T13:05:00Z",
  "feeCents": 750
}
```

### 8.3 Availability
`GET /api/v1/parking/availability`
Response:
```json
{
  "floorId": "...",
  "available": {
    "MOTORCYCLE": 12,
    "CAR": 85,
    "BUS": 3
  }
}
```

## 9. Sequence Flows

### 9.1 Entry Flow
1. Client calls Entry API.
2. Allocation Service selects a spot using row locks.
3. Transaction creates `parking_session` and updates `spot.status`.
4. Availability cache updated.
5. Response with ticket and spot.

### 9.2 Exit Flow
1. Client calls Exit API with plate.
2. Session located and locked.
3. Pricing Service computes fee.
4. Update `parking_session` and `spot.status`.
5. Availability cache updated.
6. Response with fee.

## 10. Observability
- Metrics: occupancy rate, average duration, allocation latency, failed allocations.
- Logs: entry/exit events with `ticketId`.
- Alerts: no available spots, pricing failures, DB lock contention.

## 11. Edge Cases
- No available spots → return 409 conflict with reason.
- Vehicle already inside → return existing active ticket.
- Multiple exits for same ticket → idempotent response.

## 12. Future Extensions
- Reservations and pre-booking.
- EV charging spot management.
- Dynamic pricing based on occupancy.
- Integration with payment gateways.
