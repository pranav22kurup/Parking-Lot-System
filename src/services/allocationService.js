import db from "../db.js";
import { nowIso } from "../utils/time.js";

const SIZE_PRIORITY = {
  MOTORCYCLE: 1,
  CAR: 2,
  BUS: 3
};

const ALLOWED_SIZES = {
  MOTORCYCLE: ["MOTORCYCLE", "CAR", "BUS"],
  CAR: ["CAR", "BUS"],
  BUS: ["BUS"]
};

function buildSizeOrderCase(orderedSizes) {
  const parts = orderedSizes.map((size, index) => `WHEN '${size}' THEN ${index + 1}`);
  return `CASE size ${parts.join(" ")} ELSE 99 END`;
}

export function allocateSpot(vehicleType) {
  const allowedSizes = ALLOWED_SIZES[vehicleType];
  if (!allowedSizes) {
    throw new Error(`Unsupported vehicle type ${vehicleType}`);
  }

  const sizeOrderCase = buildSizeOrderCase(allowedSizes);
  const placeholders = allowedSizes.map(() => "?").join(",");

  const tx = db.transaction(() => {
    const candidate = db
      .prepare(
        `SELECT id, floor_id, size, status, label, updated_at
         FROM spot
         WHERE status = 'AVAILABLE'
           AND size IN (${placeholders})
         ORDER BY ${sizeOrderCase} ASC, floor_id ASC, label ASC
         LIMIT 1`
      )
      .get(...allowedSizes);

    if (!candidate) return null;

    const result = db
      .prepare(
        "UPDATE spot SET status = 'OCCUPIED', updated_at = ? WHERE id = ? AND status = 'AVAILABLE'"
      )
      .run(nowIso(), candidate.id);

    if (result.changes === 0) return null;

    return db
      .prepare(
        "SELECT id, floor_id, size, status, label, updated_at FROM spot WHERE id = ?"
      )
      .get(candidate.id);
  });

  let spot = tx();

  if (!spot) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      spot = tx();
      if (spot) break;
    }
  }

  return spot;
}

export function releaseSpot(spotId) {
  return db
    .prepare("UPDATE spot SET status = 'AVAILABLE', updated_at = ? WHERE id = ?")
    .run(nowIso(), spotId);
}

export function getAllowedSizes(vehicleType) {
  return ALLOWED_SIZES[vehicleType] ?? [];
}

export function getSizePriority(size) {
  return SIZE_PRIORITY[size] ?? 99;
}
