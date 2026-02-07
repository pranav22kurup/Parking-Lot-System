import express from "express";
import { z } from "zod";
import db from "../db.js";
import { allocateSpot, releaseSpot } from "../services/allocationService.js";
import { calculateFeeCents } from "../services/pricingService.js";
import { getAvailabilityByFloor } from "../services/availabilityService.js";
import { nowIso } from "../utils/time.js";
import { v4 as uuidv4 } from "uuid";

const router = express.Router();

const entrySchema = z.object({
  plateNumber: z.string().min(2).max(32),
  vehicleType: z.enum(["MOTORCYCLE", "CAR", "BUS"])
});

const exitSchema = z.object({
  plateNumber: z.string().min(2).max(32)
});

router.post("/entry", (req, res) => {
  const parse = entrySchema.safeParse(req.body);
  if (!parse.success) {
    return res.status(400).json({ error: "Invalid request", details: parse.error.flatten() });
  }

  const { plateNumber, vehicleType } = parse.data;

  const tx = db.transaction(() => {
    let vehicle = db
      .prepare("SELECT id, plate_number, type FROM vehicle WHERE plate_number = ?")
      .get(plateNumber);

    if (!vehicle) {
      const vehicleId = uuidv4();
      db.prepare(
        "INSERT INTO vehicle (id, plate_number, type, created_at) VALUES (?, ?, ?, ?)"
      ).run(vehicleId, plateNumber, vehicleType, nowIso());
      vehicle = { id: vehicleId, plate_number: plateNumber, type: vehicleType };
    } else if (vehicle.type !== vehicleType) {
      throw new Error("Vehicle type mismatch for plate number");
    }

    const existingSession = db
      .prepare(
        "SELECT id, spot_id, entry_time, status FROM parking_session WHERE vehicle_id = ? AND status = 'ACTIVE'"
      )
      .get(vehicle.id);

    if (existingSession) {
      const spot = db
        .prepare("SELECT label FROM spot WHERE id = ?")
        .get(existingSession.spot_id);
      return {
        ticketId: existingSession.id,
        spotLabel: spot?.label ?? null,
        entryTime: existingSession.entry_time,
        existing: true
      };
    }

    const spot = allocateSpot(vehicleType);
    if (!spot) {
      return { noSpot: true };
    }

    const ticketId = uuidv4();
    const entryTime = nowIso();

    db.prepare(
      "INSERT INTO parking_session (id, vehicle_id, spot_id, entry_time, status, created_at) VALUES (?, ?, ?, ?, 'ACTIVE', ?)"
    ).run(ticketId, vehicle.id, spot.id, entryTime, entryTime);

    return {
      ticketId,
      spotLabel: spot.label,
      entryTime,
      existing: false
    };
  });

  try {
    const result = tx();
    if (result.noSpot) {
      return res.status(409).json({ error: "No available spots" });
    }
    return res.status(200).json({
      ticketId: result.ticketId,
      spotLabel: result.spotLabel,
      entryTime: result.entryTime,
      existingSession: result.existing
    });
  } catch (error) {
    return res.status(409).json({ error: error.message });
  }
});

router.post("/exit", (req, res) => {
  const parse = exitSchema.safeParse(req.body);
  if (!parse.success) {
    return res.status(400).json({ error: "Invalid request", details: parse.error.flatten() });
  }

  const { plateNumber } = parse.data;

  const tx = db.transaction(() => {
    const vehicle = db
      .prepare("SELECT id, plate_number, type FROM vehicle WHERE plate_number = ?")
      .get(plateNumber);

    if (!vehicle) {
      return { notFound: true };
    }

    const session = db
      .prepare(
        "SELECT id, spot_id, entry_time, exit_time, fee_cents, status FROM parking_session WHERE vehicle_id = ? ORDER BY entry_time DESC LIMIT 1"
      )
      .get(vehicle.id);

    if (!session) {
      return { notFound: true };
    }

    if (session.status === "CLOSED") {
      const spot = db.prepare("SELECT label FROM spot WHERE id = ?").get(session.spot_id);
      return {
        ticketId: session.id,
        spotLabel: spot?.label ?? null,
        entryTime: session.entry_time,
        exitTime: session.exit_time,
        feeCents: session.fee_cents,
        existing: true
      };
    }

    const exitTime = nowIso();
    const feeCents = calculateFeeCents({
      entryTime: session.entry_time,
      exitTime,
      vehicleType: vehicle.type
    });

    db.prepare(
      "UPDATE parking_session SET exit_time = ?, fee_cents = ?, status = 'CLOSED' WHERE id = ?"
    ).run(exitTime, feeCents, session.id);

    releaseSpot(session.spot_id);

    const spot = db.prepare("SELECT label FROM spot WHERE id = ?").get(session.spot_id);

    return {
      ticketId: session.id,
      spotLabel: spot?.label ?? null,
      entryTime: session.entry_time,
      exitTime,
      feeCents,
      existing: false
    };
  });

  try {
    const result = tx();
    if (result.notFound) {
      return res.status(404).json({ error: "Active session not found" });
    }
    return res.status(200).json({
      ticketId: result.ticketId,
      spotLabel: result.spotLabel,
      entryTime: result.entryTime,
      exitTime: result.exitTime,
      feeCents: result.feeCents,
      existingSession: result.existing
    });
  } catch (error) {
    return res.status(500).json({ error: "Failed to process exit", details: error.message });
  }
});

router.get("/availability", (req, res) => {
  try {
    const availability = getAvailabilityByFloor();
    return res.status(200).json({ availability });
  } catch (error) {
    return res.status(500).json({ error: "Failed to fetch availability" });
  }
});

export default router;
