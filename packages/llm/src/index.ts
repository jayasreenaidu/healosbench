import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "crypto";

const TOOL_DEFINITION = {
  name: "extract_clinical_data",
  description: "Extract structured clinical data from a doctor-patient transcript.",
  input_schema: {
    type: "object",
    required: ["chief_complaint","vitals","medications","diagnoses","plan","follow_up"],
    properties: {
      chief_complaint: { type: "string" },
      vitals: { type: "object", properties: { bp: { type: ["string","null"] }, hr: { type: ["number","null"] }, temp_f: { type: ["number","null"] }, spo2: { type: ["number","null"] } } },
      medications: { type: "array", items: { type: "object", required: ["name","dose","frequency","route"], properties: { name: { type: "string" }, dose: { type: "string" }, frequency: { type: "string" }, route: { type: "string" } } } },
      diagnoses: { type: "array", items: { type: "object", required: ["description"], properties: { description: { type: "string" }, icd10: { type: "string" } } } },
      plan: { type: "array", items: { type: "string" } },
      follow_up: { type: "object", properties: { interval_days: { type: ["number","null"] }, reason: { type: ["string","null"] } } }
    }
  }
};

const FEW_SHOT = `Example 1:
Transcript: "Patient presents with chest pain. BP 130/85, HR 88. Taking aspirin 81mg daily orally. Diagnosis: Hypertension (I10). Plan: Continue aspirin, follow up in 30 days."
Output: chief_complaint=chest pain, vitals=bp:130/85 hr:88, medications=aspirin 81mg daily oral, diagnoses=Hypertension I10, plan=Continue aspirin, follow_up=30 days`;

function getSystemPrompt(strategy) {
  if (strategy === "zero_shot") return "You are a clinical data extraction assistant. Extract structured medical information from doctor-patient transcripts and call the extract_clinical_data tool. Only include information explicitly stated. Use null for missing values.";
  if (strategy === "few_shot") return `You are a clinical data extraction assistant. Extract structured medical information and call extract_clinical_data.\n\nExamples:\n${FEW_SHOT}\n\nFollow these examples. Use null for missing values.`;
  return "You are a clinical data extraction assistant. Think step by step: 1) chief complaint 2) vitals 3) medications with dose/frequency/route 4) diagnoses with ICD10 5) plan items 6) follow-up. Then call extract_clinical_data. Use null for missing values.";
}

export function hashPrompt(strategy) {
  return createHash("sha256").update(getSystemPrompt(strategy) + JSON.stringify(TOOL_DEFINITION)).digest("hex").slice(0,16);
}

export async function extractClinicalData(client, transcript, strategy) {
  const systemPrompt = getSystemPrompt(strategy);
  const trace = [];
  let totalIn=0, totalOut=0, totalCacheRead=0, totalCacheWrite=0;
  const messages = [{ role: "user", content: `Extract clinical data from this transcript:\n\n${transcript}` }];
  let lastExtraction = null;
  let schemaValid = false;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 2048,
      system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
      tools: [TOOL_DEFINITION],
      tool_choice: { type: "any" },
      messages,
    });
    const u = response.usage;
    totalIn += u.input_tokens||0;
    totalOut += u.output_tokens||0;
    totalCacheRead += u.cache_read_input_tokens||0;
    totalCacheWrite += u.cache_creation_input_tokens||0;
    const toolUse = response.content.find(b => b.type === "tool_use");
    const textBlock = response.content.find(b => b.type === "text");
    let parsed = null, validationErrors = [];
    if (toolUse) {
      parsed = toolUse.input;
      if (parsed && parsed.chief_complaint && parsed.vitals && parsed.medications && parsed.diagnoses && parsed.plan && parsed.follow_up) {
        schemaValid = true; lastExtraction = parsed;
      } else { validationErrors = ["Missing required fields"]; }
    } else { validationErrors = ["No tool use found"]; }
    trace.push({ attempt, request_messages: messages, response_text: textBlock?.text || JSON.stringify(parsed), parsed, validation_errors: validationErrors, input_tokens: u.input_tokens||0, output_tokens: u.output_tokens||0, cache_read_tokens: u.cache_read_input_tokens||0, cache_write_tokens: u.cache_creation_input_tokens||0 });
    if (schemaValid) break;
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: `Fix these errors and try again:\n${validationErrors.join("\n")}` });
  }
  return { extraction: lastExtraction, schema_valid: schemaValid, attempts: trace.length, trace, input_tokens: totalIn, output_tokens: totalOut, cache_read_tokens: totalCacheRead, cache_write_tokens: totalCacheWrite };
}
