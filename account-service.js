import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
export const TERMS_VERSION = "2026-12-01-pilot";
export const PRIVACY_VERSION = "2026-12-01-pilot";
export const hashToken = value => createHash("sha256").update(value).digest("hex");
export const validEmail = value => typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const validPassword = value => typeof value === "string" && value.length >= 12 && value.length <= 128;
export const validAcceptance = value => value?.acceptTerms === true && value?.ackPrivacy === true && value?.termsVersion === TERMS_VERSION && value?.privacyVersion === PRIVACY_VERSION;
const same = (a,b) => timingSafeEqual(Buffer.from(hashToken(a)),Buffer.from(hashToken(b)));
const clean = value => typeof value === "string" ? value.trim() : "";
const tokenValue = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const newToken = () => randomBytes(32).toString("hex");
const kinds = ["Azienda privata","Pubblica amministrazione","Ente del terzo settore","Altro"];
const HOUR = 3600000, DAY = 24 * HOUR;
export function createAccountService({db,origin,body,json,error,limit,transaction,cookie,normalizeWorkspace,aiEnabled,env=process.env,deliver,audit=null}) {
  db.exec([
    "CREATE TABLE IF NOT EXISTS account_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', verified_at INTEGER);",
    "CREATE TABLE IF NOT EXISTS legal_acceptances (user_id TEXT REFERENCES users(id) ON DELETE CASCADE, terms_version TEXT NOT NULL, privacy_version TEXT NOT NULL, accepted_at INTEGER NOT NULL, PRIMARY KEY(user_id,terms_version,privacy_version));",
    "CREATE TABLE IF NOT EXISTS account_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')), expires INTEGER NOT NULL);",
    "CREATE TABLE IF NOT EXISTS invitations (id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, email TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('editor','viewer')), expires INTEGER NOT NULL);",
    "INSERT OR IGNORE INTO account_profiles(user_id) SELECT id FROM users;"
  ].join("\n"));
  const enabled = env.ACCOUNT_PILOT_ENABLED === "true" && Boolean(deliver || (env.RESEND_API_KEY && env.MAIL_FROM));
  const registrationEnabled = enabled && typeof env.REGISTRATION_KEY === "string" && env.REGISTRATION_KEY.length >= 24;
  const status = () => ({available:true,accountEnabled:enabled,registrationEnabled,termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION});
  function requireEnabled() {
    if (!enabled) throw error(503,"Area account non attiva. Il gestore deve completare configurazione email e documenti legali.");
  }
  async function send(to,subject,text) {
    if (deliver) return await deliver({to,subject,text});
    try {
      const response = await fetch("https://api.resend.com/emails",{
        method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},
        body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,text}),signal:AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error();
    } catch { throw error(502,"Invio email non riuscito. Riprova più tardi."); }
  }
  const link = (purpose,token) => new URL("/#"+purpose+"="+token,origin).href;
  const userByEmail = email => db.prepare("SELECT users.*, account_profiles.first_name, account_profiles.last_name, account_profiles.verified_at FROM users JOIN account_profiles ON users.id = account_profiles.user_id WHERE email = ?").get(email);
  const accepted = id => Boolean(db.prepare("SELECT 1 FROM legal_acceptances WHERE user_id=? AND terms_version=? AND privacy_version=?").get(id,TERMS_VERSION,PRIVACY_VERSION));
  function recordAcceptance(id,value) {
    if (!validAcceptance(value)) throw error(428,"Accetta la versione corrente dei termini e prendi visione dell’informativa privacy.");
    db.prepare("INSERT OR IGNORE INTO legal_acceptances VALUES (?,?,?,?)").run(id,TERMS_VERSION,PRIVACY_VERSION,Date.now());
  }
  function publicProfile(user) {
    return {email:user.email,firstName:user.first_name||"",lastName:user.last_name||"",emailVerified:Boolean(user.verified_at),termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION,aiEnabled};
  }
  function session(res,user) {
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
    const token = newToken(), seconds = 8*3600;
    db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(hashToken(token),user.id,Date.now()+seconds*1000);
    res.setHeader("Set-Cookie",cookie(token,seconds));
    json(res,publicProfile(user));
  }
  async function checkPassword(user,password) {
    const digest = (await derive(password,user?.salt||"00".repeat(16),64)).toString("hex");
    return Boolean(user && same(digest,user.password));
  }
  async function issueToken(user,purpose) {
    const token = newToken(), digest = hashToken(token);
    transaction(()=>{
      db.prepare("DELETE FROM account_tokens WHERE expires<=? OR (user_id=? AND purpose=?)").run(Date.now(),user.id,purpose);
      db.prepare("INSERT INTO account_tokens VALUES (?,?,?,?)").run(digest,user.id,purpose,Date.now()+(purpose==="verify"?DAY:HOUR));
    });
    try {
      const verification = purpose==="verify";
      await send(user.email,verification?"AI ACT — Verifica email":"AI ACT — Recupero password",
        (verification?"Conferma il tuo indirizzo email (link valido 24 ore).":"Imposta una nuova password (link valido un’ora).")+"\n\n"+link(purpose,token)+"\n\nSe non hai richiesto questa operazione, ignora il messaggio.");
    } catch (e) {
      db.prepare("DELETE FROM account_tokens WHERE token_hash=?").run(digest);
      throw e;
    }
  }
  function invitationByToken(token,email) {
    if (!tokenValue(token)) return null;
    return db.prepare("SELECT * FROM invitations WHERE token_hash=? AND email=? AND expires>?").get(hashToken(token),email,Date.now());
  }
  async function publicRoute(req,res,url) {
    requireEnabled();
    const value = await body(req,8192);
    const email = clean(value.email).toLowerCase();
    const ip = req.socket.remoteAddress;
    limit("account-ip:"+ip,60,600000);
    if (url==="/api/register" || url==="/api/login") {
      limit("account-login:"+email.slice(0,254),10,600000);
      if (!validEmail(email)||!validPassword(value.password)) throw error(400,"Inserisci email e password da 12 a 128 caratteri.");
      let user = userByEmail(email);
      if (url==="/api/login") {
        if (!await checkPassword(user,value.password)) throw error(401,"Credenziali non valide.");
        // Re-read after the asynchronous password derivation to avoid accepting stale credentials.
        const live=userByEmail(email);
        if (!live || live.password!==user.password) throw error(401,"Credenziali non valide.");
        user=live;
        if (!user.verified_at) throw error(403,"Verifica l’email prima di accedere. Puoi richiedere un nuovo collegamento.");
        if (!accepted(user.id)) recordAcceptance(user.id,value);
        return session(res,user);
      }
      const invite = invitationByToken(value.invitation,email);
      if (!invite && (!registrationEnabled || typeof value.key!=="string" || !same(env.REGISTRATION_KEY,value.key))) throw error(403,"Registrazione riservata: codice o invito non valido.");
      if (!validAcceptance(value)) throw error(428,"Accetta i termini e prendi visione dell’informativa privacy.");
      const firstName=clean(value.firstName),lastName=clean(value.lastName),orgName=clean(value.organization),kind=clean(value.kind);
      if (!firstName||!lastName||firstName.length>100||lastName.length>100) throw error(400,"Inserisci nome e cognome validi.");
      if (!invite && (!orgName||orgName.length>150||!kinds.includes(kind))) throw error(400,"Completa denominazione e tipologia dell’organizzazione.");
      if (user) throw error(409,"Account già registrato. Accedi oppure richiedi una nuova verifica email.");
      const id=randomUUID(), salt=randomBytes(16).toString("hex"), password=(await derive(value.password,salt,64)).toString("hex");
      const orgId=randomUUID();
      const organization = invite ? null : normalizeWorkspace({name:orgName,kind,data:{systems:[],tasks:[]}},orgId);
      transaction(()=>{
        if (invite && !invitationByToken(value.invitation,email)) throw error(400,"Invito non più valido.");
        if (!db.prepare("INSERT OR IGNORE INTO users (id,email,salt,password) VALUES (?,?,?,?)").run(id,email,salt,password).changes) throw error(409,"Account già registrato.");
        db.prepare("INSERT INTO account_profiles VALUES (?,?,?,NULL)").run(id,firstName,lastName);
        recordAcceptance(id,value);
        if (organization) {
          db.prepare("INSERT INTO organizations (id,payload,pdf) VALUES (?,?,?)").run(orgId,organization.payload,organization.pdf);
          db.prepare("INSERT INTO memberships VALUES (?,?,'owner')").run(orgId,id);
          audit?.append({
            orgId,
            actorId: id,
            action: "organization.created",
            entityType: "organization",
            entityId: orgId,
            metadata: { source: "registration", version: 0 },
          });
        }
      });
      // Keep the unverified account on delivery failure; the user can resend.
      await issueToken({id,email},"verify");
      return json(res,{verificationRequired:true},201);
    }
    if (url==="/api/verification/request" || url==="/api/password/request") {
      if (!validEmail(email)) throw error(400,"Inserisci un indirizzo email valido.");
      limit("mail-request:"+email,3,HOUR);
      const user=userByEmail(email), purpose=url.includes("verification")?"verify":"reset";
      if (user && (purpose==="verify"?!user.verified_at:Boolean(user.verified_at))) {
        try { await issueToken(user,purpose); } catch { /* Do not disclose whether the account exists. */ }
      }
      return json(res,{ok:true});
    }
    if (url==="/api/verification/confirm" || url==="/api/password/reset") {
      const purpose=url.includes("verification")?"verify":"reset";
      if (!tokenValue(value.token)) throw error(400,"Collegamento non valido o scaduto.");
      const digest=hashToken(value.token);
      const query=()=>db.prepare("SELECT user_id FROM account_tokens WHERE token_hash=? AND purpose=? AND expires>?").get(digest,purpose,Date.now());
      const entry=query();
      if (!entry) throw error(400,"Collegamento non valido o scaduto.");
      let salt,password;
      if (purpose==="verify") {
        const user=db.prepare("SELECT * FROM users WHERE id=?").get(entry.user_id);
        if(!validPassword(value.password)||!await checkPassword(user,value.password))throw error(400,"Inserisci la password dell’account per confermare l’email.");
      }
      if (purpose==="reset") {
        if (!validPassword(value.password)) throw error(400,"Password da 12 a 128 caratteri.");
        salt=randomBytes(16).toString("hex");
        password=(await derive(value.password,salt,64)).toString("hex");
      }
      transaction(()=>{
        if (!query()) throw error(400,"Collegamento non valido o già utilizzato.");
        if (purpose==="verify") db.prepare("UPDATE account_profiles SET verified_at=? WHERE user_id=?").run(Date.now(),entry.user_id);
        else {
          db.prepare("UPDATE users SET salt=?,password=? WHERE id=?").run(salt,password,entry.user_id);
          db.prepare("DELETE FROM sessions WHERE user_id=?").run(entry.user_id);
        }
        db.prepare("DELETE FROM account_tokens WHERE user_id=? AND purpose=?").run(entry.user_id,purpose);
      });
      return json(res,{ok:true});
    }
    throw error(404,"Funzione account non trovata.");
  }
  function authenticateToken(token) {
    if (!enabled || !tokenValue(token)) return null;
    const user=db.prepare("SELECT users.id,users.email,account_profiles.first_name,account_profiles.last_name,account_profiles.verified_at FROM sessions JOIN users ON users.id=sessions.user_id JOIN account_profiles ON account_profiles.user_id=users.id WHERE token=? AND expires>? AND verified_at IS NOT NULL").get(hashToken(token),Date.now());
    return user && accepted(user.id) ? user : null;
  }
  async function accountRoute(req,res,url,account) {
    if (url==="/api/me" && req.method==="GET") return json(res,publicProfile(account));
    if (url==="/api/account/profile" && req.method==="PUT") {
      const value=await body(req,4096), first=clean(value.firstName),last=clean(value.lastName);
      if (!first||!last||first.length>100||last.length>100) throw error(400,"Nome e cognome non validi.");
      db.prepare("UPDATE account_profiles SET first_name=?,last_name=? WHERE user_id=?").run(first,last,account.id);
      return json(res,publicProfile({...account,first_name:first,last_name:last}));
    }
    if (url==="/api/account/password" && req.method==="PUT") {
      limit("change-password:"+account.id,5,HOUR);
      const value=await body(req,4096),user=userByEmail(account.email);
      if (!validPassword(value.password)||!validPassword(value.currentPassword)||!await checkPassword(user,value.currentPassword)) throw error(400,"Verifica password attuale e nuova password (12–128 caratteri).");
      const salt=randomBytes(16).toString("hex"),password=(await derive(value.password,salt,64)).toString("hex");
      transaction(()=>{
        const updated=db.prepare("UPDATE users SET salt=?,password=? WHERE id=? AND password=?").run(salt,password,user.id,user.password);
        if (!updated.changes) throw error(409,"Password modificata altrove. Accedi nuovamente.");
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
        db.prepare("DELETE FROM account_tokens WHERE user_id=? AND purpose='reset'").run(user.id);
      });
      res.setHeader("Set-Cookie",cookie("",0));
      return json(res,{ok:true});
    }
    if (url==="/api/account/invitation" && req.method==="POST") {
      const {token}=await body(req,4096);
      const invite=invitationByToken(token,account.email);
      if (!invite) throw error(400,"Invito scaduto, revocato o associato a un’altra email.");
      transaction(()=>{
        const pending=invitationByToken(token,account.email);
        if (!pending) throw error(400,"Invito non valido.");
        db.prepare("INSERT OR IGNORE INTO memberships VALUES (?,?,?)").run(pending.org_id,account.id,pending.role);
        db.prepare("DELETE FROM invitations WHERE id=?").run(pending.id);
        audit?.append({
          orgId: pending.org_id,
          actorId: account.id,
          action: "membership.invitation_accepted",
          entityType: "membership",
          entityId: account.id,
          metadata: { role: pending.role },
        });
      });
      return json(res,{id:invite.org_id});
    }
    throw error(404,"Funzione account non trovata.");
  }
  async function invitationsRoute(req,res,id,account) {
    const owner=()=>Boolean(db.prepare("SELECT 1 FROM memberships WHERE org_id=? AND user_id=? AND role='owner'").get(id,account.id));
    if (!owner()) throw error(403,"Permessi insufficienti.");
    db.prepare("DELETE FROM invitations WHERE expires<=?").run(Date.now());
    if (req.method==="GET") return json(res,db.prepare("SELECT id,email,role,expires FROM invitations WHERE org_id=? ORDER BY expires").all(id));
    const value=await body(req,4096);
    if (!owner()) throw error(403,"Permessi insufficienti.");
    if (req.method==="DELETE") {
      const invitation = db.prepare("SELECT id,role FROM invitations WHERE org_id=? AND id=?").get(id,typeof value.id==="string"?value.id:"");
      transaction(()=>{
        if (invitation) {
          db.prepare("DELETE FROM invitations WHERE org_id=? AND id=?").run(id,invitation.id);
          audit?.append({
            orgId: id,
            actorId: account.id,
            action: "invitation.revoked",
            entityType: "invitation",
            entityId: invitation.id,
            metadata: { role: invitation.role },
          });
        }
      });
      return json(res,{ok:true});
    }
    if (req.method!=="POST") throw error(405,"Metodo non consentito.");
    limit("invite:"+account.id,20,HOUR);
    const email=clean(value.email).toLowerCase(),role=value.role;
    if (!validEmail(email)||email===account.email||!["editor","viewer"].includes(role)) throw error(400,"Email o ruolo non valido.");
    const existing=userByEmail(email);
    if (existing && db.prepare("SELECT 1 FROM memberships WHERE org_id=? AND user_id=?").get(id,existing.id)) throw error(409,"Utente già presente nell’organizzazione.");
    const token=newToken(),inviteId=randomUUID();
    const expires = Date.now()+7*DAY;
    transaction(()=>{
      db.prepare("DELETE FROM invitations WHERE org_id=? AND email=?").run(id,email);
      db.prepare("INSERT INTO invitations VALUES (?,?,?,?,?,?)").run(inviteId,hashToken(token),id,email,role,expires);
      audit?.append({
        orgId: id,
        actorId: account.id,
        action: "invitation.created",
        entityType: "invitation",
        entityId: inviteId,
        metadata: { role, expiresAt: expires },
      });
    });
    try {
      await send(email,"AI ACT — Invito a un’organizzazione","Sei stato invitato come "+(role==="editor"?"collaboratore":"lettore")+". Accedi o registrati con questo indirizzo email, poi accetta l’invito. Valido 7 giorni.\n\n"+link("invite",token));
    } catch (e) {
      transaction(()=>{
        db.prepare("DELETE FROM invitations WHERE id=?").run(inviteId);
        audit?.append({
          orgId: id,
          actorId: account.id,
          action: "invitation.delivery_failed",
          entityType: "invitation",
          entityId: inviteId,
          metadata: { role },
        });
      });
      throw e;
    }
    return json(res,{ok:true},201);
  }
  return {status,publicRoute,authenticateToken,accountRoute,invitationsRoute};
}
