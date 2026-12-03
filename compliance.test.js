import test from "node:test";
import assert from "node:assert/strict";
import { complianceMatrix, complianceSummary, validComplianceData, validateWorkspaceBackup } from "./risk.js";
const system = (scenario="annex3",role="deployer")=>({id:"s1",name:"HR",purpose:"CV",assessment:{scenario,role,date:"2026-12-03",owner:"HR",review:"2027-01-01"}});
const workspace = (s=system())=>({systems:[s],tasks:[]});
test("matrix differentiates provider and deployer controls",()=>{
  const d=complianceMatrix(workspace()),p=complianceMatrix(workspace(system("annex3","provider")));
  assert.ok(d.some(r=>r.id==="oversight"));assert.ok(!d.some(r=>r.id==="technical"));
  assert.ok(p.some(r=>r.id==="technical"));assert.ok(!p.some(r=>r.id==="oversight"));
});
test("unassessed and prohibited systems retain blockers",()=>{
  assert.equal(complianceSummary(workspace({id:"s",name:"X"})).blocked,2);
  assert.ok(complianceMatrix(workspace(system("prohibited"))).some(r=>r.id==="prohibition"&&r.blocked));
  assert.equal(complianceSummary({systems:[],tasks:[]}).percent,null);
});
test("verified requires evidence and is invalidated by assessment context changes",()=>{
  const w=workspace(),r=complianceMatrix(w).find(r=>r.id==="literacy");
  w.complianceChecks=[{key:r.key,status:"Verificata",owner:"HR",date:"2026-12-03",reason:"Formazione"}];
  assert.equal(complianceSummary(w).verified,0);
  w.complianceEvidence=[{id:"e1",key:r.key,title:"Verbale",reference:"DOC-1",date:"2026-12-03",note:""}];
  assert.equal(complianceSummary(w).verified,1);
  assert.equal(validComplianceData(w),true);
  assert.equal(validateWorkspaceBackup({name:"Demo",data:w}).data.complianceEvidence.length,1);
  w.systems[0].assessment.date="2026-12-04";
  assert.equal(complianceSummary(w).verified,0);
});
test("reject malformed and duplicate records",()=>{
  assert.equal(validComplianceData({complianceEvidence:[{id:"1"}]}),false);
  assert.throws(()=>validateWorkspaceBackup({name:"Demo",data:{systems:[],tasks:[],complianceChecks:[{}]}}));
});
