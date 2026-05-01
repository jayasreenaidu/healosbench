import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import runsRouter from "./routes/runs";

const app = new Hono();

app.use(logger());
app.use("/*", cors({
  origin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  allowMethods: ["GET","POST","OPTIONS"],
  allowHeaders: ["Content-Type","Authorization"],
  credentials: true,
}));

app.get("/", (c) => c.text("HEALOSBENCH API OK"));
app.route("/api/v1/runs", runsRouter);

export default app;
