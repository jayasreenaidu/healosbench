import Anthropic from "@anthropic-ai/sdk";
import { readdir, readFile } from "fs/promises";
import { join } from "path";
import { extractClinicalData, hashPrompt } from "C:/test-evals/packages/llm/src/index.ts";
import { evaluateCase } from "./evaluate.service";

const runs = new Map();
const caseCache = new Map();

function genId(){return Math.random().toString(36).slice(2,10);}
function cacheKey(s,m,t){return `${s}:${m}:${t}`;}

class Semaphore{
  constructor(n){this.permits=n;this.queue=[];}
  async acquire(){if(this.permits>0){this.permits--;return;}return new Promise(r=>this.queue.push(r));}
  release(){if(this.queue.length>0){this.queue.shift()();}else{this.permits++;}}
}

async function withBackoff(fn,retries=3){
  for(let i=0;i<retries;i++){
    try{return await fn();}
    catch(err){if(err?.status===429&&i<retries-1){await new Promise(r=>setTimeout(r,Math.pow(2,i)*1000));}else throw err;}
  }
}

const DATA_DIR="C:/test-evals/data";

async function loadTranscripts(filter){
  const dir=join(DATA_DIR,"transcripts");
  const files=await readdir(dir);
  const map=new Map();
  for(const f of files){
    if(!f.endsWith(".txt"))continue;
    const id=f.replace(".txt","");
    if(filter&&!filter.includes(id))continue;
    map.set(id,await readFile(join(dir,f),"utf-8"));
  }
  return map;
}

async function loadGold(id){
  return JSON.parse(await readFile(join(DATA_DIR,"gold",`${id}.json`),"utf-8"));
}

function calcCost(i,o,cr,cw){return(i/1e6)*0.8+(o/1e6)*4+(cr/1e6)*0.08+(cw/1e6)*1;}
const emptyScores=()=>({chief_complaint:0,vitals:0,medications:0,diagnoses:0,plan:0,follow_up:0,aggregate:0});

export async function startRun(strategy,model,datasetFilter,force=false,sseCallback){
  const client=new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY});
  const promptHash=hashPrompt(strategy);
  const runId=genId();
  const run={id:runId,strategy,model,status:"running",prompt_hash:promptHash,total_cases:0,completed_cases:0,aggregate_f1:0,field_scores:emptyScores(),hallucination_count:0,schema_failure_count:0,total_input_tokens:0,total_output_tokens:0,total_cache_read_tokens:0,total_cache_write_tokens:0,total_cost_usd:0,wall_time_ms:0,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),cases:[]};
  runs.set(runId,run);
  const startTime=Date.now();
  const transcripts=await loadTranscripts(datasetFilter);
  run.total_cases=transcripts.size;
  const sem=new Semaphore(5);
  const tasks=Array.from(transcripts.entries()).map(async([tid,transcript])=>{
    const key=cacheKey(strategy,model,tid);
    if(!force&&caseCache.has(key)){const cached=caseCache.get(key);run.cases.push(cached);run.completed_cases++;sseCallback?.(`data: ${JSON.stringify({type:"case_complete",transcriptId:tid,cached:true})}\n\n`);return;}
    await sem.acquire();
    const caseStart=Date.now();
    try{
      const gold=await loadGold(tid);
      const ex=await withBackoff(()=>extractClinicalData(client,transcript,strategy));
      const{scores,hallucination_count}=ex.extraction?evaluateCase(ex.extraction,gold,transcript):{scores:emptyScores(),hallucination_count:0};
      const cost=calcCost(ex.input_tokens,ex.output_tokens,ex.cache_read_tokens,ex.cache_write_tokens);
      const cr={transcript_id:tid,strategy,model,prediction:ex.extraction,scores,hallucination_count,schema_valid:ex.schema_valid,attempts:ex.attempts,input_tokens:ex.input_tokens,output_tokens:ex.output_tokens,cache_read_tokens:ex.cache_read_tokens,cache_write_tokens:ex.cache_write_tokens,cost_usd:cost,wall_time_ms:Date.now()-caseStart,prompt_hash:promptHash,llm_trace:ex.trace};
      caseCache.set(key,cr);run.cases.push(cr);run.completed_cases++;
      run.hallucination_count+=hallucination_count;
      if(!ex.schema_valid)run.schema_failure_count++;
      run.total_input_tokens+=ex.input_tokens;run.total_output_tokens+=ex.output_tokens;run.total_cache_read_tokens+=ex.cache_read_tokens;run.total_cache_write_tokens+=ex.cache_write_tokens;run.total_cost_usd+=cost;run.updated_at=new Date().toISOString();
      sseCallback?.(`data: ${JSON.stringify({type:"case_complete",transcriptId:tid,scores,cost})}\n\n`);
    }finally{sem.release();}
  });
  await Promise.all(tasks);
  const fields=["chief_complaint","vitals","medications","diagnoses","plan","follow_up","aggregate"];
  if(run.cases.length>0)for(const f of fields)run.field_scores[f]=run.cases.reduce((s,c)=>s+c.scores[f],0)/run.cases.length;
  run.aggregate_f1=run.field_scores.aggregate;
  run.status="completed";run.wall_time_ms=Date.now()-startTime;run.updated_at=new Date().toISOString();
  sseCallback?.(`data: ${JSON.stringify({type:"run_complete",runId,aggregate_f1:run.aggregate_f1})}\n\n`);
  return run;
}
export function getRun(id){return runs.get(id);}
export function getAllRuns(){return Array.from(runs.values()).map(({cases:_,...s})=>s);}
