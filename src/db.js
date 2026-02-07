import Database from "better-sqlite3";
import { v4 as uuidv4 } from "uuid";
import { nowIso } from "./utils/time.js";

const db = new Database("parking_lot.db");

db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS parking_lot (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS floor (
  id TEXT PRIMARY KEY,
  parking_lot_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (parking_lot_id) REFERENCES parking_lot(id)
);

CREATE TABLE IF NOT EXISTS spot (
  id TEXT PRIMARY KEY,
  floor_id TEXT NOT NULL,
  size TEXT NOT NULL CHECK (size IN ('MOTORCYCLE','CAR','BUS')),
  status TEXT NOT NULL CHECK (status IN ('AVAILABLE','OCCUPIED','RESERVED')),
  label TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (floor_id) REFERENCES floor(id)
);

CREATE INDEX IF NOT EXISTS idx_spot_floor_size_status ON spot (floor_id, size, status);
CREATE INDEX IF NOT EXISTS idx_spot_status ON spot (status);

CREATE TABLE IF NOT EXISTS vehicle (
  id TEXT PRIMARY KEY,
  plate_number TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('MOTORCYCLE','CAR','BUS')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parking_session (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL,
  spot_id TEXT NOT NULL,
  entry_time TEXT NOT NULL,
  exit_time TEXT,
  fee_cents INTEGER,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE','CLOSED','CANCELLED')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  FOREIGN KEY (spot_id) REFERENCES spot(id)
);

CREATE INDEX IF NOT EXISTS idx_session_vehicle_status ON parking_session (vehicle_id, status);
CREATE INDEX IF NOT EXISTS idx_session_spot_status ON parking_session (spot_id, status);
CREATE INDEX IF NOT EXISTS idx_session_status ON parking_session (status);

CREATE TABLE IF NOT EXISTS rate_card (
  id TEXT PRIMARY KEY,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('MOTORCYCLE','CAR','BUS')),
  base_minutes INTEGER NOT NULL,
  base_fee_cents INTEGER NOT NULL,
  per_minute_cents INTEGER NOT NULL,
  max_daily_cents INTEGER,
  created_at TEXT NOT NULL
);
`);

function seedIfEmpty() {
  const lotCount = db.prepare("SELECT COUNT(*) as count FROM parking_lot").get().count;
  if (lotCount > 0) return;

  const lotId = uuidv4();
  db.prepare(
    "INSERT INTO parking_lot (id, name, address, created_at) VALUES (?, ?, ?, ?)"
  ).run(lotId, "Downtown Smart Lot", "123 Main St", nowIso());

  const floorIds = [];
  for (let level = 1; level <= 3; level += 1) {
    const floorId = uuidv4();
    floorIds.push(floorId);
    db.prepare(
      "INSERT INTO floor (id, parking_lot_id, level, created_at) VALUES (?, ?, ?, ?)"
    ).run(floorId, lotId, level, nowIso());
  }

  const insertSpot = db.prepare(
    "INSERT INTO spot (id, floor_id, size, status, label, updated_at) VALUES (?, ?, ?, 'AVAILABLE', ?, ?)"
  );

  floorIds.forEach((floorId, floorIndex) => {
    let counter = 1;
    const floorLabel = floorIndex + 1;
    for (let i = 0; i < 10; i += 1) {
      insertSpot.run(uuidv4(), floorId, "MOTORCYCLE", `F${floorLabel}-M-${counter}`, nowIso());
      counter += 1;
    }
    for (let i = 0; i < 50; i += 1) {
      insertSpot.run(uuidv4(), floorId, "CAR", `F${floorLabel}-C-${counter}`, nowIso());
      counter += 1;
    }
    for (let i = 0; i < 5; i += 1) {
      insertSpot.run(uuidv4(), floorId, "BUS", `F${floorLabel}-B-${counter}`, nowIso());
      counter += 1;
    }
  });

  const insertRate = db.prepare(
    "INSERT INTO rate_card (id, vehicle_type, base_minutes, base_fee_cents, per_minute_cents, max_daily_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  insertRate.run(uuidv4(), "MOTORCYCLE", 30, 100, 2, 1500, nowIso());
  insertRate.run(uuidv4(), "CAR", 30, 200, 5, 3000, nowIso());
  insertRate.run(uuidv4(), "BUS", 30, 500, 12, 7000, nowIso());
}

seedIfEmpty();

export default db;
