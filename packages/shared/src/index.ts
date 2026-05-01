export interface Vitals { bp: string | null; hr: number | null; temp_f: number | null; spo2: number | null; }
export interface Medication { name: string; dose: string; frequency: string; route: string; }
export interface Diagnosis { description: string; icd10?: string; }
export interface FollowUp { interval_days: number | null; reason: string | null; }
export interface ClinicalExtraction { chief_complaint: string; vitals: Vitals; medications: Medication[]; diagnoses: Diagnosis[]; plan: string[]; follow_up: FollowUp; }
export type PromptStrategy = "zero_shot" | "few_shot" | "cot";
export interface FieldScores { chief_complaint: number; vitals: number; medications: number; diagnoses: number; plan: number; follow_up: number; aggregate: number; }
export interface LLMAttempt { attempt: number; request_messages: unknown[]; response_text: string; parsed: ClinicalExtraction | null; validation_errors: string[]; input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number; }
export interface CaseResult { transcript_id: string; strategy: PromptStrategy; model: string; prediction: ClinicalExtraction | null; scores: FieldScores; hallucination_count: number; schema_valid: boolean; attempts: number; input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number; cost_usd: number; wall_time_ms: number; prompt_hash: string; llm_trace: LLMAttempt[]; }
export interface RunSummary { id: string; strategy: PromptStrategy; model: string; status: "pending"|"running"|"completed"|"failed"; prompt_hash: string; total_cases: number; completed_cases: number; aggregate_f1: number; field_scores: FieldScores; hallucination_count: number; schema_failure_count: number; total_input_tokens: number; total_output_tokens: number; total_cache_read_tokens: number; total_cache_write_tokens: number; total_cost_usd: number; wall_time_ms: number; created_at: string; updated_at: string; }
export interface RunDetail extends RunSummary { cases: CaseResult[]; }
