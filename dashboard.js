import { assess, complianceMatrix, workspacePriorities } from "./risk.js?v=compliance-pdf-20261203";

// Counts of recorded data, not a measure of legal conformity.
const items=value=>Array.isArray(value)?value.filter(x=>x&&typeof x==="object"):[];
export function dashboardSnapshot(workspace={},today=new Date()){
  const systems=items(workspace.systems), tasks=items(workspace.tasks), training=items(workspace.training);
  const controls=complianceMatrix(workspace),p=workspacePriorities(workspace,today);
  const screening=[
    {id:"prohibited",label:"Possibile pratica vietata",count:0},
    {id:"high",label:"Possibile alto rischio",count:0},
    {id:"transparency",label:"Possibili obblighi di trasparenza",count:0},
    {id:"other",label:"Altri elementi da approfondire",count:0},
    {id:"pending",label:"Screening assente o non valido",count:0}
  ];
  for(const s of systems){
    const a=s.assessment;
    const valid=Boolean(a?.date&&assess(a));
    const key=!valid?"pending":a.scenario==="prohibited"?"prohibited":["annex1","annex3"].includes(a.scenario)?"high":a.scenario==="transparency"?"transparency":"other";
    screening.find(x=>x.id===key).count++;
  }
  const verification=[
    {id:"blocked",label:"Blocchi da approfondire",count:0},
    {id:"pending",label:"Da verificare",count:0},
    {id:"gap",label:"Da adeguare",count:0},
    {id:"progress",label:"In corso",count:0},
    {id:"verified",label:"Verificati",count:0},
    {id:"excluded",label:"Non applicabili",count:0}
  ];
  const statusIds={"Da verificare":"pending","Da adeguare":"gap","In corso":"progress","Verificata":"verified","Non applicabile":"excluded"};
  for(const row of controls){
    const key=row.blocked?"blocked":statusIds[row.status]||"pending";
    verification.find(x=>x.id===key).count++;
  }
  const openTasks=tasks.filter(x=>x.status!=="Completata").length;
  return {systems:systems.length,screened:systems.length-screening.find(x=>x.id==="pending").count,openTasks,overdue:p.overdue.length,
    evidence:items(workspace.complianceEvidence).length,trainingTotal:training.length,trainingDone:training.filter(x=>x.status==="Completato").length,
    screening,verification,controlTotal:controls.length};
}
