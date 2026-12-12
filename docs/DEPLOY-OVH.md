# Deploy AIO ACT su OVHcloud VPS

Questa procedura riguarda un **VPS o server cloud con accesso amministrativo**, non il classico hosting Web condiviso. L'applicazione richiede Node.js 24+, un processo Node persistente e storage scrivibile persistente per SQLite. GitHub Pages serve soltanto il frontend statico e non può eseguire account, API o valutazioni server-side.

## Architettura iniziale

- VPS Linux supportato da OVHcloud (Ubuntu LTS), accesso SSH e firewall.
- Docker Engine e Docker Compose plugin.
- Container Node.js 24 non-root, filesystem read-only, capability Linux rimosse e volume Docker dedicato ai dati.
- Applicazione pubblicata solo su `127.0.0.1:8000`; un reverse proxy HTTPS sul VPS dovrà terminare TLS e inoltrare le richieste.
- SQLite su volume persistente. Questa configurazione è adatta a un pilot a singola istanza, non è ancora una piattaforma HA o multi-region.

## Prima di acquistare il servizio

Scegliere un VPS, non un hosting condiviso. Verificare:
- possibilità di installare Docker/Compose e gestire firewall e aggiornamenti;
- almeno 2 vCPU e 4 GB RAM come punto di partenza prudenziale per un pilot, da dimensionare con test reali;
- disco SSD/NVMe con spazio per database, documenti e backup;
- snapshot/backup infrastrutturali e localizzazione del datacenter disponibili nel piano;
- IP pubblico statico, accesso SSH e possibilità di configurare DNS.

La regione UE non elimina da sola gli obblighi GDPR: verificare contratto, ruoli, subfornitori, supporto, trasferimenti e condizioni di backup con il fornitore.

## Preparazione del server

1. Aggiornare il sistema operativo e creare un utente amministrativo nominativo con chiavi SSH.
2. Disabilitare l'accesso SSH diretto come root e l'autenticazione SSH via password, dopo aver verificato l'accesso con la chiave.
3. Abilitare firewall: consentire SSH dalla rete amministrativa e TCP 80/443; non esporre 8000, SQLite o porte di gestione.
4. Installare Docker Engine e il plugin Docker Compose dai repository ufficiali della distribuzione/Docker.
5. Clonare il repository in una directory dedicata e controllare il branch/tag che si intende distribuire.

## Configurazione

Creare `.env` sul server, senza inserirlo nel repository:

```dotenv
PORT=8000
BIND_HOST=0.0.0.0
APP_ORIGIN=https://app.tuodominio.it
DB_PATH=/app/private/copilota.sqlite
REGISTRATION_KEY=<almeno-24-caratteri-casuali>
ACCOUNT_PILOT_ENABLED=false
RESEND_API_KEY=
MAIL_FROM=
OPENAI_API_KEY=
OPENAI_MODEL=
```

Generare la chiave di registrazione con un generatore crittograficamente sicuro. Limitare i permessi del file (ad esempio `chmod 600 .env`) e non condividerlo in ticket o chat. Non abilitare registrazioni, email o provider AI finché contratti, documenti privacy, basi giuridiche, fornitori, costi e test non sono approvati.

## Avvio

```sh
docker compose build --pull
docker compose up -d
docker compose ps
docker compose logs --tail=100 aio-act
```

Verificare localmente dal VPS:

```sh
curl --fail http://127.0.0.1:8000/api/status
```

Configurare poi un reverse proxy (Caddy o Nginx) con certificato TLS valido per il dominio. Il proxy deve inoltrare a `http://127.0.0.1:8000`, preservare l'header Host e supportare i timeout necessari. Impostare `APP_ORIGIN` esattamente all'origine HTTPS pubblica, senza slash finale. Verificare cookie Secure, login, logout, inviti, ruoli, upload/download e salvataggio prima dell'apertura.

## Backup e ripristino

Il volume `aio_act_data` contiene dati personali e aziendali. Non considerarlo un backup. Pianificare backup SQLite coerenti e cifrati su una destinazione separata dal VPS, con retention definita e accesso ristretto. Il repository include `npm run backup -- <percorso>`; nel container la procedura va eseguita con un comando Node sul volume montato e il file risultante va poi trasferito in modo cifrato fuori dal server. Testare periodicamente il ripristino su un ambiente isolato e documentare RPO/RTO. Non conservare l'unica copia sullo stesso VPS.

## Aggiornamenti

Prima di ogni release:
1. verificare commit, changelog e workflow CI;
2. eseguire test unitari e browser in pipeline;
3. fare un backup verificato;
4. aggiornare il codice e ricostruire l'immagine;
5. controllare healthcheck, log e flussi principali;
6. mantenere una procedura di rollback compatibile con lo schema SQLite.

Non eseguire migrazioni distruttive o rollback del database senza una copia ripristinabile.

## Limiti e gate prima dei dati reali

Questa configurazione non rende il prodotto automaticamente pronto per uso enterprise. Prima di trattare dati reali occorrono almeno: test indipendenti di isolamento tenant e autorizzazioni, hardening e vulnerability scanning, scansione antimalware degli upload, cifratura e gestione chiavi, monitoraggio e alert, backup cifrati e restore testato, retention/cancellazione incluse le copie, informativa e contratti aggiornati, valutazione fornitori e trasferimenti, gestione incidenti, test di carico e revisione normativa specialistica. SQLite resta un limite per scalabilità e concorrenza multi-istanza; la migrazione a PostgreSQL e storage oggetti privato va progettata prima della crescita del carico.

Non inserire mai dati aziendali reali nella demo pubblica GitHub Pages.
