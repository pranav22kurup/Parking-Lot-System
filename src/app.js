import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import parkingRoutes from "./routes/parkingRoutes.js";

const app = express();

app.use(helmet());
app.use(express.json());
app.use(morgan("combined"));

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/api/v1/parking", parkingRoutes);

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

export default app;
