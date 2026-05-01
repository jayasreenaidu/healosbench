function tokenSetRatio(a, b) {
  if (!a && !b) return 1; if (!a || !b) return 0;
  const norm = s => s.toLowerCase().replace(/[^a-z0-9\s]/g,"").trim();
  const tA = new Set(norm(a).split(/\s+/)), tB = new Set(norm(b).split(/\s+/));
  const inter = new Set([...tA].filter(t => tB.has(t)));
  const union = new Set([...tA,...tB]);
  return inter.size/union.size;
}
function fuzzyMatch(a,b,t=0.5){return tokenSetRatio(a,b)>=t;}
function normFreq(f){return f.toLowerCase().replace(/twice daily|twice a day|b\.?i\.?d\.?/,"bid").replace(/once daily|once a day|q\.?d\.?|q24h/,"qd").replace(/three times daily|t\.?i\.?d\.?/,"tid").trim();}
function normDose(d){return d.toLowerCase().replace(/\s+/g,"");}
function medMatch(a,b){return fuzzyMatch(a.name,b.name,0.5)&&normDose(a.dose)===normDose(b.dose)&&normFreq(a.frequency)===normFreq(b.frequency);}
function setF1(pred,gold,matchFn){
  if(pred.length===0&&gold.length===0)return 1;
  if(pred.length===0||gold.length===0)return 0;
  let tp=0; const used=new Set();
  for(const p of pred){for(let i=0;i<gold.length;i++){if(!used.has(i)&&matchFn(p,gold[i])){tp++;used.add(i);break;}}}
  const prec=tp/pred.length, rec=tp/gold.length;
  if(prec+rec===0)return 0;
  return 2*prec*rec/(prec+rec);
}
function scoreVitals(p,g){
  let s=[];
  for(const f of["bp","hr","temp_f","spo2"]){
    if(g[f]===null&&p[f]===null)s.push(1);
    else if(g[f]===null||p[f]===null)s.push(0);
    else if(f==="temp_f")s.push(Math.abs(Number(p[f])-Number(g[f]))<=0.2?1:0);
    else if(f==="hr"||f==="spo2")s.push(Number(p[f])===Number(g[f])?1:0);
    else s.push(String(p[f])===String(g[f])?1:0);
  }
  return s.reduce((a,b)=>a+b,0)/s.length;
}
function isGrounded(value,transcript){
  if(!value)return true;
  const t=transcript.toLowerCase(), v=value.toLowerCase().replace(/[^a-z0-9\s]/g,"").trim();
  const words=v.split(/\s+/).filter(w=>w.length>3);
  if(words.length===0)return true;
  return words.filter(w=>t.includes(w)).length/words.length>=0.5;
}
export function evaluateCase(prediction,gold,transcript){
  const chiefScore=tokenSetRatio(prediction.chief_complaint,gold.chief_complaint);
  const vitalsScore=scoreVitals(prediction.vitals,gold.vitals);
  const medsScore=setF1(prediction.medications,gold.medications,medMatch);
  const diagScore=setF1(prediction.diagnoses,gold.diagnoses,(a,b)=>fuzzyMatch(a.description,b.description,0.4));
  const planScore=setF1(prediction.plan,gold.plan,(a,b)=>fuzzyMatch(a,b,0.4));
  const fuDayScore=prediction.follow_up.interval_days===gold.follow_up.interval_days?1:0;
  const fuReasonScore=gold.follow_up.reason===null&&prediction.follow_up.reason===null?1:gold.follow_up.reason===null||prediction.follow_up.reason===null?0:tokenSetRatio(prediction.follow_up.reason,gold.follow_up.reason);
  const fuScore=(fuDayScore+fuReasonScore)/2;
  const aggregate=(chiefScore+vitalsScore+medsScore+diagScore+planScore+fuScore)/6;
  let hallucination_count=0;
  if(!isGrounded(prediction.chief_complaint,transcript))hallucination_count++;
  for(const m of prediction.medications)if(!isGrounded(m.name,transcript))hallucination_count++;
  for(const d of prediction.diagnoses)if(!isGrounded(d.description,transcript))hallucination_count++;
  for(const p of prediction.plan)if(!isGrounded(p,transcript))hallucination_count++;
  return{scores:{chief_complaint:chiefScore,vitals:vitalsScore,medications:medsScore,diagnoses:diagScore,plan:planScore,follow_up:fuScore,aggregate},hallucination_count};
}
