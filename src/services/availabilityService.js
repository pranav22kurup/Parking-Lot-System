import db from "../db.js";

export function getAvailabilityByFloor() {
  const floors = db.prepare("SELECT id, level FROM floor ORDER BY level ASC").all();
  return floors.map((floor) => {
    const counts = db
      .prepare(
        "SELECT size, COUNT(*) as count FROM spot WHERE floor_id = ? AND status = 'AVAILABLE' GROUP BY size"
      )
      .all(floor.id);

    const available = { MOTORCYCLE: 0, CAR: 0, BUS: 0 };
    counts.forEach((row) => {
      available[row.size] = row.count;
    });

    return {
      floorId: floor.id,
      level: floor.level,
      available
    };
  });
}
