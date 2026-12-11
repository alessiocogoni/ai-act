# Registro audit per organizzazione

Stato: implementazione proposta nella PR #5, in attesa di CI e revisione.

## Ambito

Il registro registra eventi applicativi essenziali, separati dal contenuto del workspace:
- creazione ed eliminazione dell'organizzazione;
- aggiornamento del workspace con versione precedente/successiva e soli nomi dei campi modificati;
- creazione, revoca e mancato invio degli inviti;
- accettazione degli inviti e variazioni/rimozioni delle membership.

Non vengono copiati nel registro i valori del workspace, i documenti, i prompt, le email degli invitati o il contenuto delle evidenze. Gli identificativi interni di attore, organizzazione, membro e invito restano comunque dati pseudonimi e vanno trattati come dati personali quando riconducibili a una persona.

## Integrità e isolamento

Ogni organizzazione ha una sequenza autonoma di eventi. Ogni evento contiene l'hash del precedente e un SHA-256 calcolato sui campi strutturati dell'evento. La verifica ricalcola l'intera catena e segnala la prima sequenza non valida.

Le scritture di workspace, membership e audit sono eseguite nella stessa transazione SQLite: se il salvataggio o l'append audit fallisce, l'operazione viene annullata. Le query sono sempre filtrate per organizzazione. L'endpoint di consultazione è riservato al ruolo owner; utenti non appartenenti all'organizzazione non possono enumerare il registro.

Endpoint:
- `GET /api/orgs/:id/audit?limit=50&before=:sequence`
- risposta: `integrity` e `events`; limite pagina massimo 100; ordinamento dal più recente.
- la verifica controlla l'intera catena anche quando la pagina restituisce solo una parte degli eventi.

## Limiti noti e prerequisiti prima della produzione

- La catena è *tamper-evident* a livello applicativo, non immutabile contro un amministratore del database o dell'infrastruttura. Non è ancorata a un servizio esterno di timestamping o a storage WORM.
- Gli eventi restano nel database anche dopo l'eliminazione dell'organizzazione, perché il registro non usa una foreign key con cancellazione a cascata. Questo comportamento richiede una policy approvata di conservazione, cancellazione e gestione delle richieste GDPR prima di usare dati reali.
- Non sono ancora implementati esportazione firmata, retention automatica, checkpoint esterni, alert su anomalie, né audit delle operazioni amministrative fuori dal perimetro applicativo.
- La verifica integrale a ogni lettura è adeguata al pilot, ma va ottimizzata per volumi elevati con checkpoint verificabili.
- Il registro documenta operazioni applicative; non dimostra che un adempimento normativo sia stato completato e non costituisce certificazione o attestazione legale.

Prima del rilascio commerciale occorre definire finalità e base giuridica, informativa, ruoli di accesso, retention per tipologia di evento, procedure di esportazione e cancellazione, backup e controllo indipendente dell'integrità.
