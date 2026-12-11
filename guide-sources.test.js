import test from "node:test";
import assert from "node:assert/strict";
import {localCopilot, assess, sources} from "./risk.js";
const cases=[["Cos’è un sistema di IA?","definition"],["Serve un attestato per la formazione?","literacyCertificate"],["È obbligatorio un AI officer?","aiOfficer"],["ChatGPT richiede formazione?","chatgptTraining"],["Devo avvisare gli utenti del chatbot?","chatbotNotice"],["Serve il watermark?","syntheticMark"],["Testi di interesse pubblico","publicText"],["App di nudification","newProhibition"],["Modelli GPAI prima del 2025","legacyGpai"],["Quali obblighi GPAI?","gpaiObligations"],["Legge italiana 132","italyLaw"],["Linee guida AgID per PA","paGuidelines"],["Eccezioni alto rischio","annexException"],["App di nudification","newProhibition"],["Quali divieti art. 5 sono in vigore?","newProhibition"],["Art. 50: devo avvisare gli utenti del chatbot?","chatbotNotice"],["Serve un attestato AI Act per la formazione?","literacyCertificate"],["Componente di sicurezza: quando è ad alto rischio?","safetyComponent"],["Possiamo trattare dati particolari per verificare bias?","biasData"],["PMI: documentazione tecnica semplificata","smcDocumentation"],["Quali sono i sistemi ad alto rischio?","highrisk"],["Quali sono gli obblighi privacy?","privacy"],["Qual è il mio ruolo?","roles"],["Usiamo IA per selezionare candidati","hr"],["Quali sono le scadenze normative?","deadlines"]];
for(const [q,t] of cases) test(q,()=>{const result=localCopilot(q,{systems:[],tasks:[]});assert.equal(result.topic,t);assert.ok(result.references.length);});

test("guided answers expose the reviewed normative registry version",()=>{
  const answer=localCopilot("App di nudification",{systems:[],tasks:[]});
  assert.equal(answer.reviewed,"2026-12-11");
  assert.equal(answer.registryVersion,"2026-12-11.1");
  assert.ok(answer.references.some(ref=>ref[1].includes("2026/1744")));
  const assessment=assess({scenario:"annex3",role:"deployer",transparency:false});
  assert.equal(assessment.registryVersion,"2026-12-11.1");
  assert.equal(assessment.checked,"2026-12-11");
  assert.equal(sources.amendment,"https://eur-lex.europa.eu/eli/reg/2026/1744/oj?locale=it");
});
