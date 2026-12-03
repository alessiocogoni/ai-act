import test from "node:test";
import assert from "node:assert/strict";
import { journeyProgress } from "./journey.js";
const org=(data={},profile={})=>({name:"Demo",sector:"Servizi",contact:"Referente",...profile,data:{systems:[],tasks:[],...data}});
const now=new Date("2026-12-03T12:00:00Z");
test("first recommendation follows missing operational data",()=>{
  assert.equal(journeyProgress(org({}, {sector:""}),now).target.page,"profile");
  assert.equal(journeyProgress(org(),now).target.page,"systems");
  const j=journeyProgress(org({systems:[{id:"s",name:"ChatGPT",purpose:"Email"}]}),now);
  assert.equal(j.target.page,"risk");assert.equal(j.target.system,"s");
  assert.equal(j.steps.length,7);assert.equal(j.steps[2].ready,false);
});
test("urgent recorded risks and overdue actions override sequence",()=>{
  const s={id:"s",name:"X",purpose:"X",assessment:{role:"deployer",scenario:"prohibited",date:"2026-12-01"}};
  const j=journeyProgress(org({systems:[s]}, {sector:""}),now);
  assert.equal(j.urgent,true);assert.equal(j.target.page,"risk");assert.equal(j.target.system,"s");
  assert.equal(journeyProgress(org({tasks:[{id:"t",name:"Test",date:"2026-12-01",status:"Da fare"}]}),now).target.page,"tasks");
});
test("unknown roles, historical evidence and empty data do not mark stages ready",()=>{
  const s={id:"s",name:"X",purpose:"X",assessment:{role:"unknown",scenario:"other",date:"2026-12-01"}};
  const j=journeyProgress(org({systems:[s],complianceEvidence:[{id:"e",key:"old"}]}),now);
  assert.equal(j.steps[2].ready,false);assert.equal(j.steps[3].ready,false);assert.equal(j.steps[6].ready,false);
  assert.equal(journeyProgress(org(),now).readyCount,1);
});
test("data indicators do not change workspace or auto-complete checks",()=>{
  const o=org({systems:[{id:"s",name:"X",purpose:"X",assessment:{role:"deployer",scenario:"other",date:"2026-12-01"}}],tasks:[{id:"t",name:"X",status:"Completata"}]});
  const before=JSON.stringify(o),j=journeyProgress(o,now);
  assert.equal(j.steps[4].ready,true);assert.equal(j.steps[3].ready,false);assert.equal(JSON.stringify(o),before);
});
