import { assess, complianceMatrix, workspacePriorities } from "./risk.js?v=normative-registry-20261211-2";

// These are operational milestones, not legal determinations.
const present=v=>typeof v==="string"&&v.trim().length>0;
const arr=v=>Array.isArray(v)?v:[];
export function journeyProgress(org={},today=new Date()){
  const data=org.data||{},systems=arr(data.systems),tasks=arr(data.tasks),training=arr(data.training),evidence=arr(data.complianceEvidence),checks=arr(data.complianceChecks);
  const rows=complianceMatrix(data),priorities=workspacePriorities(data,today);
  const missing=[["sector","settore"],["contact","referente"]].filter(([key])=>!present(org[key])).map(([,label])=>label);
  const profileReady=present(org.name)&&!missing.length;
  const validSystems=systems.filter(s=>present(s?.name)&&present(s?.purpose));
  const assessed=systems.filter(s=>s?.assessment?.date&&assess(s.assessment)&&s.assessment.role!=="unknown");
  const needsScreening=systems.find(s=>!assessed.includes(s));
  const unresolved=rows.filter(r=>!["Verificata","Non applicabile"].includes(r.status));
  const reviewed=rows.filter(r=>!r.blocked&&r.status!=="Da verificare"&&checks.some(c=>c?.key===r.key&&present(c.reason)&&present(c.owner)));
  const currentEvidence=evidence.filter(e=>rows.some(r=>r.key===e?.key));
  const completedTasks=tasks.filter(t=>t?.status==="Completata").length;
  const completedTraining=training.filter(t=>t?.status==="Completato").length;
  const step=(page,title,description,detail,ready,started,action,system="")=>({page,title,description,detail,ready,started,action,system,status:ready?"Dati presenti":started?"Da approfondire":"Da iniziare"});
  const steps=[
    step("profile","Conosci la tua organizzazione","Indica settore e referente per contestualizzare il percorso.",profileReady?"Settore e referente registrati.":"Da indicare: "+(missing.join(", ")||"denominazione")+".",profileReady,present(org.name),"Completa il profilo"),
    step("systems","Registra gli strumenti IA","Descrivi uno strumento e la sua finalità concreta. Non inserire strumenti fittizi.",systems.length?validSystems.length+" di "+systems.length+" schede con nome e finalità; verifica che il censimento sia completo.":"Nessun sistema registrato. Se non usi IA, chiarisci prima il perimetro con il referente.",systems.length>0&&validSystems.length===systems.length,systems.length>0,"Apri il registro IA"),
    step("risk","Valuta gli utilizzi","Per ogni sistema chiarisci ruolo, contesto e rischio potenziale.",assessed.length+" di "+systems.length+" screening salvati con ruolo indicato.",systems.length>0&&assessed.length===systems.length,assessed.length>0,"Apri lo screening",needsScreening?.id||""),
    step("compliance","Individua cosa manca","Esamina i controlli, documenta motivazioni e individua le misure da adottare.",rows.length?reviewed.length+" di "+rows.length+" controlli con esito e motivazione; "+unresolved.length+" ancora aperti.":"I controlli dipendono dai sistemi e dalle informazioni registrate.",systems.length>0&&assessed.length===systems.length&&rows.length>0&&reviewed.length===rows.length,reviewed.length>0,"Esamina obblighi e lacune"),
    step("tasks","Organizza gli interventi","Assegna responsabili, scadenze e attività, senza confondere attività chiuse e obblighi soddisfatti.",tasks.length?completedTasks+" di "+tasks.length+" attività completate; "+priorities.overdue.length+" scadute.":"Nessuna attività registrata. Crea le attività pertinenti dai controlli.",tasks.length>0&&completedTasks===tasks.length,tasks.length>0,"Apri il piano d’azione"),
    step("training","Documenta la formazione","Valuta i fabbisogni formativi e registra le iniziative pertinenti.",training.length?completedTraining+" di "+training.length+" iniziative registrate come completate; verifica l’adeguatezza.":"Nessuna iniziativa registrata. Valuta prima i fabbisogni.",training.length>0&&completedTraining===training.length,training.length>0,"Apri la formazione"),
    step("docs","Raccogli evidenze e prepara il fascicolo","Collega le prove ai controlli e prepara un report da riesaminare.",currentEvidence.length+" evidenze collegate a controlli attuali"+(present(data.policyDraft)?" · Bozza di policy presente.":"."),currentEvidence.length>0,currentEvidence.length>0||present(data.policyDraft),"Apri documenti e fascicolo")
  ];
  let next=steps.findIndex(s=>!s.ready);
  let reason=next<0?"Riesamina informazioni, applicabilità e scadenze. Le tappe con dati presenti non attestano la conformità.":steps[next].description;
  let target=next<0?{page:"docs",system:"",action:"Riesamina il fascicolo"}:{...steps[next]};
  if(priorities.prohibited.length){next=2;reason="È registrata una possibile pratica vietata: approfondisci subito condizioni ed eccezioni con un professionista.";target={...steps[next],system:priorities.prohibited[0].id,action:"Rivedi la valutazione urgente"};}
  else if(priorities.overdue.length){next=4;reason="Sono presenti attività scadute. Verifica le priorità e aggiorna il piano.";target={...steps[next],action:"Rivedi le attività scadute"};}
  else if(priorities.reviews.length&&priorities.reviews[0].date<=localDay(today)){next=2;reason="Una valutazione richiede riesame. Controlla se le informazioni sono ancora attuali.";target={...steps[next],system:priorities.reviews[0].id,action:"Apri il riesame"};}
  return {steps,next,reason,target,urgent:priorities.prohibited.length>0,readyCount:steps.filter(s=>s.ready).length};
}
function localDay(today){return [today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");}
