import test from "node:test";
import assert from "node:assert/strict";
import {dashboardSnapshot} from "./dashboard.js";
import {complianceMatrix} from "./risk.js";
const now=new Date("2026-12-03T12:00:00Z");
const system=(id,scenario,role="deployer")=>({id,name:id,purpose:"Test",...(scenario?{assessment:{date:"2026-12-01",scenario,role}}:{})});
test("empty workspace does not invent chart data",()=>{
  const d=dashboardSnapshot({},now);
  assert.equal(d.systems,0);assert.equal(d.controlTotal,0);
  assert.equal(d.screening.reduce((a,x)=>a+x.count,0),0);
  assert.equal(d.verification.reduce((a,x)=>a+x.count,0),0);
});
test("screening distribution is exhaustive and exclusive",()=>{
  const w={systems:[system("p","prohibited"),system("h","annex3"),system("t","transparency"),system("o","other"),system("n"),system("bad","invalid")],tasks:[]};
  const d=dashboardSnapshot(w,now);
  assert.equal(d.screening.map(x=>x.count).join(","),"1,1,1,1,2");
  assert.equal(d.screened,4);assert.equal(d.systems,6);
  assert.equal(d.verification.reduce((a,x)=>a+x.count,0),d.controlTotal);
});
test("verification blockers take priority and records require evidence",()=>{
  const w={systems:[system("n"),system("h","annex3")],tasks:[]};
  const rows=complianceMatrix(w),block=rows.find(x=>x.blocked),literacy=rows.find(x=>x.systemId==="h"&&x.id==="literacy");
  w.complianceChecks=[{key:block.key,status:"In corso",owner:"HR",reason:"Da approfondire",date:""},{key:literacy.key,status:"Verificata",owner:"HR",reason:"Verbale",date:""}];
  let d=dashboardSnapshot(w,now);
  assert.equal(d.verification.find(x=>x.id==="blocked").count,rows.filter(x=>x.blocked).length);
  assert.equal(d.verification.find(x=>x.id==="verified").count,0);
  w.complianceEvidence=[{key:literacy.key,title:"Verbale",id:"e"}];
  d=dashboardSnapshot(w,now);
  assert.equal(d.verification.find(x=>x.id==="verified").count,1);
});
test("operational KPIs are scoped to workspace and do not mutate records",()=>{
  const w={systems:[],tasks:[{id:"t",status:"Da fare",date:"2026-12-01"},{status:"Completata",date:"2026-12-01"}],training:[{status:"Completato"},{status:"In corso"}],complianceEvidence:[{id:"historic"}]};
  const before=JSON.stringify(w),d=dashboardSnapshot(w,now);
  assert.equal(d.openTasks,1);assert.equal(d.overdue,1);assert.equal(d.evidence,1);assert.equal(d.trainingDone,1);assert.equal(d.trainingTotal,2);assert.equal(JSON.stringify(w),before);
  assert.equal(dashboardSnapshot({}).openTasks,0);
});
