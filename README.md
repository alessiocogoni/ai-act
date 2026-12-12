# AI ACT · Copilota

Applicazione per censire gli usi dell’IA, orientarsi nel regolamento europeo e documentare il lavoro dell’organizzazione.

## Pubblicazione dimostrativa

La pubblicazione su GitHub Pages espone esclusivamente la modalità locale: ogni workspace resta nel browser dell'utente (localStorage), non viene sincronizzato tra dispositivi e non dispone di backup server. La pagina mostra un avviso esplicito quando il backend persistente non è disponibile. Non raccogliere né invitare a inserire dati personali, documenti aziendali o informazioni riservate in questa modalità.

La modalità con account richiede il server Node.js, database e storage persistenti, HTTPS, configurazione dei segreti e test di sicurezza. Non abilitare registrazioni, email o provider AI finché informativa, termini, ruoli privacy, fornitori, trasferimenti e procedure di cancellazione/backup non sono stati completati e approvati. I documenti legali presenti sono bozze con dati del titolare e recapiti ancora da completare: non sono pronti per un'apertura commerciale.


## Avvio e collaudo

Serve Node.js 24 o successivo.

```sh
npm ci
npm start
npm test
npx playwright install chromium
npm run test:browser
```

Aprire http://localhost:8000. Per il collaudo è anche possibile indicare un eseguibile Chromium tramite `BROWSER_EXECUTABLE`. I test usano un database isolato sotto `private/`.

## Modalità locale e trasferimento dati

GitHub Pages pubblica la modalità locale. Il layout e le chiavi storiche del browser sono stati mantenuti. Il registro «Interviste e survey» riprende entrambe le raccolte precedenti, conserva il tipo e mantiene le due raccolte originali nella copia. Le nuove modifiche riguardano il registro unificato. Se esiste soltanto il registro storico `aio-act-v1`, viene aperto come organizzazione importata.

Per trasferire un’organizzazione, aprire **Dati e account → Esporta workspace JSON** sul sito e nel browser in cui sono stati inseriti i dati. Sul server, accedere e scegliere **Importa come nuova organizzazione**. Ripetere per ciascuna organizzazione. L’importazione conserva la copia locale ed evita sovrascritture. Il JSON contiene il workspace e l’eventuale visura e va custodito come un documento riservato.

## Server con account

Copiare `.env.example` in `.env` o impostare le stesse variabili nel servizio di hosting. Il server richiede un unico processo con volume persistente e HTTPS davanti all’applicazione. Impostare `APP_ORIGIN` all’origine pubblica esatta, `DB_PATH` sul volume privato e, se necessario, `BIND_HOST=0.0.0.0` dietro il proxy. Le richieste di modifica sono accettate solo dall’origine configurata. `GET /api/status` risponde quando il processo ha aperto il database.

- Impostare `REGISTRATION_KEY` con almeno 24 caratteri casuali per abilitare la registrazione riservata. La chiave si comunica separatamente alle persone autorizzate. La verifica email e il recupero password sono implementati; richiedono la configurazione email descritta nella sezione Area account pilota.
- L’amministratore crea, elimina e gestisce gli accessi al workspace. Il collaboratore modifica il contenuto. Il lettore consulta e scarica documenti autorizzati. Le autorizzazioni sono applicate sul server.
- Dopo aver modificato dati nell’interfaccia, selezionare **Salva modifiche sul server**. Se un’altra sessione ha aggiornato il workspace, esportare la bozza in JSON prima di ricaricare e riconciliare le modifiche.
- Il server conserva il PDF della visura separatamente dai dati JSON. Il PDF viene restituito come allegato solo agli utenti autorizzati. La verifica della firma PDF è un controllo di formato, non una scansione antimalware. I documenti gestiti dalla sezione Documenti comprendono gli export dei registri e la bozza di policy.
- **Compilazione assistita dalla visura:** quando selezioni un PDF nella sezione Organizzazione, l’app estrae nel browser i dati testuali e, se necessario, usa OCR in italiano per i PDF scannerizzati (fino a 10 pagine OCR; massimo 30 pagine e 2 MB). Compila i campi riconosciuti senza sovrascrivere quelli già valorizzati; puoi applicare esplicitamente tutti i dati estratti e poi salvare il profilo. I dati estratti restano marcati come estrazione da verificare e non costituiscono una verifica camerale. Il PDF non viene inviato a un provider AI: PDF.js/Tesseract.js e il modello linguistico OCR sono caricati da CDN esterne al primo utilizzo. In modalità offline o se la CDN non è raggiungibile, l’estrazione non è disponibile.
- Il comando `npm run backup -- /percorso/privato/copilota-YYYY-MM-DD.sqlite` esegue una copia coerente anche a servizio attivo. Configurare esecuzione periodica, conservazione e cifratura su una destinazione separata. Per provare il ripristino, avviare un’istanza isolata con la copia e verificare l’accesso e i documenti. In produzione fermare il server prima di ripristinare in un nuovo percorso e aggiornare `DB_PATH`. Le copie includono dati aziendali, credenziali derivate e sessioni. Dopo un ripristino di produzione invalidare le sessioni della copia prima del riavvio.
- L’area Dati e account contiene le informazioni operative sul trattamento, l’esportazione del workspace e la cancellazione da parte dell’amministratore. Prima di un’apertura al pubblico, completare l’informativa con il titolare, i contatti, i fornitori effettivi, le basi giuridiche e la conservazione, inclusi i backup e gli account.
- Il Copilota locale rimane disponibile. Per abilitare la modalità generativa, impostare `OPENAI_API_KEY` e `OPENAI_MODEL` sul server dopo autorizzazione di spesa. La richiesta parte solo se l’utente sceglie di inviarla. Invia la domanda e le istruzioni generali, senza allegati o registri. Il server richiede al fornitore di non memorizzare la risposta tramite `store: false`. Verificare i termini e le impostazioni dell’account prima dell’uso.

## Screening e fonti

Lo screening è orientativo. Dal Registro IA si può salvare la valutazione per ciascun sistema, con motivazione, responsabile, data di riesame, checklist ed evidenze. Le esportazioni del Registro IA includono questi dati. Il risultato dipende dalla finalità, dal contesto, dal ruolo e dalle condizioni applicabili. Le date generali riportate per l’alto rischio e la trasparenza prevedono eccezioni e transizioni specifiche.

- [Regolamento (UE) 2024/1689](https://eur-lex.europa.eu/eli/reg/2024/1689/oj?locale=it)
- [Regolamento (UE) 2026/1744, Digital Omnibus sull’IA](https://eur-lex.europa.eu/eli/reg/2026/1744/oj?locale=it)
- [Commissione europea, applicazione del regolamento](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai)

La valutazione normativa persistente, con versioni e revisione umana, è disponibile solo nei workspace con account e backend Node.js attivo. GitHub Pages pubblica la modalità statica locale: non esegue il backend e non può salvare valutazioni server-side. Per usare i dati aziendali, configurare un hosting con database persistente e completare prima la verifica di sicurezza, backup e privacy.

## Pubblicazione

GitHub Pages serve il frontend statico dalla radice del ramo configurato. Non esegue il server Node.js. Per la modalità con account, pubblicare il server e il frontend sulla stessa origine. Tenere il database e i backup fuori da qualunque percorso pubblico. Verificare accesso, permessi, allegati e ripristino sul servizio effettivo prima di caricare dati aziendali.

## Affidabilità della modalità locale

In **Dati e account → Strumenti avanzati** puoi esportare una copia JSON, ripristinarla come nuova organizzazione (senza sovrascrivere dati esistenti) o eliminare l'organizzazione selezionata dopo conferma. Un archivio locale vuoto resta vuoto anche dopo il ricaricamento. Le valutazioni con ruolo, scenario o trasparenza modificati richiedono un nuovo controllo delle evidenze; la valutazione precedente è conservata nel campo `assessmentHistory` della copia JSON. Le esportazioni correnti mostrano soltanto le verifiche pertinenti allo screening corrente.

## Area account pilota (2026-12-01)

La registrazione è riservata: richiede `ACCOUNT_PILOT_ENABLED=true`, un mittente email verificato (`MAIL_FROM`) e `RESEND_API_KEY`, oltre al codice `REGISTRATION_KEY` oppure a un invito valido. Prima di attivare il flag completare e approvare i documenti legali, verificare il fornitore email, configurare HTTPS e database persistente. Le credenziali rimangono esclusivamente sul server. L’email deve essere verificata prima dell’accesso; i link di verifica scadono dopo 24 ore, quelli di recupero dopo un’ora, gli inviti dopo 7 giorni. I token sono salvati come hash. L’accettazione dei termini e la presa visione della privacy sono registrate con versione e data. Gli account precedenti conservano dati e accessi, ma devono verificare l’email e accettare i documenti correnti prima di accedere. Il piano commerciale non è attivo. Non sono presenti cookie pubblicitari o di analisi. Configurare backup e collaudo con utenti fittizi prima dell’apertura.

Il logo è limitato ai formati PNG, JPG e WEBP (2 MB) e viene incluso nella copia JSON e nelle esportazioni di stampa. Per il ripristino delle copie JSON il limite è 8 MB, subordinato alla quota di memoria locale. Il controllo della firma dei file non sostituisce una scansione antimalware. I documenti legali restano bozze: il flag pilota è disattivato per impostazione predefinita.

Collaudo: `npm test` include test SQLite isolati del ciclo account; `npm run test:browser` usa un servizio email simulato esclusivamente nel processo di test (file temporaneo in `private/`). Nessuna email reale viene inviata dai test. Gli inviti sono il percorso per aggiungere nuovi membri; la modifica dei permessi è riservata ai membri esistenti.

## Percorso di compliance e fascicolo AI Act

La Dashboard mostra avanzamento operativo, screening, verifiche e attività. In **Compliance e gap analysis** la matrice orientativa deriva dal contesto salvato di ogni sistema e distingue gli obblighi potenziali per ruolo. Le verifiche sono documentate con esito, motivazione, responsabile e scadenza interna; i gap possono generare attività nel piano. Un nuovo screening invalida i controlli precedenti senza cancellarne i riferimenti. Possibili pratiche vietate e screening incompleti restano blocchi da approfondire. L’archivio evidenze conserva riferimenti documentali e allegati PDF opzionali fino a 256 KB ciascuno, anche nelle copie JSON, entro il limite complessivo del workspace di 1 MB. I PDF sono scaricabili, non visualizzati direttamente; il controllo della firma non è una scansione antimalware. Da **Documenti → Fascicolo AI Act** si stampa o salva in PDF il report operativo completo tramite il browser. Nessun indicatore o report attesta la conformità legale; verificare applicabilità, eccezioni e scadenze con un professionista. Il catalogo è orientativo e non esaurisce gli obblighi, ad esempio per modelli GPAI o altri operatori. Il limite complessivo del workspace server resta 1 MB.

## AIO Advisor — MVP incrementale

Dalla Dashboard o dalla voce AIO Advisor si apre un workspace conversazionale con area operativa e contesto. La modalità guidata locale interpreta un insieme delimitato di richieste italiane (panoramica, priorità, registro, gap, proposta sistema e attività, policy, evidenze); non usa un LLM. Le bozze richiedono conferma; in modalità server occorre sincronizzare il workspace. La conversazione è volatile, isolata per organizzazione. La guida normativa e l’AI opzionale precedenti restano disponibili. Vedi [specifica MVP](docs/AIO-ACT-MVP.md). Completare test browser/server, revisione normativa e sicurezza prima dell’uso con dati reali.

## Percorso guidato

La Dashboard presenta sette tappe e una prossima azione consigliata dai dati registrati. Gli indicatori "Dati presenti" indicano soltanto milestone operative (profilo, schede, screening, controlli con motivazione, attività/formazione registrate e riferimenti attuali); non attestano completezza o conformità. Possibili pratiche vietate, attività scadute e riesami scaduti hanno precedenza. Le tappe restano sempre accessibili e non impongono nuovi adempimenti. I dettagli statistici sono espandibili. AIO Advisor resta disponibile. Nessun nuovo dato persistente viene introdotto.

## Interfaccia focalizzata

La Dashboard presenta il percorso e una sola proposta prioritaria, con Advisor compatto e indicatori espandibili. La matrice contiene controlli richiudibili, con messaggi contestuali al salvataggio; i report completi e la policy sono in primo piano e gli export dei singoli registri restano disponibili. Il layout mantiene i colori del progetto, riduce le superfici ripetute e non cambia i criteri normativi o i dati persistenti.

## Navigazione superiore

Logo, selezione organizzazione e area account sono nella testata. La navigazione principale usa menu a tendina nativi, con chiusura alla selezione, al clic esterno e con Escape. Il contenuto non riserva più spazio alla sidebar; su schermi piccoli i controlli si dispongono su più righe. Le funzioni e i dati esistenti non cambiano.

## Dashboard direzionale

La Dashboard presenta quattro indicatori operativi navigabili, un grafico a barre degli esiti dello screening (una categoria per sistema) e un grafico ad anello dei controlli della matrice (una categoria per controllo, con precedenza per i blocchi). I valori derivano dal workspace corrente; non rappresentano una percentuale di conformità. Gli stati vuoti non mostrano dati inventati. Restano disponibili il percorso guidato, Advisor e le scadenze. Il modulo dashboard.js non altera i dati e non introduce dipendenze esterne.
