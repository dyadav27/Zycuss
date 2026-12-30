const test = require("node:test");
const assert = require("node:assert/strict");
const {review} = require("../src/review");
const {session} = require("../src/groq");
const sample = require("node:fs").readFileSync("data/sample.txt","utf8");
test("provider outage is visible and preserves conservative sample decisions", async ()=>{
  const model = session(async ({ids})=>({
    rows:Object.fromEntries(ids.map(id=>[id,{local:true}])),
    sources:Object.fromEntries(ids.map(id=>[id,"Deterministic"])),
    model:"Deterministic"
  }));
  const r = await review(sample,model);
  assert.ok(r.localFallback);
  assert.match(r.mode,/Deterministic fallback/);
  assert.equal(r.findings.filter(f=>f.edit).length,5);
  for(const id of ["cap","law","damages"]){
    const f=r.findings.find(f=>f.id===id);
    assert.ok(!f.edit && f.escalate);
  }
});
test("repeated source text cannot receive an automatic replacement", async ()=>{
  const r = await review(sample+"\n"+sample);
  assert.ok(r.findings.every(f=>!f.edit));
});
test("one correction for an invalid assessment cannot bypass a hold", async ()=>{
  const original="1. Payment is Net 15.";
  const attempts=[];
  const model=session(async job=>{
    if(job.stage==="extraction") return {rows:{payment:{quote:original}}};
    assert.equal(job.stage,"analysis");
    attempts.push(job.retry);
    return {rows:{payment:job.retry ? {local:true} : {issue:"Unverified period"}}};
  });
  const result=await review(original,model);
  assert.deepEqual(attempts,[false,true]);
  const payment=result.findings.find(f=>f.id==="payment");
  assert.ok(payment.blocked && !payment.edit && payment.escalate);
});
