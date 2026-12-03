# AIO ACT — Specifica MVP incrementale (proposta v0.1)

Base: main 48dbdf0c1e44323a696423626191f64b51bf0457. Obiettivo: un percorso di compliance comprensibile, documentabile e accessibile attraverso il linguaggio naturale; non un chatbot generalista né una certificazione.

## Perimetro e decisioni
- Conservare frontend JS, Node, SQLite e modalità locale. Alternativa futura: TypeScript, PostgreSQL, storage separato, dopo verifica requisiti, migrazione e costi. Nessun nuovo stack definitivamente approvato.
- MVP verticale: organizzazione → Advisor → proposta sistema → conferma → screening → matrice/gap → attività → evidenza → fascicolo. Le valutazioni esistenti sono orientative.
- Advisor locale deterministico per intenzioni delimitate, con fallback alla guida locale. Nessuna chiamata a provider, nessun accesso diretto al database, nessun codice generato. Componenti UI scelti da catalogo statico. AI opzionale precedente separata.
- Fonte autorevole: workspace applicativo, non chat. Memoria conversazionale volatile, azzerata al cambio di workspace.
- Creazioni come proposte editabili, con conferma esplicita, controllo ruolo e salvataggio esistente; in modalità server richiedono sincronizzazione. Nessun aggiornamento normativo, classificazione definitiva o cancellazione agentica.
- Interfaccia: ingresso Advisor nella dashboard e voce dedicata; conversazione, area operativa, contesto; navigazione tradizionale conservata.

## Architettura e responsabilità
UI → riconoscimento intenzione → componenti validati → anteprima → conferma → validazione applicativa → salvataggio locale o API workspace. Motore risk.js indipendente; usare dati registrati. Il backend conserva i controlli di accesso attuali.
Evoluzione: tool API con schemi versionati, autorizzazioni per operazione, idempotenza e audit server; gateway LLM multi-provider, RAG con metadati e citazioni verificate, regole normative revisionate da specialista. Il modello non decide da solo l'applicabilità.
Dati futuri: separare organizzazioni, membership, sistemi, casi d'uso, valutazioni e revisioni, requisiti, evidenze, attività, approvazioni ed eventi audit. Ogni relazione vincolata al tenant. Storage privato per documenti e scansione malware prima di ampliare il limite file.
Privacy: minimizzazione, retention, isolamento, test cross-tenant, gestione segreti e verifica fornitori; non inviare documenti o dati aziendali a LLM senza base e configurazione approvate.

## Backlog e criteri di accettazione
P0: flusso locale Advisor, stato contestuale, creazione confermata, blocco lettore, reset al cambio organizzazione, fallback trasparente, compatibilità locale/server. Test: intenti, input ambigui e negazioni, date invalide, duplicati, assenza di scritture prima di conferma; browser e regressioni.
P0 successivo: collaudo browser e server con utenti fittizi, revisione normativa indipendente e audit sicurezza. Non aprire a dati reali prima del collaudo.
P1: tool backend granulari, audit eventi, modello dati relazionale, storage sicuro, regole normative versionate. Gateway LLM e output strutturati con valutazioni qualità/costi.
P2: onboarding conversazionale progressivo, RAG validato, analisi documentale con conferma delle estrazioni, notifiche, fornitori, incidenti, workspace consulente.
Metriche: completamento percorso, tempo e numero di interazioni, tasso errori, percentuale di proposte corrette in un set annotato, evidenze con fonte, correttezza permessi e costo per operazione. Nessuna percentuale di conformità legale.
Limiti: prototipo incrementale, non prodotto enterprise; fonti e regole attuali da validare, GPAI e altri operatori non coperti esaustivamente. Nessuna certificazione o audit indipendente. Stack e target commerciale rimangono da approvare.
