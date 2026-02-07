import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import app from "../src/app.js";

const server = app;

test("health endpoint returns ok", async () => {
  const res = await request(server).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
});

test("entry allocates a spot and exit closes session", async () => {
  const plate = `TEST-${Date.now()}`;
  const entryRes = await request(server)
    .post("/api/v1/parking/entry")
    .send({ plateNumber: plate, vehicleType: "CAR" });

  assert.equal(entryRes.status, 200);
  assert.ok(entryRes.body.ticketId);
  assert.ok(entryRes.body.spotLabel);
  assert.ok(entryRes.body.entryTime);

  const availabilityRes = await request(server).get(
    "/api/v1/parking/availability"
  );
  assert.equal(availabilityRes.status, 200);
  assert.ok(Array.isArray(availabilityRes.body.availability));

  const exitRes = await request(server)
    .post("/api/v1/parking/exit")
    .send({ plateNumber: plate });

  assert.equal(exitRes.status, 200);
  assert.ok(exitRes.body.exitTime);
  assert.ok(Number.isInteger(exitRes.body.feeCents));
});

test("entry idempotency returns existing session", async () => {
  const plate = `TEST-${Date.now()}-IDEMP`;
  const first = await request(server)
    .post("/api/v1/parking/entry")
    .send({ plateNumber: plate, vehicleType: "MOTORCYCLE" });

  const second = await request(server)
    .post("/api/v1/parking/entry")
    .send({ plateNumber: plate, vehicleType: "MOTORCYCLE" });

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(second.body.existingSession, true);
  assert.equal(first.body.ticketId, second.body.ticketId);

  await request(server)
    .post("/api/v1/parking/exit")
    .send({ plateNumber: plate });
});
