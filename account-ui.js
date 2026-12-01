/* Account interface. No credentials or sessions are stored in browser storage. */
export function createAccountUI({api,esc,getCurrent,getCredentials,isManaged,canLeave,onLogin,onProfile,onInvite,onSessionEnd,go,toggleMenu,closeMenu,openBackup}) {
  const $=id=>document.getElementById(id);
  const dialog=$("accountDialog"), body=$("accountDialogBody"), heading=$("accountDialogTitle"), bar=$("accountToolbar");
  let status={accountEnabled:false,registrationEnabled:false,termsVersion:"2026-12-01-pilot",privacyVersion:"2026-12-01-pilot"};
  let invite="", verification="", reset="", activeView="";
  const fragment=new URLSearchParams(location.hash.slice(1));
  for (const key of ["invite","verify","reset"]) {
    const value=fragment.get(key);
    if (!/^[a-f0-9]{64}$/.test(value||"")) continue;
    if (key==="invite") invite=value;
    if (key==="verify") verification=value;
    if (key==="reset") reset=value;
    history.replaceState(null,"",location.pathname+location.search);
  }
  const icons={
    user:'<circle cx="12" cy="8" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
    lock:'<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    building:'<path d="M3 21h18M6 21V4h12v17M10 21v-4h4v4M9 8h1m4 0h1m-6 4h1m4 0h1"/>',
    team:'<circle cx="9" cy="7" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M17 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v3"/>',
    file:'<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h8"/>',
    db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    out:'<path d="M10 3H4v18h6M10 12h11m-5-5 5 5-5 5"/>',
    cookie:'<circle cx="12" cy="12" r="9"/><path d="M8 8h.01m8 2h.01m-4 5h.01m5 2h.01M7 15h.01"/>',
    arrow:'<path d="m6 9 6 6 6-6"/>'
  };
  const svg=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+icons[name]+'</svg>';
  const terms=()=>'<div class="account-acceptances"><label class="account-check"><input type="checkbox" name="acceptTerms" required><span>Ho letto e accetto i <a href="./legal.html#termini" target="_blank" rel="noopener noreferrer">Termini di utilizzo</a>.</span></label><label class="account-check"><input type="checkbox" name="ackPrivacy" required><span>Ho preso visione dell’<a href="./legal.html#privacy" target="_blank" rel="noopener noreferrer">Informativa privacy</a>.</span></label></div>';
  const emailField='<label>Email professionale<input name="email" type="email" autocomplete="username" maxlength="254" required placeholder="nome@azienda.example"></label>';
  const passwordField='<label>Password<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required placeholder="Almeno 12 caratteri"></label>';
  const fieldset=(html,enabled)=>'<fieldset'+(enabled?'':' disabled')+'>'+html+'</fieldset>';
  const button=(label)=>'<button type="submit" class="account-primary">'+label+'</button>';
  const linkButton=(label,view)=>'<button class="account-link" type="button" data-account-view="'+view+'">'+label+'</button>';
  const form=(html,enabled)=>'<form id="accountActionForm">'+fieldset(html,enabled)+'<p id="accountFormNotice" role="status" class="account-form-notice"></p></form>';
  const unavailable='<p class="account-info"><strong>Area account non attiva.</strong> Puoi visualizzare le schermate, ma la registrazione e l’accesso richiedono il server configurato. La modalità locale rimane disponibile; non inserire credenziali reali.</p>';
  const consent=value=>({...value,acceptTerms:value.acceptTerms==="on",ackPrivacy:value.ackPrivacy==="on",termsVersion:status.termsVersion,privacyVersion:status.privacyVersion});
  const roleName=role=>({owner:"Amministratore",editor:"Collaboratore",viewer:"Lettore"})[role]||"Utente";
  function display(title,intro,html,icon="user"){
    closeMenu();
    heading.textContent=title;
    $("accountDialogIcon").innerHTML=svg(icon);
    $("accountDialogIntro").textContent=intro;
    body.innerHTML=html;
    if(!dialog.open)dialog.showModal();
  }
  function message(text){const node=$("accountFormNotice");if(node)node.textContent=text;}
  function wire(action){
    const f=$("accountActionForm");if(!f)return;
    f.onsubmit=async event=>{
      event.preventDefault();
      if(f.dataset.busy==="true")return;
      const submit=f.querySelector('[type="submit"]');
      f.dataset.busy="true";if(submit)submit.disabled=true;
      const values=Object.fromEntries(new FormData(f));
      try{await action(values,f);}
      catch(error){if(f.isConnected)message(error.message||"Operazione non riuscita.");}
      finally{f.dataset.busy="false";if(submit)submit.disabled=false;}
    };
  }
  async function logout(){
    if(!canLeave())return;
    try{await api("logout","POST");onSessionEnd();location.reload();}catch(error){display("Accesso","",'<p class="account-info">'+esc(error.message)+'</p>');}
  }
  function renderBar(){
    closeMenu();
    if(!isManaged()){
      bar.innerHTML='<div class="account-guest"><button class="secondary" data-account-view="login">'+svg("lock")+' Accedi</button><button data-account-view="register">Registrati</button></div>';
      return;
    }
    const user=getCredentials()||{}, current=getCurrent(), name=[user.firstName,user.lastName].filter(Boolean).join(" ")||user.email||"Account";
    const initials=name.split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
    const item=(icon,text,action)=>'<button type="button" class="account-menu-item" data-account-view="'+action+'">'+svg(icon)+'<span>'+text+'</span></button>';
    bar.innerHTML='<div class="account-switcher"><button type="button" id="accountMenuTrigger" class="account-user" aria-expanded="false" aria-controls="accountMenu"><span class="account-avatar">'+esc(initials)+'</span><span class="account-user-copy"><strong>'+esc(name)+'</strong><small>'+esc(current.id?roleName(current.role):"Area riservata")+'</small></span>'+svg("arrow")+'</button><div id="accountMenu" class="risk-options account-menu" hidden><div class="account-menu-identity"><strong>'+esc(name)+'</strong><small>'+esc(user.email)+'</small></div><div class="account-menu-group">'+item("user","Il mio profilo","profile")+item("lock","Sicurezza account","security")+(invite?item("team","Accetta invito","invite"):"")+'</div><div class="account-menu-group"><small>ORGANIZZAZIONE</small>'+item("building","Profilo organizzazione","organization")+item("team","Team e permessi","team")+item("file","Piano e abbonamento","plan")+item("db","Backup e dati","backup")+'</div><div class="account-menu-group">'+item("cookie","Preferenze cookie","cookies")+item("out","Esci","logout")+'</div></div></div>';
    const trigger=$("accountMenuTrigger"),menu=$("accountMenu");
    trigger.onclick=()=>toggleMenu(menu,trigger,menu.hidden);
  }
  function open(view){
    activeView=view;
    if(view==="logout"){logout();return;}
    if(view==="organization"||view==="team"||view==="backup"){
      if(dialog.open)dialog.close();closeMenu();
      go(view==="organization"?"profile":"settings");
      if(view==="team")$("accountPanel")?.scrollIntoView({block:"start",behavior:"smooth"});
      if(view==="backup")openBackup();
      return;
    }
    if(view==="cookies"){
      display("Preferenze cookie","Controlla come vengono utilizzati cookie e memoria locale.",
        '<div class="account-cookie-row"><div><strong>Cookie tecnici necessari</strong><small>Sessione e sicurezza quando la modalità account è attiva.</small></div><span class="account-tag">Necessari</span></div><div class="account-cookie-row"><div><strong>Memoria locale</strong><small>Conserva i workspace nel browser in modalità locale.</small></div><span class="account-tag">Funzionale</span></div><div class="account-cookie-row"><div><strong>Analisi e marketing</strong><small>Non sono implementati cookie opzionali di questa categoria.</small></div><span class="account-tag">Non attivi</span></div><p class="muted"><a href="./legal.html#cookie" target="_blank" rel="noopener">Leggi la Cookie Policy</a></p><button class="account-primary" type="button" data-account-view="close">Chiudi</button>',"cookie");return;
    }
    if(view==="close"){dialog.close();return;}
    if(view==="plan"){
      display("Piano e abbonamento","Area predisposta per i futuri piani commerciali.",'<div class="account-info"><strong>Versione pilota</strong><p>Nessun pagamento, rinnovo automatico o abbonamento attivo. I piani commerciali non sono ancora disponibili.</p></div><button type="button" class="account-primary" data-account-view="close">Chiudi</button>',"file");return;
    }
    if(view==="profile"&&isManaged()){
      const user=getCredentials()||{};
      display("Il mio profilo","Gestisci i tuoi dati personali.",
        form('<div class="account-fields"><label>Nome<input name="firstName" required maxlength="100" autocomplete="given-name" value="'+esc(user.firstName)+'"></label><label>Cognome<input name="lastName" required maxlength="100" autocomplete="family-name" value="'+esc(user.lastName)+'"></label><label class="account-wide">Email verificata<input value="'+esc(user.email)+'" readonly></label></div>'+button("Salva profilo"),true));
      wire(async values=>{const updated=await api("account/profile","PUT",values);onProfile(updated);message("Profilo aggiornato.");});return;
    }
    if(view==="security"&&isManaged()){
      display("Sicurezza account","La modifica della password terminerà tutte le sessioni attive.",
        form('<label>Password attuale<input name="currentPassword" type="password" required minlength="12" maxlength="128" autocomplete="current-password"></label>'+passwordField+'<label>Conferma nuova password<input name="confirm" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label>'+button("Cambia password"),true),"lock");
      wire(async values=>{if(values.password!==values.confirm)throw new Error("Le password non coincidono.");if(!canLeave())return;await api("account/password","PUT",{currentPassword:values.currentPassword,password:values.password});onSessionEnd();location.reload();});return;
    }
    if(view==="invite"&&isManaged()&&invite){
      display("Invito a un’organizzazione","L’invito è associato al tuo indirizzo email verificato.",
        form('<p class="account-info">Accetta l’invito per aggiungere lo spazio di lavoro al tuo elenco. Nessuna organizzazione sarà selezionata automaticamente.</p>'+button("Accetta invito"),status.accountEnabled),"team");
      wire(async()=>{await api("account/invitation","POST",{token:invite});invite="";await onInvite();dialog.close();});return;
    }
    if(view==="verify"&&verification){
      display("Verifica indirizzo email","Conferma il tuo indirizzo per attivare l’account.",
        form(passwordField.replace('autocomplete="new-password"','autocomplete="current-password"')+button("Conferma email"),status.accountEnabled)+(!status.accountEnabled?unavailable:""),"lock");
      wire(async values=>{await api("verification/confirm","POST",{token:verification,password:values.password});verification="";open("login");message("Email verificata. Accedi con le tue credenziali. Se hai ricevuto un invito, riapri il collegamento originale.");});return;
    }
    if(view==="reset"&&reset){
      display("Imposta una nuova password","Scegli una nuova password. Le sessioni precedenti verranno invalidate.",
        form(passwordField+'<label>Conferma password<input type="password" name="confirm" required minlength="12" maxlength="128" autocomplete="new-password"></label>'+button("Salva nuova password"),status.accountEnabled)+(!status.accountEnabled?unavailable:""),"lock");
      wire(async values=>{if(values.password!==values.confirm)throw new Error("Le password non coincidono.");await api("password/reset","POST",{token:reset,password:values.password});reset="";open("login");message("Password aggiornata. Accedi nuovamente.");});return;
    }
    if(view==="recover"||view==="resend"){
      const recover=view==="recover";
      display(recover?"Recupera password":"Verifica email",recover?"Richiedi un collegamento per impostare una nuova password.":"Richiedi un nuovo collegamento di verifica.",
        form(emailField+button("Invia collegamento"),status.accountEnabled)+(!status.accountEnabled?unavailable:"")+'<p class="account-bottom">'+linkButton("Torna all’accesso","login")+'</p>',"lock");
      wire(async values=>{await api(recover?"password/request":"verification/request","POST",values);message("Se l’indirizzo è associato a un account idoneo, riceverai un collegamento via email. Controlla anche la posta indesiderata.");});return;
    }
    if(view==="register"){
      const enabled=status.accountEnabled&&(status.registrationEnabled||Boolean(invite));
      const orgFields=invite?'<p class="account-info account-wide">Registrazione tramite invito. Dopo la verifica e l’accesso, accetta l’invito per entrare nel team.</p>':'<label class="account-wide">Organizzazione<input name="organization" required maxlength="150" placeholder="Ragione sociale o denominazione"></label><label class="account-wide">Tipologia<select name="kind" required><option value="">Seleziona tipologia</option><option>Azienda privata</option><option>Pubblica amministrazione</option><option>Ente del terzo settore</option><option>Altro</option></select></label>';
      display("Crea il tuo account","Inizia il percorso di compliance della tua organizzazione.",
        form('<div class="account-fields"><label>Nome<input name="firstName" required maxlength="100" autocomplete="given-name"></label><label>Cognome<input name="lastName" required maxlength="100" autocomplete="family-name"></label>'+orgFields+'<div class="account-wide">'+emailField+'</div><div class="account-wide">'+passwordField+'</div><label class="account-wide">Conferma password<input type="password" name="confirm" autocomplete="new-password" required minlength="12" maxlength="128"></label>'+(!invite?'<label class="account-wide">Codice di registrazione<input name="key" type="password" required autocomplete="off"></label>':'')+'</div>'+terms()+button(invite?"Crea account":"Crea account e organizzazione"),enabled)+(!enabled?unavailable:"")+'<p class="account-bottom">Hai già un account? '+linkButton("Accedi","login")+'</p>',"building");
      wire(async values=>{if(!enabled)throw new Error("Registrazione non disponibile.");if(values.password!==values.confirm)throw new Error("Le password non coincidono.");const {confirm,...data}=values;await api("register","POST",{...consent(data),invitation:invite});open("login");message("Registrazione ricevuta. Controlla la tua email e conferma l’indirizzo prima di accedere.");});return;
    }
    // Login is also the safe destination for legacy and unverified accounts.
    display("Bentornato","Accedi allo spazio di lavoro della tua organizzazione.",
      form(emailField+passwordField.replace('autocomplete="new-password"','autocomplete="current-password"')+'<div id="legacyAcceptance" hidden>'+terms().replaceAll(" required","")+'</div>'+button("Accedi"),status.accountEnabled)+(!status.accountEnabled?unavailable:"")+'<div class="account-links">'+linkButton("Password dimenticata?","recover")+linkButton("Invia nuova verifica","resend")+'</div><p class="account-bottom">Non hai un account? '+linkButton("Registrati","register")+'</p>',"lock");
    wire(async (values,f)=>{
      if(!status.accountEnabled)throw new Error("Accesso non disponibile.");
      try{const user=await api("login","POST",consent(values));await onLogin(user);dialog.close();if(invite)open("invite");}
      catch(error){if(error.status===428){$("legacyAcceptance").hidden=false;$("legacyAcceptance").querySelectorAll("input").forEach(input=>input.required=true);message(error.message);return;}throw error;}
    });
  }
  document.addEventListener("click",event=>{
    const button=event.target.closest?.("[data-account-view]");
    if(!button)return;
    event.preventDefault();open(button.dataset.accountView);
  });
  $("accountDialogClose").onclick=()=>dialog.close();
  dialog.addEventListener("click",event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
  dialog.addEventListener("close",()=>{if(!dialog.open){body.replaceChildren();activeView="";}});
  return {renderBar,open,setStatus(value){const wasEnabled=status.accountEnabled;status={...status,...value};renderBar();if(dialog.open&&!wasEnabled&&status.accountEnabled&&["login","register","recover","resend"].includes(activeView))open(activeView);},handleLink(){if(verification)open("verify");else if(reset)open("reset");else if(invite)open(isManaged()?"invite":"login");}};
}
