import { complianceMatrix, complianceSummary, workspacePriorities, localCopilot } from "./risk.js?v=compliance-pdf-20261203";

// Deliberately bounded local intent router; no generated HTML or executable actions.
const normalize=v=>String(v??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
const clean=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
export function advisorResponse(question,workspace={},topic=""){
  const q=clean(question,1500),n=normalize(q),s=complianceSummary(workspace),p=workspacePriorities(workspace);
  const reply=(view,text,extra={})=>({view,text,topic:"",...extra});
  const safe=!/\b(non|annulla|cancella|elimina|rimuovi)\b/.test(n);
  const system=/^(?:registra|aggiungi|censisci|inserisci)\s+(?:(?:un|una|il|lo|la)\s+)?(?:(?:nuovo|nuova)\s+)?(?:sistema|strumento)(?:\s+(?:ia|ai))?\b/i;
  const usage=/^(?:abbiamo iniziato a utilizzare|abbiamo iniziato a usare|utilizziamo|usiamo)\s+/i;
  if(safe&&(system.test(n)||usage.test(n))&&!q.includes("?")){
    const raw=q.replace(system,"").replace(usage,"").replace(/^\s*[:–-]?\s*/,"");
    const parts=raw.split(/\s+(?:per|con finalità di)\s+/i);
    return reply("systemDraft","Preparo una scheda preliminare. Controlla nome e finalità; il rischio resta da valutare. Per più strumenti, crea una scheda per ciascun utilizzo.",{draft:{name:clean(parts.shift(),150),purpose:clean(parts.join(" per "),500)}});
  }
  if(safe&&/^(?:crea|aggiungi|pianifica)\s+(?:(?:una|un|nuova)\s+|un['’])?(?:attivita|compito)\b/.test(n)){
    const name=q.replace(/^(?:crea|aggiungi|pianifica)\s+(?:(?:una|un|nuova)\s+|un['’])?(?:attività|attivita|compito)\s*[:–-]?\s*/i,"");
    return reply("taskDraft","Preparo un’attività. Indica responsabile e scadenza, poi conferma.",{draft:{name:clean(name,150),owner:"",date:""}});
  }
  if(/\b(priorita|scadenz|scadut|riesam|questa settimana|oggi|cosa (devo|dobbiamo) fare)\w*/.test(n))return reply("priorities","Dai dati registrati risultano "+p.prohibited.length+" possibili pratiche vietate, "+p.screenings.length+" screening mancanti, "+p.overdue.length+" attività scadute e "+p.reviews.length+" riesami da verificare. L’elenco non sostituisce una verifica di completezza.");
  if(/\b(gap|lacune|criticita|controlli aperti|obblighi applicabili|verifiche mancanti)\b/.test(n))return reply("gaps","La matrice orientativa contiene "+s.open+" controlli aperti, di cui "+s.blocked+" blocchi da approfondire. Gli obblighi effettivi vanno confermati.");
  if(/come (siamo|stiamo) messi|stato (della |di )?compliance|situazione (aziendale|compliance)|analizza (la mia |l.)?organizzazione|avanzamento|^panoramica$/.test(n))return reply("overview","Nel workspace risultano "+s.systems+" sistemi censiti, "+s.screened+" screening salvati e "+s.verified+" controlli verificati su "+s.relevant+" controlli non esclusi. Non è un giudizio di conformità legale.");
  if(/^(mostra|elenca|vedi|consulta)\b.*\b(sistemi|strumenti|registro)\b/.test(n))return reply("systems","Ecco i sistemi registrati e la relativa copertura dello screening.");
  if(/\b(policy|regolamento interno)\b/.test(n)&&/\b(prepara|genera|crea|mostra|apri)\b/.test(n))return reply("policy","Apri il modello di policy già disponibile e adattalo. L’approvazione resta umana.");
  if(/\b(evidenze|documenti mancanti|allegati)\b/.test(n)&&/\b(mostra|elenca|apri|mancano|mancanti|quali)\b/.test(n))return reply("evidence","Risultano "+s.evidence+" evidenze registrate. Controlla quelle mancanti e i riferimenti storici.");
  const a=localCopilot(q,workspace,topic);
  const pages=["dashboard","systems","risk","tasks","compliance","evidence","docs","profile","training","settings","consultations"];
  return reply("answer",a.text,{topic:a.topic,page:pages.includes(a.page)?a.page:"dashboard",action:a.action,references:a.references});
}
export function advisorDraft(kind,fields,workspace={}){
  const name=clean(fields?.name,150);
  if(kind==="systemDraft"){
    const purpose=clean(fields?.purpose,500);
    if(!name||!purpose)throw Error("Indica nome e finalità concreta del sistema.");
    if((workspace.systems||[]).some(s=>normalize(s?.name)===normalize(name)&&normalize(s?.purpose)===normalize(purpose)))throw Error("Questo sistema e questa finalità risultano già registrati.");
    return {collection:"systems",record:{name,purpose,risk:"Da valutare"}};
  }
  if(kind==="taskDraft"){
    const owner=clean(fields?.owner,150),date=clean(fields?.date,10),parsed=new Date(date+"T00:00:00Z");
    if(!name||!owner||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw Error("Indica attività, responsabile e una scadenza valida.");
    return {collection:"tasks",record:{name,owner,date,status:"Da fare"}};
  }
  throw Error("Operazione non autorizzata.");
}
export function advisorContext(workspace={}){
  return {summary:complianceSummary(workspace),priorities:workspacePriorities(workspace),gaps:complianceMatrix(workspace).filter(r=>!["Verificata","Non applicabile"].includes(r.status)).sort((a,b)=>Number(b.blocked)-Number(a.blocked)).slice(0,12),systems:(workspace.systems||[]).slice(0,30)};
}
