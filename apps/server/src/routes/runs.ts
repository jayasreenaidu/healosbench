import { Hono } from "hono";
import { stream } from "hono/streaming";
import { startRun, getRun, getAllRuns } from "../services/runner.service";

const runs = new Hono();

runs.get("/", (c) => c.json(getAllRuns()));

runs.get("/:id", (c) => {
  const run = getRun(c.req.param("id"));
  if (!run) return c.json({ error: "Not found" }, 404);
  return c.json(run);
});

runs.post("/", async (c) => {
  const body = await c.req.json();
  const { strategy, model, dataset_filter, force } = body;
  if (!strategy || !model) return c.json({ error: "strategy and model required" }, 400);
  return stream(c, async (s) => {
    await startRun(strategy, model, dataset_filter, force ?? false, async (event) => {
      await s.write(event);
    });
    await s.write("data: done\n\n");
  });
});

export default runs;
