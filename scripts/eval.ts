import { config } from "dotenv";
import { join } from "path";
config({ path: join(process.cwd(), "apps/server/.env") });

import { startRun } from "../apps/server/src/services/runner.service";

const args = process.argv.slice(2);
const strategy = args.find(a => a.startsWith("--strategy="))?.split("=")[1];
const model = args.find(a => a.startsWith("--model="))?.split("=")[1] ?? "claude-haiku-4-5-20251001";

if (!strategy) {
  console.error("Usage: bun run eval -- --strategy=zero_shot|few_shot|cot");
  process.exit(1);
}

console.log(`\n HEALOSBENCH CLI`);
console.log(`Strategy: ${strategy}`);
console.log(`Model: ${model}`);
console.log(`Starting...\n`);

const run = await startRun(strategy, model, undefined, false, (event) => {
  const data = event.replace("data: ","").trim();
  if (data === "done") return;
  try {
    const p = JSON.parse(data);
    if (p.type === "case_complete") {
      console.log(`  ${p.transcriptId} — F1: ${p.scores?.aggregate?.toFixed(3) ?? "cached"}`);
    }
  } catch {}
});

console.log(`\n${"=".repeat(50)}`);
console.log(`Strategy:       ${run.strategy}`);
console.log(`Cases:          ${run.completed_cases}/${run.total_cases}`);
console.log(`Cost:           $${run.total_cost_usd.toFixed(4)}`);
console.log(`Cache tokens:   ${run.total_cache_read_tokens}`);
console.log(`Hallucinations: ${run.hallucination_count}`);
console.log(`Schema fails:   ${run.schema_failure_count}`);
console.log(`\nFIELD SCORES:`);
console.log(`  chief_complaint: ${run.field_scores.chief_complaint.toFixed(3)}`);
console.log(`  vitals:          ${run.field_scores.vitals.toFixed(3)}`);
console.log(`  medications:     ${run.field_scores.medications.toFixed(3)}`);
console.log(`  diagnoses:       ${run.field_scores.diagnoses.toFixed(3)}`);
console.log(`  plan:            ${run.field_scores.plan.toFixed(3)}`);
console.log(`  follow_up:       ${run.field_scores.follow_up.toFixed(3)}`);
console.log(`  AGGREGATE F1:    ${run.aggregate_f1.toFixed(3)}`);
console.log(`${"=".repeat(50)}\n`);
