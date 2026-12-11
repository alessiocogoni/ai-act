# Motore deterministico di applicabilità normativa

Stato: motore deterministico versionato (engine 1.2.0); richiede validazione normativa specialistica prima dell'uso commerciale.

## Principi

- Il motore è deterministico e non usa LLM per decidere applicabilità o decorrenze.
- Legge solo fatti esplicitamente dichiarati. Non trasforma un'inferenza o una risposta mancante in un fatto.
- Ogni esito conserva identificativo della regola, articoli, fonti, versione del registro normativo, versione separata del motore, data di valutazione e base fattuale.
- Gli stati non equivalgono a conformità o violazione: non esiste uno stato "compliant".
- Le classificazioni ad alto rischio e i casi di possibile divieto richiedono revisione umana.
- Il risultato dichiara sempre `legalConclusion: false`.

## Input

`evaluateNormativeRules({ role, scenario, facts, asOf })`

- `role`: `provider`, `deployer`, `both` oppure `unknown`.
- `scenario`: `annex1`, `annex3`, `other` oppure `unknown`. È uno screening dichiarato, non una classificazione legale approvata.
- `facts`: oggetto di fatti booleani o categoriali; i valori non presenti sono trattati come mancanti. Per l’art. 4a, `biasProcessingRole` e `highRiskClassification` sono categorie distinte; le singole garanzie non sono compresse in un unico booleano.
- `asOf`: data ISO `YYYY-MM-DD`; se omessa il motore usa la data corrente UTC del server. La data di revisione del registro resta metadato della fonte e non sostituisce la data effettiva di valutazione. Il backend non accetta `asOf` dal client: la data è generata dal server.

## Stati

- `applicable`: il requisito risulta applicabile sulla base dei fatti dichiarati e della data.
- `not_applicable`: le condizioni esplicite escludono quella specifica regola; non esclude altri obblighi.
- `not_yet_applicable`: decorrenza futura; non significa che l'organizzazione non debba prepararsi.
- `needs_information`: mancano dati necessari; viene proposta una sola domanda successiva.
- `conditional`: percorso o base giuridica utilizzabile solo se tutte le condizioni sono soddisfatte e verificate.
- `review_required`: screening positivo o situazione che richiede valutazione umana.
- `deadline_passed`: termine transitorio superato; non equivale automaticamente a violazione.

## Regole coperte

- Art. 4: alfabetizzazione IA per provider e deployer.
- Art. 5(1)(ba)-(bb), 1a e 1b: screening distinto per provider e deployer; le condizioni del provider non vengono confuse con l'uso del deployer.
- Art. 4a: distingue il provider di sistemi ad alto rischio (par. 1) dai provider di altri sistemi e dai deployer, inclusi quelli di sistemi ad alto rischio (par. 2). Se l’organizzazione svolge entrambi i ruoli, il motore chiede in quale ruolo avviene lo specifico trattamento. Le condizioni del par. 1, lettere (a)-(f), e le garanzie per i diritti sono raccolte separatamente; la soglia di danno del par. 2 è richiesta solo quando quel paragrafo si applica.
- Art. 6(1), (1a)-(1c) e Allegato I: per il ramo prodotto occorrono entrambe le condizioni di prodotto/componente di sicurezza e valutazione di conformità di terza parte; sono modellate separatamente le esclusioni per usi solo non-safety, il caso di guasto che mette in pericolo salute/sicurezza e l’eccezione per valutazioni di terza parte richieste solo per rischi non-safety. Il ramo provider è distinto dagli obblighi del deployer.
- Art. 6(2)-(3) e Allegato III: screening separato e decorrenze diverse.
- Art. 3(14) e 6(1a)-(1c): possibile componente di sicurezza, da validare.
- Art. 111(4): termine transitorio per provider di sistemi generativi già sul mercato prima del 2 agosto 2026.
- Art. 11(1): possibile documentazione tecnica semplificata per PMI, start-up e small mid-cap, subordinata al modello ufficiale.
- Art. 27: FRIA limitata ai casi dell'Allegato III, escluso il punto 2; comprende enti pubblici/soggetti che forniscono servizi pubblici e i casi del punto 5(b) e 5(c). Non viene estesa automaticamente all'Allegato I.

## Limiti

- Le risposte sono dichiarazioni, non evidenze verificate. Il motore non legge contratti, documenti o log per convalidarle. Le valutazioni create con engine `1.0.0` mantengono lo snapshot storico; le nuove valutazioni usano engine `1.2.0`.
- Lo screening `annex1/annex3/other` non sostituisce la classificazione completa, le eccezioni dell'art. 6 o una valutazione settoriale.
- Non sono ancora modellati tutti gli articoli, allegati, atti delegati, norme nazionali, casi transfrontalieri e interazioni GDPR.
- I fatti devono essere raccolti progressivamente dall'assistente; non mostrare l'intero insieme di domande in un questionario.
- Le regole vanno versionate, riesaminate sulle fonti ufficiali e approvate da un responsabile normativo. Un aggiornamento del registro non deve retro-modificare valutazioni già approvate.

## Persistenza multi-tenant

Il backend espone:
- `POST /api/orgs/:id/normative-assessments`: owner/editor possono creare una valutazione, eventualmente collegata a `systemId`. Il server verifica che il sistema appartenga alla stessa organizzazione ed esegue il motore installato sul server; il client non può imporre una data storica o versioni diverse.
- `GET /api/orgs/:id/normative-assessments`: elenco sintetico, accessibile ai membri dell'organizzazione.
- `GET /api/orgs/:id/normative-assessments/:assessmentId`: dettaglio dei fatti dichiarati, del risultato e delle versioni, sempre filtrato per organizzazione.
- `PATCH /api/orgs/:id/normative-assessments/:assessmentId`: owner/editor aggiornano fatti e contesto con `expectedVersion`; il server applica concorrenza ottimistica e crea uno snapshot immutabile a ogni modifica.
- `POST /api/orgs/:id/normative-assessments/:assessmentId/review`: owner/editor registrano una revisione con versione, esito e nota; il server conserva lo storico, aggiorna lo stato di blocco e registra l’evento nell’audit trail.

Il backend accetta solo chiavi fattuali previste e valori booleani o categorie consentite; rifiuta testo libero e campi non previsti per evitare di trasformare il registro in un deposito di dati personali. Ogni creazione e modifica viene registrata nell'audit trail nella stessa transazione del salvataggio. Le valutazioni sono inizialmente `unreviewed`. Owner ed editor possono registrare una revisione umana con nota e versione esaminata (`reviewed`) oppure richiedere una nuova valutazione (`changes_requested`); la revisione blocca le modifiche finché non viene riaperta. La revisione attesta solo l’esame umano di quella versione e non è approvazione legale né dichiarazione di conformità. I record sono collegati all'organizzazione e vengono eliminati con essa. È possibile collegare un `systemId`; il server verifica che appartenga all'inventario della stessa organizzazione. Le valutazioni senza `systemId` restano a livello organizzazione.
