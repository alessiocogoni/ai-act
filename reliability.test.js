import test from "node:test";
import assert from "node:assert/strict";
import {assessmentChecks, assessmentEvidence, validateWorkspaceBackup,localCopilot} from "./risk.js";
test("screening evidence is reused only for identical context and current checklist",()=>{
  const context={scenario:"annex1",role:"provider",transparency:false};
  const check=assessmentChecks(context.scenario,context.role,false)[0];
  const saved={...context,evidence:{[check.id]:{label:check.label,done:true,reference:"test"},obsolete:{label:"Old",done:true}}};
  assert.deepEqual(Object.keys(assessmentEvidence(saved,context)),[check.id]);
  assert.deepEqual(assessmentEvidence(saved,{...context,role:"deployer"}),{});
  assert.deepEqual(assessmentEvidence(saved,{...context,transparency:true}),{});
});
test("backup creates a validated copy without server identity or role",()=>{
  const original={id:"old",role:"owner",version:7,name:" Demo ",data:{systems:[{id:"s",name:"Test"}],tasks:[],training:[{name:"Course",note:"Team",status:"Da fare"}]}};
  const copy=validateWorkspaceBackup(original);
  assert.equal(copy.name,"Demo");assert.equal(copy.id,undefined);assert.equal(copy.role,undefined);
  copy.data.systems[0].name="Edited";assert.equal(original.data.systems[0].name,"Test");
});
test("invalid backups are rejected before writing",()=>{
  const good={name:"Demo",data:{systems:[],tasks:[]}};
  for(const bad of [{},{...good,data:{systems:[null],tasks:[]}},{...good,data:{systems:[{id:"a"},{id:"a"}],tasks:[]}},{...good,visura:"x.pdf",visuraData:"javascript:alert(1)"},{...good,data:{systems:[{id:"s",assessment:{date:3}}],tasks:[]}}]) assert.throws(()=>validateWorkspaceBackup(bad));
});
test("backup accepts a PDF header and rejects invalid PDF bytes",()=>{
  const good={name:"Demo",data:{systems:[],tasks:[]},visura:"x.pdf",visuraData:"data:application/pdf;base64,JVBERi0xLjQ="};
  assert.equal(validateWorkspaceBackup(good).visura,"x.pdf");
  assert.throws(()=>validateWorkspaceBackup({...good,visuraData:"data:application/pdf;base64,SGVsbG8="}));
});
test("guide counts open tasks even without dates",()=>assert.match(localCopilot("Quali scadenze ho?",{systems:[],tasks:[{status:"Da fare"},{status:"Completata"}]}).text,/piano: 1/));
