import db from "../db.js";
import { minutesDiff } from "../utils/time.js";

export function calculateFeeCents({ entryTime, exitTime, vehicleType }) {
  const rate = db
    .prepare(
      "SELECT base_minutes, base_fee_cents, per_minute_cents, max_daily_cents FROM rate_card WHERE vehicle_type = ?"
    )
    .get(vehicleType);

  if (!rate) {
    throw new Error(`No rate card for vehicle type ${vehicleType}`);
  }

  const durationMinutes = minutesDiff(entryTime, exitTime);
  let fee = rate.base_fee_cents;

  if (durationMinutes > rate.base_minutes) {
    fee += (durationMinutes - rate.base_minutes) * rate.per_minute_cents;
  }

  if (rate.max_daily_cents !== null && rate.max_daily_cents !== undefined) {
    fee = Math.min(fee, rate.max_daily_cents);
  }

  return fee;
}
