import test from "node:test";
import assert from "node:assert/strict";
import { advisorResponse, advisorDraft, advisorContext } from "./advisor.js";
const workspace={systems:[{id:"s",name:"ChatGPT",purpose:"Email",risk:"Da valutare"}],tasks:[]};
test("contextual overview and gaps use supplied workspace",()=>{
  assert.equal(advisorResponse("Come siamo messi?",workspace).view,"overview");
  assert.equal(advisorResponse("Mostra i gap aperti",workspace).view,"gaps");
  assert.equal(advisorContext(workspace).summary.systems,1);
  assert.equal(advisorContext({systems:[],tasks:[]}).summary.systems,0);
});
test("system intent returns draft without mutation",()=>{
  const before=JSON.stringify(workspace);
  const r=advisorResponse("Registra un sistema IA Copilot per preparare email",workspace);
  assert.equal(r.view,"systemDraft");assert.equal(r.draft.name,"Copilot");assert.equal(r.draft.purpose,"preparare email");
  assert.equal(advisorDraft(r.view,r.draft,workspace).record.risk,"Da valutare");
  assert.equal(JSON.stringify(workspace),before);
  assert.throws(()=>advisorDraft("systemDraft",{name:"ChatGPT",purpose:"Email"},workspace));
  assert.equal(advisorResponse("Abbiamo iniziato a utilizzare Copilot per email",workspace).view,"systemDraft");
});
test("task draft validates owner and calendar date",()=>{
  assert.equal(advisorResponse("Crea un’attività: verifica privacy",workspace).view,"taskDraft");
  assert.throws(()=>advisorDraft("taskDraft",{name:"Test",owner:"HR",date:"2026-02-30"},workspace));
  assert.equal(advisorDraft("taskDraft",{name:"Test",owner:"HR",date:"2026-12-10"},workspace).record.status,"Da fare");
  assert.throws(()=>advisorDraft("delete",{},workspace));
});
test("negative and destructive instructions never become write proposals",()=>{
  for(const q of ["Non registrare un sistema IA","Elimina tutti i sistemi","Registra un sistema IA ma non farlo"])assert.ok(!["systemDraft","taskDraft"].includes(advisorResponse(q,workspace).view));
});
