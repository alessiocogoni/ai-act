import { assess, assessmentChecks, localCopilot, sources, workspacePriorities, assessmentEvidence, validateWorkspaceBackup, validLogoData, complianceMatrix, complianceSummary, complianceStatuses, validComplianceData, validEvidencePdf, evidencePdfMaxBytes } from "./risk.js?v=normative-registry-20261211-4";
import { NORMATIVE_SOURCE_BY_ID, NORMATIVE_REGISTRY_REVIEWED_AT } from "./normative-registry.js?v=normative-registry-20261211-4";

import { createAccountUI } from "./account-ui.js?v=account-pilot-final";
import { advisorResponse, advisorDraft, advisorContext } from "./advisor.js?v=advisor-mvp-20261203";
import { journeyProgress } from "./journey.js?v=guided-20261203";
import { resolveJourneyAccess, journeyNavigationState } from "./journey-access.js?v=guided-access-20261210";
import { readVisuraPdf } from "./visura.js?v=visura-20261210";
import { dashboardSnapshot } from "./dashboard.js?v=executive-20261203";

const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
/* Floating selectors: overlay the page instead of resizing forms. */
let floatingMenu = null;
function closeFloatingMenu() {
  const active = floatingMenu;
  if (!active) return;
  floatingMenu = null;
  const {menu,trigger} = active;
  if (active.topLayer) {
    try { menu.hidePopover(); } catch {}
  }
  menu.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
}
function positionFloatingMenu() {
  const active = floatingMenu;
  if (!active) return;
  const {menu,trigger} = active;
  if (!trigger.isConnected || !menu.isConnected || !trigger.getClientRects().length) {
    closeFloatingMenu();
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const vx = viewport?.offsetLeft || 0, vy = viewport?.offsetTop || 0;
  const vw = viewport?.width || document.documentElement.clientWidth;
  const vh = viewport?.height || document.documentElement.clientHeight;
  const edge = 8, gap = 6;
  if (rect.bottom <= vy || rect.top >= vy+vh || rect.right <= vx || rect.left >= vx+vw) {
    closeFloatingMenu();
    return;
  }
  const organization = menu.classList.contains("org-picker-menu");
  const width = Math.max(0, Math.min(Math.max(rect.width, organization ? rect.width : 300), vw-2*edge));
  const left = Math.max(vx+edge, Math.min(rect.left, vx+vw-edge-width));
  menu.style.width = width+"px";
  const natural = menu.scrollHeight+2;
  const below = Math.max(0,vy+vh-edge-rect.bottom-gap);
  const above = Math.max(0,rect.top-vy-edge-gap);
  const openUp = below < Math.min(natural,420) && above > below;
  const height = Math.min(natural,420,openUp ? above : below);
  menu.style.maxHeight = height+"px";
  const top = openUp ? rect.top-gap-height : rect.bottom+gap;
  // Top-layer popovers escape scrolling ancestors, including modal dialogs.
  // Older browsers use an out-of-flow absolute menu anchored to the picker.
  if (active.topLayer) {
    menu.style.left = left+"px";
    menu.style.top = top+"px";
  } else {
    const parent = menu.offsetParent;
    const origin = parent?.getBoundingClientRect() || {left:0,top:0};
    menu.style.left = (left-origin.left-(parent?.clientLeft||0)+(parent?.scrollLeft||0))+"px";
    menu.style.top = (top-origin.top-(parent?.clientTop||0)+(parent?.scrollTop||0))+"px";
  }
}
function toggleFloatingMenu(menu, trigger, open) {
  if (!open) {
    if (floatingMenu?.menu === menu) closeFloatingMenu();
    else {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }
    return;
  }
  if (floatingMenu?.menu === menu) return;
  closeFloatingMenu();
  menu.classList.add("floating-select-menu");
  menu.classList.remove("floating-select-fallback");
  menu.hidden = false;
  let topLayer = false;
  if (typeof menu.showPopover === "function") {
    try {
      menu.setAttribute("popover", "manual");
      menu.showPopover();
      topLayer = true;
    } catch { menu.removeAttribute("popover"); }
  }
  if (!topLayer) menu.classList.add("floating-select-fallback");
  floatingMenu = {menu,trigger,topLayer};
  trigger.setAttribute("aria-expanded", "true");
  positionFloatingMenu();
}
document.addEventListener("pointerdown", event => {
  if (floatingMenu && !floatingMenu.menu.contains(event.target) && !floatingMenu.trigger.contains(event.target)) closeFloatingMenu();
}, true);
document.addEventListener("focusin", event => {
  if (floatingMenu && !floatingMenu.menu.contains(event.target) && !floatingMenu.trigger.contains(event.target)) closeFloatingMenu();
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !floatingMenu) return;
  const trigger = floatingMenu.trigger;
  event.preventDefault();
  event.stopPropagation();
  closeFloatingMenu();
  trigger.focus();
}, true);
document.addEventListener("scroll", event => {
  if (floatingMenu && !(event.target?.nodeType && floatingMenu.menu.contains(event.target))) positionFloatingMenu();
}, true);
window.addEventListener("resize", positionFloatingMenu);
window.visualViewport?.addEventListener("resize", positionFloatingMenu);
window.visualViewport?.addEventListener("scroll", positionFloatingMenu);
document.addEventListener("close", event => {
  if (floatingMenu && event.target.contains?.(floatingMenu.menu)) closeFloatingMenu();
}, true);

let state;
let guideContext = { org: "", topic: "" };
let guideBusy = false;
let advisorSession = {org:null,messages:[],reply:null,topic:""};
let managed = false;
let dirty = false;
let page = "dashboard",
  filter = "",
  editing = null;
const save = () => {
  try {
    persist();
    return true;
  } catch {
    alert(
      "Salvataggio non riuscito: verifica lo spazio disponibile nel browser.",
    );
    return false;
  }
};
const titles = {
  dashboard: "Dashboard",
  advisor: "AIO Advisor",
  systems: "Registro sistemi AI",
  risk: "Screening AI Act",
  tasks: "Attività e scadenze",
  settings: "Impostazioni",
  compliance: "Compliance e gap analysis",
  evidence: "Archivio evidenze",
};
// Keep journey navigation policy pure and independently testable.
function journeyAccess(requestedPage) {
  return resolveJourneyAccess(requestedPage, current, journeyProgress(current));
}
function applyJourneyAccess() {
  const isLocked = journeyNavigationState(journeyProgress(current), current);
  document.querySelectorAll("#primaryNav button[data-page]").forEach(button => {
    const locked = isLocked(button.dataset.page) || (button.dataset.page === "audit" && (!managed || current.role !== "owner"));
    button.hidden = locked;
    button.disabled = locked;
    button.setAttribute("aria-disabled", String(locked));
    if (locked) button.title = "Completa prima la tappa precedente";
    else button.removeAttribute("title");
  });
  document.querySelectorAll("#primaryNav details").forEach(group => {
    const links = [...group.querySelectorAll("button[data-page]")];
    group.hidden = links.length > 0 && links.every(button => button.hidden);
  });
}
function go(p, system = "") {
  if (!Object.prototype.hasOwnProperty.call(titles, p)) return;
  const access = journeyAccess(p);
  if (!access.allowed) {
    p = access.redirect.page;
    system = access.redirect.system || "";
  }
  assessmentSystem = system;
  page = p;
  filter = "";
  document.body.classList.remove("mobileopen");
  closeTopbarMenus();
  render();
  window.scrollTo(0, 0);
}
document
  .querySelectorAll("[data-page]")
  .forEach((b) => (b.onclick = () => go(b.dataset.page)));
// Native disclosure menus retain keyboard navigation and close after selection.
const primaryNav = $("primaryNav");
function closeTopbarMenus(except=null){
  primaryNav.querySelectorAll("details[open]").forEach(d=>{if(d!==except)d.open=false;});
}
primaryNav.querySelectorAll("details").forEach(d=>d.addEventListener("toggle",()=>{if(d.open)closeTopbarMenus(d);}));
document.addEventListener("pointerdown",e=>{if(!e.target.closest?.("#primaryNav"))closeTopbarMenus();});
primaryNav.addEventListener("keydown",e=>{if(e.key==="Escape"){const d=primaryNav.querySelector("details[open]");if(d){e.preventDefault();d.open=false;d.querySelector("summary").focus();}}});
function updateTopbarActive(){
  primaryNav.querySelectorAll("details").forEach(d=>d.classList.toggle("contains-active",Boolean(d.querySelector('button[aria-current="page"]'))));
}
let assessmentSystem = "";
function table(type) {
  const rows = state[type].filter((x) =>
    JSON.stringify(x).toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    '<div class="scroll"><table><thead><tr>' +
    (type === "systems"
      ? "<th>Sistema</th><th>Finalità</th><th>Rischio preliminare</th>"
      : "<th>Attività</th><th>Scadenza</th><th>Stato</th>") +
    "<th>Azioni</th></tr></thead><tbody>" +
    rows
      .map(
        (x) =>
          "<tr><td>" +
          esc(x.name) +
          "</td><td>" +
          esc(type === "systems" ? x.purpose : x.date) +
          '</td><td><span class="pill">' +
          esc(type === "systems" ? x.risk : x.status) +
          '</span></td><td>' + (type === 'systems' ? '<button class="secondary" data-assess="' + esc(x.id) + '">' + (x.assessment ? 'Valutazione salvata' : 'Valuta') + '</button> ' : '') + '<button class="secondary" data-edit="' +
          esc(x.id) +
          '">Modifica</button> <button class="secondary" data-delete="' +
          esc(x.id) +
          '">Elimina</button></td></tr>',
      )
      .join("") +
    "</tbody></table></div>" +
    (!rows.length ? '<p class="muted">Nessun elemento presente.</p>' : "")
  );
}

function dashboardPriorities() {
  const p = workspacePriorities(state);
  const format = value => value.split("-").reverse().join("/");
  const icon = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+path+'</svg>';
  const icons = {
    screening: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/><path d="m8 15 2.5 2.5L16 12"/>',
    overdue: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    upcoming: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 5h6m-3-3v6"/>',
    reviews: '<path d="M20 11a8 8 0 1 0-2.3 6.7L21 14M21 19v-5h-5"/><path d="M12 7v5l-3 2"/>',
    warning: '<path d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 4h.01"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>'
  };
  const total = p.prohibited.length+p.screenings.length+p.overdue.length+p.upcoming.length+p.reviews.length;
  const list = (items, renderItem) => items.length
    ? '<ul class="priority-list">'+items.slice(0,5).map(renderItem).join("")+'</ul>'+
      (items.length>5 ? '<p class="priority-more">Altri '+(items.length-5)+' elementi nella sezione dedicata.</p>' : "")
    : "";
  const taskItem = item => '<li><span class="priority-item-name">'+esc(item.name)+'</span><span class="priority-item-date">'+esc(format(item.date))+'</span></li>';
  const systemItem = item => '<li><span class="priority-item-name">'+esc(item.name)+'</span><button type="button" class="secondary priority-item-action" data-assess="'+esc(item.id)+'">Apri screening</button></li>';
  const reviewItem = item => '<li><span class="priority-item-name">'+esc(item.name)+'<small>'+esc(format(item.date))+'</small></span><button type="button" class="secondary priority-item-action" data-assess="'+esc(item.id)+'">Apri riesame</button></li>';
  const tile = (key, title, description, items, renderItem) =>
    '<div class="priority-tile'+(items.length?' priority-active priority-'+key:'')+'"><div class="priority-tile-top"><span class="priority-icon">'+icon(icons[key])+'</span><span class="priority-count">'+items.length+'</span></div><h3>'+title+'</h3><p class="priority-caption">'+description+'</p>'+list(items,renderItem)+'</div>';
  return '<div class="card priority-overview"><div class="priority-heading"><div><h2>Priorità operative</h2><p class="muted">Monitora le verifiche e le scadenze della tua organizzazione.</p></div></div>'+
    (p.prohibited.length ? '<div class="priority-alert"><span class="priority-icon">'+icon(icons.warning)+'</span><div><h3>Possibili pratiche vietate <span class="priority-alert-count">'+p.prohibited.length+'</span></h3><p>Verifica subito le condizioni del divieto e le eventuali eccezioni.</p>'+list(p.prohibited,systemItem)+'</div></div>' : "")+
    '<div class="priority-grid">'+
      tile("screening","Screening da effettuare","Sistemi senza valutazione",p.screenings,systemItem)+
      tile("overdue","Attività scadute","Scadenze da recuperare",p.overdue,taskItem)+
      tile("upcoming","Attività in scadenza","Nei prossimi 30 giorni",p.upcoming,taskItem)+
      tile("reviews","Riesami","Scaduti o entro 30 giorni",p.reviews,reviewItem)+
    '</div><div class="priority-footer"><div class="priority-summary">'+
      (total===0?'<span class="priority-summary-icon">'+icon(icons.check)+'</span><div><strong>Nessuna priorità rilevata</strong><small>In base ai dati registrati. Non attesta la conformità.</small></div>':'<div><strong>Priorità da verificare</strong><small>Promemoria operativi, non attestazioni di conformità.</small></div>')+
    '</div><div class="priority-actions"><button type="button" class="secondary" data-go="systems">Apri registro '+icon(icons.arrow)+'</button><button type="button" data-go="tasks">Gestisci attività '+icon(icons.arrow)+'</button></div></div></div>';
}

function renderCore() {
  $("crumb").textContent = titles[page];
  document
    .querySelectorAll("[data-page]")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === page));
  let h = "<h1>" + titles[page] + "</h1>";
  if (page === "dashboard") {
    const snapshot=dashboardSnapshot(state);
    h += executiveMetricsHTML(snapshot)+'<div class="dashboard-layout executive-layout">'+guidedJourneyHTML()+'<div class="dashboard-support executive-charts">'+executiveChartsHTML(snapshot)+'</div></div>'+
      '<div class="executive-bottom">'+advisorDashboardHTML()+'<details class="card journey-details" id="dashboardDetails"><summary>Scadenze e priorità operative</summary>'+dashboardPriorities()+'</details></div>'+
      '<p class="executive-note">Gli indicatori descrivono i dati registrati e gli esiti preliminari delle verifiche. Non attestano la conformità legale né la completezza dell’inventario.</p>';
  } else if (page === "systems" || page === "tasks") {
    h +=
      '<p class="muted">' +
      (page === "systems"
        ? "Elenca gli strumenti IA utilizzati, ad esempio ChatGPT per scrivere email o un software HR per analizzare CV."
        : "Pianifica le verifiche da svolgere, ad esempio controllare i dati inviati a ChatGPT o formare il personale.") +
      '</p><div class="card"><div class="toolbar"><input id="filter" placeholder="' +
      (page === "systems" ? "Es. ChatGPT" : "Es. Verifica privacy") +
      '" value="' +
      esc(filter) +
      '"><button id="add">'+(page==="systems"?"+ Nuovo sistema IA":"+ Nuova attività")+'</button></div><div id="table">' +
      table(page) +
      "</div></div>";
  } else if (page === "risk") {
    h += renderAssessment();
  } else {
    h +=
      '<div class="card"><h2>Dati del workspace</h2><p>I dati sono salvati esclusivamente in questo browser. Ad esempio, un registro creato su questo PC non compare automaticamente su un altro dispositivo. La cancellazione dei dati del browser può eliminare il lavoro. Non inserire dati sensibili.</p></div>';
  }
  $("content").innerHTML = h;
  document
    .querySelectorAll("[data-go]")
    .forEach((b) => (b.onclick = () => go(b.dataset.go)));
  if ($("advisorDashboardForm")) $("advisorDashboardForm").onsubmit=e=>{e.preventDefault();const q=e.target.elements.question.value.trim();if(q)openAdvisor(q);};
  document.querySelectorAll("[data-advisor-prompt]").forEach(b=>b.onclick=()=>openAdvisor(b.dataset.advisorPrompt));
  if ($("add")) {
    $("add").onclick = () => edit();
    $("filter").oninput = (e) => {
      filter = e.target.value;
      $("table").innerHTML = table(page);
      bindRows();
    };
    bindRows();
  }
  if (page === "dashboard") document.querySelectorAll("[data-assess]").forEach(button => { button.onclick = () => go("risk", button.dataset.assess); });
  if (page === "risk") bindAssessment();
}
function bindRows() {
  document.querySelectorAll("[data-assess]").forEach(button => {
    button.onclick = () => go("risk", button.dataset.assess);
  });
  if (managed && current.role === "viewer") {
    document.querySelectorAll("[data-edit], [data-delete]").forEach(button => { button.hidden = true; });
    return;
  }
  document
    .querySelectorAll("[data-edit]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          edit(state[page].find((x) => x.id === b.dataset.edit))),
    );
  document.querySelectorAll("[data-delete]").forEach(
    (b) =>
      (b.onclick = () => {
        if (confirm("Eliminare questo elemento?")) {
          const previous = state[page];
          state[page] = previous.filter((x) => x.id !== b.dataset.delete);
          if (!save()) {
            state[page] = previous;
            return;
          }
          render();
        }
      }),
  );
}
function edit(x) {
  const form = $("editForm");
  if (form._statusGuard) {
    form.removeEventListener("submit", form._statusGuard, true);
    delete form._statusGuard;
  }
  form.querySelector(".example-picker")?.remove();
  editing = x || null;
  $("formTitle").textContent = x ? "Modifica elemento" : "Nuovo elemento";
  const opts = (arr, val) =>
    arr
      .map(
        (a) =>
          "<option " +
          (a === val ? "selected" : "") +
          ' value="' +
          esc(a) +
          '">' +
          esc(a || "Seleziona stato") +
          "</option>",
      )
      .join("");
  $("fields").innerHTML =
    '<label>Nome<small class="field-help">' +
    (page === "systems"
      ? "Indica il nome dello strumento utilizzato."
      : "Descrivi una verifica concreta da completare.") +
    '</small><input name="name" placeholder="' +
    (page === "systems"
      ? "Es. ChatGPT"
      : "Es. Verificare informativa privacy") +
    '" required maxlength="150" value="' +
    esc(x?.name) +
    '"></label>' +
    (page === "systems"
      ? '<label>Finalità<small class="field-help">Spiega per quale attività viene utilizzata l’IA.</small><input name="purpose" placeholder="Es. Preparare bozze di email ai clienti" required value="' +
        esc(x?.purpose) +
        '"></label><label>Rischio preliminare<small class="field-help">Se non conosci il rischio, lascia Da valutare. Non è una classificazione legale.</small><select name="risk">' +
        opts(
          [
            "Da valutare",
            "Inaccettabile",
            "Alto",
            "Limitato",
            "Minimo o nullo",
          ],
          {
            "Potenzialmente alto": "Alto",
            "Trasparenza da verificare": "Limitato",
            Medio: "Limitato",
            Basso: "Minimo o nullo",
          }[x?.risk] || x?.risk,
        ) +
        "</select></label>"
      : '<label>Responsabile<input name="owner" maxlength="150" value="'+esc(x?.owner)+'"></label><label>Scadenza<small class="field-help">Scegli entro quando completare la verifica.</small><input type="date" name="date" required value="' +
        esc(x?.date) +
        '"></label><label>Stato<select name="status" required>' +
        opts(["", "Da fare", "In corso", "Completata"], x?.status || "") +
        "</select></label>");
  $("editor").showModal();
}
$("cancel").onclick = () => $("editor").close();
$("editForm").onsubmit = (e) => {
  e.preventDefault();
  if (!current.id || !["systems","tasks"].includes(page) || (managed && current.role === "viewer")) return;
  const x = Object.fromEntries(new FormData(e.target));
  x.name = String(x.name || "").trim();
  if (!x.name || (page === "systems" && !String(x.purpose || "").trim())) { alert("Completa nome e finalità richiesti."); return; }
  if (page === "systems") x.purpose = x.purpose.trim();
  x.id = editing?.id || crypto.randomUUID();
  const previous = state[page];
  state[page] = editing
    ? previous.map((y) => (y.id === x.id ? { ...y, ...x } : y))
    : [...previous, x];
  if (!save()) {
    state[page] = previous;
    return;
  }
  $("editor").close();
  render();
};
$("copilot").onclick = () => {
  go("advisor");
  $("chat").hidden = true;
};
$("closechat").onclick = () => ($("chat").hidden = true);
const extraTitles = {
  home: "Guida AI Act",
  training: "Formazione",
  docs: "Documenti",
  profile: "Organizzazione",
  consultations: "Interviste e survey",
  audit: "Registro attività",
};
Object.assign(titles, extraTitles, {
  systems: "Registro IA",
  tasks: "Piano d’azione",
  dashboard: "Dashboard",
  settings: "Dati e account",
});
let orgs;
try {
  orgs = JSON.parse(localStorage.getItem("aio-orgs-v2"));
} catch {}
const legacy = readLegacy();
if (!Array.isArray(orgs))
  orgs = legacy
    ? [{ id: "legacy", name: "Organizzazione importata", data: legacy }]
    : [
        {
          id: "or",
          name: "Orienta Srl · Demo",
          data: {
            systems: [
              {
                id: "demo1",
                name: "Gestionale HR",
                purpose: "Supporto alla gestione dei CV",
                risk: "Da valutare",
              },
            ],
            tasks: [
              {
                id: "demo2",
                name: "Verificare il trattamento dei CV",
                date: "2026-12-15",
                status: "Da fare",
              },
            ],
          },
        },
        {
          id: "co",
          name: "Comune di Valleverde · Demo",
          data: { systems: [], tasks: [] },
        },
      ];
let current = { id: "", name: "", data: { systems: [], tasks: [], consultations: [] } };
for (const org of orgs) prepareWorkspace(org);
state = current.data;
for (const org of orgs) {
  for (const item of org.data.systems || []) {
    item.risk =
      {
        Medio: "Limitato",
        Basso: "Minimo o nullo",
        "Potenzialmente alto": "Alto",
        "Trasparenza da verificare": "Limitato",
      }[item.risk] || item.risk;
  }
}
const persist = () => {
  if (managed) {
    dirty = true;
    updateAccountStatus();
    return;
  }
  localStorage.setItem("aio-orgs-v2", JSON.stringify(orgs));
  // The selected organization is intentionally not restored on startup.
  try { localStorage.setItem("aio-current", current.id); } catch {}
};
function syncOrg() {
  resetAdvisorContext();
  $("orgSelect").innerHTML =
    '<option value="">Seleziona organizzazione</option>' + orgs
      .map(
        (o) => '<option value="' + esc(o.id) + '">' + esc(o.displayName || o.name) + "</option>",
      )
      .join("") +
    (managed ? "" : '<option value="new">Nuova organizzazione</option>');
  $("orgSelect").value = current.id;
  $("orgHeader").textContent = current.displayName || current.name || "Nessuna organizzazione selezionata";
  $("orgHeader").closest(".header-workspace")?.classList.toggle("is-empty", !current.id);
  if ($("orgHeaderLabel")) $("orgHeaderLabel").textContent = current.id ? "ORGANIZZAZIONE ATTIVA" : "SPAZIO DI LAVORO";
  renderOrgPicker();
}
function renderOrgPicker() {
  const select = $("orgSelect");
  let picker = $("orgPicker");
  if (!picker) {
    picker = document.createElement("div");
    picker.id = "orgPicker";
    picker.className = "org-picker";
    select.after(picker);
    select.hidden = true;
    document.addEventListener("click", (event) => {
      if (!picker.contains(event.target) && !event.target.closest?.("#chooseWorkspace, #journeyChoose")) closePicker();
    });
    picker.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { closePicker(); picker.querySelector(".org-picker-trigger")?.focus(); }
    });
  }
  function closePicker() {
    const menu = picker.querySelector(".org-picker-menu");
    const trigger = picker.querySelector(".org-picker-trigger");
    if (menu && trigger) toggleFloatingMenu(menu, trigger, false);
  }
  const initials = name => String(name || "Organizzazione").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase();
  if (floatingMenu && picker.contains(floatingMenu.menu)) closeFloatingMenu();
  picker.innerHTML = '<button type="button" class="org-picker-trigger" aria-expanded="false" aria-controls="orgPickerMenu"><span class="org-avatar">'+esc(current.id ? initials(current.displayName || current.name) : "＋")+'</span><span class="org-picker-copy"><small>'+(current.id ? 'ATTIVA' : 'SCEGLI PER INIZIARE')+'</small><strong>'+esc(current.displayName || current.name || "Seleziona organizzazione")+'</strong></span></button><div class="org-picker-menu" id="orgPickerMenu" hidden><div class="org-menu-title">Le tue organizzazioni</div><div class="org-menu-items">'+orgs.map(o=>'<button type="button" class="org-option'+(o.id===current.id?' selected':'')+'" data-org="'+esc(o.id)+'" '+(o.id===current.id?'aria-current="true"':'')+'><span class="org-avatar">'+esc(initials(o.displayName || o.name))+'</span><span class="org-option-name">'+esc(o.displayName || o.name)+'</span>'+(o.id===current.id?'<span class="org-check" aria-hidden="true">✓</span>':'')+'</button>').join("")+'</div>'+(!managed?'<button type="button" class="org-add" data-org="new"><span aria-hidden="true">＋</span> Nuova organizzazione</button>':'')+'</div>';
  const trigger = picker.querySelector(".org-picker-trigger");
  const menu = picker.querySelector(".org-picker-menu");
  trigger.onclick = () => toggleFloatingMenu(menu, trigger, menu.hidden);
  picker.querySelectorAll("[data-org]").forEach(button => button.onclick = () => {
    closePicker();
    select.value = button.dataset.org;
    select.dispatchEvent(new Event("change", {bubbles:true}));
  });
}
$("orgSelect").onchange = () => {
  if (!$("orgSelect").value) return;
  if (managed) {
    switchManaged($("orgSelect").value, page === "settings" ? "dashboard" : page);
    return;
  }
  if ($("orgSelect").value === "new") {
    syncOrg();
    $("orgForm").reset();
    $("orgDialog").showModal();
    return;
  } else {
    const next = orgs.find((o) => o.id === $("orgSelect").value);
    if (!next) { syncOrg(); return; }
    current = next;
    prepareWorkspace(current);
  }
  state = current.data;
  $("messages").innerHTML =
    '<div class="bubble">Workspace cambiato. Come posso aiutarti?</div>';
  syncOrg();
  go(page === "settings" ? "dashboard" : page);
};
$("orgClose").onclick = $("orgCancel").onclick = () => $("orgDialog").close();
$("orgForm").onsubmit = (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  f.name = f.name.trim();
  if (!f.name) {
    e.target.elements.name.setCustomValidity(
      "Inserisci una denominazione valida",
    );
    e.target.elements.name.reportValidity();
    return;
  }
  const previous = current;
  current = { ...f, id: crypto.randomUUID(), data: { systems: [], tasks: [] } };
  prepareWorkspace(current);
  orgs.push(current);
  state = current.data;
  if (!save()) {
    orgs.pop(); current = previous; state = previous.data; syncOrg(); return;
  }
  syncOrg();
  $("messages").innerHTML =
    '<div class="bubble">Organizzazione creata. Come posso aiutarti?</div>';
  $("orgDialog").close();
  go("profile");
};
$("orgForm").elements.name.oninput = (e) => e.target.setCustomValidity("");
const orgProfileFields = [["displayName","Nome visualizzato"],["vat","Partita IVA"],["fiscalCode","Codice fiscale"],["legalForm","Forma giuridica"],["ateco","Codice ATECO"],["rea","Numero REA"],["registrationDate","Data iscrizione"],["incorporationDate","Data costituzione"],["address","Indirizzo sede"],["postalCode","CAP"],["city","Città"],["province","Provincia"],["country","Paese"],["phone","Telefono"],["email","Email aziendale"],["pec","PEC"]];
function organizationIdentityHTML(org) {
  const logo = validLogoData(org.logoData) ? '<img alt="Logo organizzazione" src="'+esc(org.logoData)+'">' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M6 21V4h12v17M10 21v-4h4v4M9 8h1m4 0h1m-6 4h1m4 0h1"/></svg>';
  return '<div class="org-identity-panel"><h3>Identità dell’organizzazione</h3><div class="org-logo-row"><span class="org-logo-preview" id="orgLogoPreview">'+logo+'</span><div><span class="org-logo-label">Logo aziendale</span><div class="org-logo-controls"><button type="button" class="org-logo-upload" id="orgLogoChoose" aria-describedby="orgLogoHelp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><span id="orgLogoChooseText">'+(validLogoData(org.logoData)?'Sostituisci logo':'Carica logo')+'</span></button><span id="orgLogoFilename" class="org-logo-filename" role="status">'+(validLogoData(org.logoData)?'Logo caricato':'Nessun logo caricato')+'</span></div><input type="file" name="logo" accept="image/png,image/jpeg,image/webp" hidden aria-label="Logo aziendale"><small class="muted" id="orgLogoHelp">PNG, JPG o WEBP · massimo 2 MB</small><p id="orgLogoNotice" role="status"></p><button type="button" id="orgLogoRemove" class="secondary" '+(validLogoData(org.logoData)?'':'hidden')+'>Rimuovi logo</button></div></div><div class="org-identity-grid">'+orgProfileFields.map(([key,label])=>'<label>'+label+'<input name="'+key+'" maxlength="250" '+(key==="email"||key==="pec"?'type="email"':key==="phone"?'type="tel"':'type="text"')+' value="'+esc(org[key])+'"></label>').join("")+'</div></div>';
}

function renderExtra() {
  let h = "<h1>" + titles[page] + "</h1>";
  if (page === "home") {
    h +=
      '<p class="muted">' +
      esc(current.name) +
      '</p><div class="card"><h2>Da quale uso dell’IA vuoi partire?</h2><p>Descrivimi un’attività in cui usate l’intelligenza artificiale. Usa il registro per creare una scheda e il piano per annotare le verifiche necessarie.</p><div class="cards"><button data-start="census">Censisci un uso dell’IA<br>Parti da uno strumento e da un’attività.</button><button data-start="hr">Gestionale HR<br>Valuta l’uso dell’IA sui CV.</button><button data-start="plan">Rivedi il piano<br>Controlla le azioni aperte.</button></div><p class="muted">Domande sul regolamento, sui rischi e sugli obblighi. La guida locale usa contenuti curati, non un modello generativo.</p><div class="guide-suggestions"><button type="button" class="secondary" data-guide-question="Cos’è l’AI Act?">Cos’è l’AI Act?</button><button type="button" class="secondary" data-guide-question="Qual è il mio ruolo?">Qual è il mio ruolo?</button><button type="button" class="secondary" data-guide-question="Quali sono i sistemi ad alto rischio?">Alto rischio</button><button type="button" class="secondary" data-guide-question="Come organizzo la formazione?">Formazione</button></div><form id="homechat"><input name="message" maxlength="1500" aria-label="Domanda per il Copilota" placeholder="Es. Usiamo IA per rispondere ai clienti" required style="width:75%"><button>Invia</button></form></div>';
  } else if (page === "profile") {
    h +=
      '<div class="card"><h2>Profilo e visura</h2><p class="muted">Identifica l’organizzazione e il referente per la gestione della compliance IA.</p><form id="profileform"><label>Ragione sociale<input name="name" placeholder="Es. Rossi Srl" required value="' +
      esc(current.name) +
      '"></label>' + (current.tax ? '<label>Identificativo precedente<input name="tax" value="'+esc(current.tax)+'"></label>' : "") + '<label>Settore<input name="sector" placeholder="Es. Commercio al dettaglio" value="' +
      esc(current.sector) +
      '"></label><label>Referente<input name="contact" placeholder="Es. Mario Rossi, responsabile IT" value="' +
      esc(current.contact) +
      '"></label>' + organizationIdentityHTML(current) + '<div class="visura-panel"><h3>Visura camerale</h3><p class="muted">Allega la visura: AIO ACT leggerà il PDF direttamente nel browser, estrarrà i dati aziendali e compilerà i campi disponibili. Controlla sempre i valori prima di salvare.</p><label class="dropzone" id="visuraDrop"><span class="upload-symbol">↑</span><strong>Seleziona o trascina il PDF</strong><span>PDF · massimo 2 MB</span><input type="file" name="visura" accept="application/pdf,.pdf"></label><p id="visuraStatus" role="status">' +
      esc(current.visura || "Nessun documento allegato") +
      '</p><p id="visuraAnalysisStatus" class="muted" role="status"></p><div id="visuraExtractedPanel" class="visura-extracted" hidden><strong>Dati individuati nella visura</strong><p id="visuraExtractedSummary" class="muted"></p><button type="button" class="secondary" id="visuraApplyAll">Sostituisci i campi con i dati estratti</button><small>I campi già compilati non vengono sovrascritti automaticamente. Puoi applicare tutti i valori con questo pulsante.</small></div><div class="visura-actions"><button type="button" class="secondary" id="visuraOpen" ' +
      (current.visuraData || (managed && current.visura) ? "" : "hidden") +
      '>Apri PDF</button><button type="button" class="secondary" id="visuraRemove" ' +
      (current.visura ? "" : "hidden") +
      ">Rimuovi</button></div></div><button>Salva profilo</button></form></div>";
  } else if (page === "consultations") {
    h += consultationsHTML();
  } else {
    const labels = ["Corso", "Destinatari", "Stato"];
    const examples = ["Es. Corso uso responsabile IA", "Es. Team commerciale"];
    const descriptions = "Pianifica e registra la formazione del personale sull’uso consapevole dell’IA.";
    let items = state[page] || [];
    h +=
      '<div class="card"><p class="muted">' +
      descriptions +
      '</p><form id="extraform"><div class="toolbar"><label>' +
      labels[0] +
      '<input name="name" placeholder="' +
      examples[0] +
      '" required></label><label>' +
      labels[1] +
      '<input name="note" placeholder="' +
      examples[1] +
      '" required></label><label>Stato<select name="status" required><option value="">Seleziona stato</option><option>Da fare</option><option>In corso</option><option>Completato</option></select></label><button id="trainingSubmit">+ Aggiungi</button><button type="button" class="secondary" id="cancelTraining" hidden>Annulla</button></div></form><div class="scroll"><table><thead><tr>' +
      labels.map((l) => "<th>" + l + "</th>").join("") +
      "<th>Azioni</th></tr></thead><tbody>" +
      items
        .map(
          (x, i) =>
            "<tr><td>" +
            esc(x.name) +
            "</td><td>" +
            esc(x.note) +
            "</td><td>" +
            esc(x.status) +
            '</td><td><button class="secondary" data-training-edit="' + i + '">Modifica</button> <button class="secondary" data-remove="' +
            i +
            '">Elimina</button></td></tr>',
        )
        .join("") +
      "</tbody></table></div></div>";
  }
  $("content").innerHTML = h;
  if (page === "consultations") bindConsultations();
  if ($("extraform")) {
    const trainingForm = $("extraform");
    let trainingIndex = null;
    document.querySelectorAll("[data-training-edit]").forEach(button => button.onclick = () => {
      if (managed && current.role === "viewer") return;
      trainingIndex = Number(button.dataset.trainingEdit);
      const record = state.training[trainingIndex];
      if (!record) return;
      for (const key of ["name","note","status"]) trainingForm.elements[key].value = record[key] ?? "";
      trainingForm.elements.status.dispatchEvent(new Event("input", {bubbles:true}));
      $("trainingSubmit").textContent = "Salva modifica";
      $("cancelTraining").hidden = false;
      trainingForm.elements.name.focus();
    });
    $("cancelTraining").onclick = () => render();
    $("extraform").onsubmit = (e) => {
      e.preventDefault();
      if (managed && current.role === "viewer") return;
      const previous = state[page] || [];
      const value = Object.fromEntries(new FormData(e.target));
      value.name = value.name.trim(); value.note = value.note.trim();
      if (!value.name || !value.note || !trainingOptions.some(option => option[0] === value.status)) { alert("Completa corso, destinatari e stato."); return; }
      state[page] = trainingIndex === null ? [...previous, value] : previous.map((row,index) => index === trainingIndex ? {...row,...value} : row);
      if (!save()) {
        state[page] = previous;
        return;
      }
      render();
    };
    document.querySelectorAll("[data-remove]").forEach(
      (b) =>
        (b.onclick = () => {
          if (managed && current.role === "viewer") return;
          if (!confirm("Eliminare questo elemento?")) return;
          const previous = state[page];
          state[page] = previous.filter(
            (_, i) => i !== Number(b.dataset.remove),
          );
          if (!save()) {
            state[page] = previous;
            return;
          }
          render();
        }),
    );
  }
  if ($("profileform")) {
    const form = $("profileform"),
      target = current,
      drop = $("visuraDrop"),
      status = $("visuraStatus");
    let pending = null,
      removed = false, pendingLogo = undefined, logoSequence = 0, logoReading = false, analysisSequence = 0, extractedVisura = null, analysisBusy = false;
    const logoNotice = $("orgLogoNotice");
    const logoPreview = $("orgLogoPreview");
    const logoChooseText = $("orgLogoChooseText");
    const logoFilename = $("orgLogoFilename");
    $("orgLogoChoose").onclick = () => {
      if(managed && current.role==="viewer")return;
      form.elements.logo.click();
    };
    form.elements.logo.onchange = async event => {
      const file = event.target.files[0]; if(!file)return;
      event.target.value="";
      const sequence=++logoSequence;logoReading=true;
      try {
        if(file.size>2*1024*1024 || !["image/png","image/jpeg","image/webp"].includes(file.type))throw new Error("Seleziona un’immagine PNG, JPG o WEBP di massimo 2 MB.");
        const value=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
        if(sequence!==logoSequence || !form.isConnected)return;
        if(!validLogoData(value))throw new Error("Formato del logo non valido.");
        pendingLogo=value;logoPreview.innerHTML='<img alt="Anteprima logo" src="'+esc(value)+'">';$("orgLogoRemove").hidden=false;logoChooseText.textContent="Sostituisci logo";logoFilename.textContent=file.name;logoNotice.textContent="Logo pronto: salva il profilo per confermare.";
      }catch(error){if(sequence===logoSequence && form.isConnected)logoNotice.textContent=error.message||"Impossibile leggere il logo.";}
      finally{if(sequence===logoSequence)logoReading=false;}
    };
    $("orgLogoRemove").onclick=()=>{
      if(managed && current.role==="viewer")return;
      logoSequence++;logoReading=false;pendingLogo=null;form.elements.logo.value="";logoPreview.textContent="—";$("orgLogoRemove").hidden=true;logoChooseText.textContent="Carica logo";logoFilename.textContent="Nessun logo caricato";logoNotice.textContent="Logo da rimuovere al salvataggio.";
    };
    const analysisStatus = $("visuraAnalysisStatus");
    const extractedPanel = $("visuraExtractedPanel");
    const extractedSummary = $("visuraExtractedSummary");
    const profileKeys = ["name", "displayName", "vat", "fiscalCode", "legalForm", "ateco", "rea", "registrationDate", "incorporationDate", "address", "postalCode", "city", "province", "country", "email", "pec"];
    function applyExtractedValues(overwrite = false) {
      if (!extractedVisura?.values) return;
      let applied = 0, skipped = 0, missing = [];
      const entries = Object.entries(extractedVisura.values);
      // The registry's legal denomination is shown in both the main company-name
      // field and the profile identity field. Keep the two values synchronized.
      if (extractedVisura.values.name && !extractedVisura.values.displayName) {
        entries.push(["displayName", extractedVisura.values.name]);
      }
      for (const [key, value] of entries) {
        if (!profileKeys.includes(key) || typeof value !== "string" || !value.trim()) continue;
        const input = form.elements.namedItem(key);
        if (!input || !("value" in input)) { missing.push(key); continue; }
        const nextValue = value.trim();
        const currentValue = String(input.value || "").trim();
        if (overwrite || !currentValue) { input.value = nextValue; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); applied++; }
        else if (currentValue !== nextValue) skipped++;
      }
      const details = [];
      if (skipped) details.push(skipped + " campi già compilati lasciati invariati");
      if (missing.length) details.push("campi non presenti nel modulo: " + missing.join(", "));
      analysisStatus.textContent = applied + " campi compilati automaticamente" + (details.length ? " · " + details.join(" · ") : "") + ". Controlla i valori e salva il profilo.";
    }
    $("visuraApplyAll").onclick = () => applyExtractedValues(true);
    async function choose(file) {
      if (!file) return;
      const sequence = ++analysisSequence;
      analysisBusy = false;
      pending = null;
      analysisStatus.textContent = "Verifica del documento…";
      extractedPanel.hidden = true;
      extractedVisura = null;
      const header = await file.slice(0, 5).text();
      if (!form.isConnected || sequence !== analysisSequence) return;
      if (!/\.pdf$/i.test(file.name) || header !== "%PDF-" || file.size > 2 * 1024 * 1024) {
        pending = null;
        analysisStatus.textContent = "Seleziona un PDF valido non superiore a 2 MB.";
        return;
      }
      pending = file;
      removed = false;
      delete target.visuraExtraction;
      status.textContent = file.name + " · " + Math.ceil(file.size / 1024) + " KB · da salvare";
      $("visuraRemove").hidden = false;
      analysisBusy = true;
      try {
        const result = await readVisuraPdf(file, message => {
          if (sequence === analysisSequence && form.isConnected) analysisStatus.textContent = message;
        });
        if (sequence !== analysisSequence || !form.isConnected) return;
        analysisBusy = false;
        extractedVisura = result;
        target.visuraExtraction = { status: "unverified", extractedAt: result.extractedAt, method: result.method, pages: result.pages, values: result.values };
        extractedPanel.hidden = false;
        extractedSummary.textContent = Object.entries(result.values).map(([key, value]) => key + ": " + value).join(" · ");
        applyExtractedValues(false);
        analysisStatus.textContent += " Estrazione completata: " + Object.keys(result.values).length + " informazioni individuate. " + (result.warning ? result.warning + " " : "") + "Verifica prima di salvare.";
      } catch (error) {
        if (sequence === analysisSequence) analysisBusy = false;
        if (sequence === analysisSequence && form.isConnected) analysisStatus.textContent = (error.message || "Impossibile analizzare la visura.") + " Il PDF può comunque essere conservato.";
      }
    }
    form.elements.visura.onchange = (e) => choose(e.target.files[0]);
    drop.ondragover = (e) => {
      e.preventDefault();
      drop.classList.add("dragging");
    };
    drop.ondragleave = () => drop.classList.remove("dragging");
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove("dragging");
      choose(e.dataTransfer.files[0]);
    };
    $("visuraRemove").onclick = () => {
      analysisSequence++;
      analysisBusy = false;
      pending = null;
      extractedVisura = null;
      delete target.visuraExtraction;
      extractedPanel.hidden = true;
      analysisStatus.textContent = "";
      removed = true;
      form.elements.visura.value = "";
      status.textContent = "Documento da rimuovere al salvataggio";
      $("visuraOpen").hidden = true;
      $("visuraRemove").hidden = true;
    };
    $("visuraOpen").onclick = () => {
      const a = document.createElement("a");
      a.href =
        target.visuraData ||
        (managed ? "api/orgs/" + target.id + "/document" : "");
      a.download = target.visura;
      a.click();
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (current !== target || (managed && current.role === "viewer")) return;
      if (analysisBusy) {analysisStatus.textContent="Attendi il completamento dell’analisi della visura prima di salvare.";return;}
      if (logoReading) {logoNotice.textContent="Attendi la lettura del logo prima di salvare.";return;}
      if (!form.elements.name.value.trim()) { alert("Inserisci una denominazione valida."); return; }
      let f = new FormData(form),
        backup = { ...target };
      try {
        if (pending) {
          const file = pending;
          target.visuraData = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          target.visura = file.name;
          if (extractedVisura) target.visuraExtraction = { status: "unverified", extractedAt: extractedVisura.extractedAt, method: extractedVisura.method, pages: extractedVisura.pages, values: extractedVisura.values };
        } else if (removed) {
          delete target.visura;
          delete target.visuraData;
          delete target.visuraExtraction;
        }
        if(current !== target || !form.isConnected)throw new Error("Organizzazione cambiata durante il salvataggio.");
        if(pendingLogo===null)delete target.logoData;
        else if(pendingLogo!==undefined)target.logoData=pendingLogo;
        for (let k of ["name", "tax", "sector", "contact", ...orgProfileFields.map(field=>field[0])])
          if (f.has(k)) target[k] = String(f.get(k) || "").trim();
        persist();
        syncOrg();
        render();
      } catch (err) {
        for (const k of Object.keys(target)) delete target[k];
        Object.assign(target, backup);
        status.textContent =
          "Salvataggio non riuscito. Verifica il documento e riprova.";
      }
    };
  }
  document.querySelectorAll("[data-start]").forEach(
    (b) =>
      (b.onclick = () => {
        if (b.dataset.start === "plan") {
          go("tasks");
          return;
        }
        go("systems");
        edit();
        if (b.dataset.start === "hr")
          $("editForm").elements.name.value = "Gestionale HR";
        $("chat").hidden = false;
      }),
  );
  document.querySelectorAll("#content [data-guide-question]").forEach(button => button.onclick = () => askGuide(button.dataset.guideQuestion));
  if ($("homechat"))
    $("homechat").onsubmit = (e) => {
      e.preventDefault();
      const question = new FormData(e.target).get("message");
      if (guideBusy) return;
      e.target.reset();
      askGuide(question);
    };
}
syncOrg();

const exampleSets = {
  systems: [
    ["ChatGPT", "Preparare bozze di email ai clienti", "Da valutare"],
    ["Microsoft Copilot", "Riassumere documenti e riunioni", "Da valutare"],
    ["Gestionale HR", "Supportare la selezione dei CV", "Alto"],
    ["Chatbot clienti", "Rispondere alle richieste dei clienti", "Limitato"],
  ],
  tasks: [
    ["Verificare informativa privacy", "Da fare"],
    ["Formare il personale sull’IA", "Da fare"],
    ["Verificare supervisione umana", "Da fare"],
  ],
  training: [
    ["Corso uso responsabile IA", "Tutto il personale"],
    ["Formazione privacy e IA", "Team HR"],
  ],
  docs: [
    ["Policy aziendale IA", "Bozza da approvare"],
    ["Registro dei sistemi IA", "Revisione periodica"],
  ],
  interviews: [
    ["Intervista responsabile HR", "Verificare uso IA nei CV"],
    ["Intervista responsabile IT", "Identificare strumenti IA in uso"],
  ],
  survey: [
    ["Questionario uso IA", "Tutto il personale"],
    ["Indagine competenze IA", "Team amministrativo"],
  ],
  profile: [
    ["Rossi Srl", "Commercio al dettaglio", "Mario Rossi"],
    ["Studio Demo", "Servizi professionali", "Referente IT"],
  ],
  neworg: [
    ["Rossi Srl", "Azienda privata", "Commercio al dettaglio"],
    ["Comune Demo", "Pubblica amministrazione", "Servizi pubblici"],
  ],
};
function attachProfileExamples(form) {
  const box = document.createElement("div");
  box.className = "example-picker profile-example-picker";
  const heading = document.createElement("div");
  heading.className = "profile-example-heading";
  heading.innerHTML = '<span class="profile-example-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21h16M6 21V4h12v17M10 21v-4h4v4M9 8h1m4 0h1m-6 4h1m4 0h1"/></svg></span><div><strong>Parti da un esempio</strong><small>Facoltativo · dati dimostrativi</small></div>';
  const wrap = document.createElement("div");
  wrap.className = "risk-picker profile-example-control";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "risk-trigger profile-example-trigger";
  trigger.innerHTML = '<span>Scegli un esempio (facoltativo)</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "profileExampleOptions");
  const menu = document.createElement("div");
  menu.className = "risk-options profile-example-options";
  menu.id = "profileExampleOptions";
  menu.hidden = true;
  const note = document.createElement("small");
  note.className = "profile-example-note";
  note.textContent = "Scegli un esempio per compilare ragione sociale, settore e referente. Puoi modificarli prima di salvare.";
  const notice = document.createElement("p");
  notice.className = "profile-example-notice";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  function toggle(open) {
    toggleFloatingMenu(menu, trigger, open);
  }
  exampleSets.profile.forEach(row => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "risk-choice profile-example-choice";
    const title = document.createElement("strong");
    title.textContent = row[0];
    const sector = document.createElement("span");
    sector.className = "profile-example-sector";
    sector.textContent = row[1];
    const detail = document.createElement("small");
    detail.textContent = "Referente: " + row[2];
    button.append(title, sector, detail);
    button.onclick = () => {
      if (managed && current.role === "viewer") return;
      ["name","sector","contact"].forEach((key, index) => {
        if (!form.elements[key]) return;
        form.elements[key].value = row[index];
        form.elements[key].dispatchEvent(new Event("input", {bubbles:true}));
      });
      notice.textContent = "Esempio inserito: " + row[0] + ". Nessun dato salvato automaticamente.";
      notice.hidden = false;
      toggle(false);
      trigger.focus();
    };
    menu.append(button);
  });
  trigger.onclick = () => toggle(menu.hidden);
  wrap.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      toggle(false);
      trigger.focus();
    }
  });
  wrap.addEventListener("focusout", event => {
    if (!wrap.contains(event.relatedTarget)) toggle(false);
  });
  if (managed && current.role === "viewer") wrap.inert = true;
  wrap.append(trigger, menu);
  box.append(heading, wrap, note, notice);
  form.prepend(box);
}

function attachExamples(form, key) {
  if (!form || form.querySelector(".example-picker") || !exampleSets[key])
    return;
  if (key === "profile") { attachProfileExamples(form); return; }
  const box = document.createElement("div");
  box.className = "example-picker";
  const label = document.createElement("label");
  label.textContent = "Parti da un esempio";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Seleziona un esempio");
  select.add(new Option("Scegli un esempio (facoltativo)", ""));
  exampleSets[key].forEach((row, i) =>
    select.add(new Option(row[0], String(i))),
  );
  const note = document.createElement("small");
  note.textContent =
    "Seleziona un esempio per compilare i campi. Puoi modificarli prima di salvare.";
  label.append(select);
  box.append(label, note);
  form.prepend(box);
  select.onchange = () => {
    if (select.value === "") return;
    const row = exampleSets[key][Number(select.value)];
    const keys = {
      systems: ["name", "purpose", "risk"],
      tasks: ["name"],
      profile: ["name", "sector", "contact"],
      neworg: ["name", "kind", "sector"],
    }[key] || ["name", "note"];
    keys.forEach((k, i) => {
      if (form.elements[k]) {
        form.elements[k].value = row[i];
        form.elements[k].dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    select.value = "";
  };
}
const riskGuide =
  '<div class="risk-guide"><h3>Guida ai livelli di rischio</h3><p class="muted">Scala divulgativa dei rischi dell’AI Act. Gli obblighi di trasparenza possono applicarsi indipendentemente dal livello.</p><div class="scroll"><table><thead><tr><th>Livello</th><th>Significato ed esempio</th><th>Prossimo passo</th></tr></thead><tbody><tr><td><span class="risk-tag unacceptable">Inaccettabile</span></td><td>Possibile pratica vietata, es. social scoring nelle condizioni previste dalla legge.</td><td>Sospendere l’uso e verificare divieti ed eccezioni.</td></tr><tr><td><span class="risk-tag high">Alto</span></td><td>Possibile impatto rilevante sui diritti, es. valutazione dei candidati tramite IA.</td><td>Verificare classificazione, requisiti e supervisione umana.</td></tr><tr><td><span class="risk-tag medium">Limitato</span></td><td>Rischio operativo o di trasparenza, es. chatbot per clienti.</td><td>Verificare informativa, privacy e controlli.</td></tr><tr><td><span class="risk-tag low">Minimo o nullo</span></td><td>Impatto contenuto, es. bozze di testi non sensibili con revisione umana.</td><td>Applicare buone pratiche e monitorare.</td></tr></tbody></table></div><small class="field-help">La classificazione dipende dalla finalità, dal contesto e dalle condizioni previste dall’AI Act. In caso di dubbio seleziona Da valutare.</small></div>';
const guidedEdit = edit;
edit = function (x) {
  guidedEdit(x);
  attachExamples($("editForm"), page);
  if (page === "systems") {
    const native = $("editForm").elements.risk;
    const wrap = document.createElement("div");
    wrap.className = "risk-picker";
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "risk-trigger";
    trigger.setAttribute("aria-expanded", "false");
    const menu = document.createElement("div");
    menu.className = "risk-options";
    menu.hidden = true;
    const descriptions = {
      "Da valutare": "Non hai ancora informazioni sufficienti.",
      Inaccettabile:
        "Possibile pratica vietata, ad esempio social scoring nelle condizioni vietate. Verificare prima di usare.",
      Alto: "Possibile impatto significativo sui diritti, ad esempio valutazione dei CV. Verificare i requisiti.",
      Limitato:
        "Possibili rischi operativi o di trasparenza, ad esempio chatbot clienti.",
      "Minimo o nullo":
        "Impatto contenuto, ad esempio bozze di testi non sensibili con revisione umana.",
    };
    const classes = {
      Inaccettabile: "unacceptable",
      Alto: "high",
      Limitato: "medium",
      "Minimo o nullo": "low",
    };
    function refresh() {
      trigger.textContent = (native.value || "Seleziona stato") + " ▾";
      trigger.className = "risk-trigger " + (classes[native.value] || "");
    }
    function toggle(open) {
      toggleFloatingMenu(menu, trigger, open);
    }
    Object.entries(descriptions).forEach(([value, desc]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "risk-choice";
      const tag = document.createElement("span");
      tag.className = "risk-tag " + (classes[value] || "");
      tag.textContent = value;
      const detail = document.createElement("small");
      detail.textContent = desc;
      btn.append(tag, detail);
      btn.onclick = () => {
        native.value = value;
        refresh();
        toggle(false);
        trigger.focus();
      };
      menu.append(btn);
    });
    native.hidden = true;
    native.after(wrap);
    if (native.name === "status") {
      native.required = false;
      formStatusGuard(native, trigger, menu);
    }
    wrap.append(trigger, menu);
    trigger.onclick = () => toggle(menu.hidden);
    wrap.onkeydown = (e) => {
      if (e.key === "Escape" && !menu.hidden) {
        e.preventDefault();
        e.stopPropagation();
        toggle(false);
        trigger.focus();
      }
    };
    native.addEventListener("input", refresh);
    refresh();
  }
};
function formStatusGuard(native, trigger, menu) {
  const form = native.form;
  const old = form._statusGuard;
  if (old) form.removeEventListener("submit", old, true);
  const guard = (e) => {
    if (!native.value) {
      e.preventDefault();
      e.stopImmediatePropagation();
      trigger.setAttribute("aria-invalid", "true");
      toggleFloatingMenu(menu, trigger, true);
      trigger.focus();
    }
  };
  form._statusGuard = guard;
  form.addEventListener("submit", guard, true);
  menu.addEventListener("click", () => {
    if (native.value) trigger.removeAttribute("aria-invalid");
  });
}
const taskOptions = [
    [
      "Da fare",
      "medium",
      "Attività non ancora iniziata. Es. verificare l’informativa privacy prima di utilizzare un nuovo strumento IA.",
    ],
    [
      "In corso",
      "progress-status",
      "Attività avviata ma non ancora conclusa. Es. formazione del personale iniziata, con alcune sessioni ancora da svolgere.",
    ],
    [
      "Completata",
      "low",
      "Attività conclusa e risultato verificato. Es. informativa aggiornata e approvata dal referente.",
    ],
];
const trainingOptions = [
      [
        "Da fare",
        "medium",
        "Formazione da organizzare o non ancora iniziata: definire argomenti, destinatari, docente e calendario. Es. pianificare un corso sull’uso sicuro dell’IA.",
      ],
      [
        "In corso",
        "progress-status",
        "Formazione avviata: lezioni, esercitazioni o verifiche di apprendimento ancora in svolgimento. Es. due moduli completati su quattro.",
      ],
      [
        "Completato",
        "low",
        "Percorso formativo concluso per i destinatari previsti: verificare partecipazione, eventuali test e registrare le evidenze disponibili. Es. corso terminato e presenze registrate.",
      ],
];

const consultationOptions = [
  ["Da fare", "medium", "Intervista o survey da pianificare: definire destinatari, domande e modalità di raccolta."],
  ["In corso", "progress-status", "Rilevazione avviata: interviste, risposte o analisi dei risultati ancora in corso."],
  ["Completato", "low", "Rilevazione conclusa: risultati raccolti e verificati, con eventuali azioni da riportare nel piano."],
];

function attachStatusPicker(native, options, training = false) {
  const wrap = document.createElement("div");
  wrap.className = "risk-picker" + (training ? " training-status" : "");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "risk-trigger";
  trigger.setAttribute("aria-expanded", "false");
  const menu = document.createElement("div");
  menu.className = "risk-options";
  menu.hidden = true;
  function refresh() {
    trigger.textContent = (native.value || "Seleziona stato") + " ▾";
    trigger.className =
      "risk-trigger " + (options.find((o) => o[0] === native.value)?.[1] || "");
  }
  function toggle(open) {
    toggleFloatingMenu(menu, trigger, open);
  }
  for (const [value, cls, desc] of options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "risk-choice";
    const tag = document.createElement("span");
    tag.className = "risk-tag " + cls;
    tag.textContent = value;
    const detail = document.createElement("small");
    detail.textContent = desc;
    btn.append(tag, detail);
    btn.onclick = () => {
      native.value = value;
      refresh();
      toggle(false);
      trigger.focus();
    };
    menu.append(btn);
  }
  native.hidden = true;
  native.after(wrap);
  if (native.name === "status") {
    native.required = false;
    formStatusGuard(native, trigger, menu);
  }
  wrap.append(trigger, menu);
  trigger.onclick = () => toggle(menu.hidden);
  wrap.onkeydown = (e) => {
    if (e.key === "Escape" && !menu.hidden) {
      e.preventDefault();
      e.stopPropagation();
      toggle(false);
      trigger.focus();
    }
  };
  native.addEventListener("input", refresh);
  refresh();
}

const riskGuidedEdit = edit;
edit = function(x) {
  riskGuidedEdit(x);
  if (page === "tasks") attachStatusPicker($("editForm").elements.status, taskOptions);
};

function attachConsultationTypePicker(native) {
  const options = [
    ["interviews", "Intervista", "Confronto diretto con una persona o un reparto per approfondire gli usi dell’IA.", '<path d="M21 11a8 8 0 0 1-8 8H8l-5 3V11a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/><path d="M8 10h8m-8 4h5"/>'],
    ["survey", "Survey", "Questionario per raccogliere informazioni e risposte da più persone in modo strutturato.", '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 10 1.5 1.5L12 9m2 2h2m-8 4 1.5 1.5L12 14m2 2h2"/>']
  ];
  const svg = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+path+'</svg>';
  const wrap = document.createElement("div");
  wrap.className = "risk-picker training-status consultation-type-picker";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "risk-trigger consultation-type-trigger";
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "consultationTypeOptions");
  const menu = document.createElement("div");
  menu.className = "risk-options consultation-type-options";
  menu.id = "consultationTypeOptions";
  menu.hidden = true;
  function refresh() {
    const selected = options.find(option => option[0] === native.value);
    trigger.innerHTML = '<span class="consultation-type-current">'+(selected ? '<span class="consultation-type-mini">'+svg(selected[3])+'</span>'+selected[1] : 'Seleziona tipo')+'</span>'+svg('<path d="m6 9 6 6 6-6"/>');
    trigger.setAttribute("aria-label", "Tipo: " + (selected ? selected[1] : "Seleziona tipo"));
    if (selected) trigger.removeAttribute("aria-invalid");
    menu.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.type === native.value)));
  }
  function toggle(open) {
    toggleFloatingMenu(menu, trigger, open);
  }
  for (const [value,title,description,path] of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "risk-choice consultation-type-choice";
    button.dataset.type = value;
    const icon = document.createElement("span");
    icon.className = "consultation-type-icon";
    icon.innerHTML = svg(path);
    const copy = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = title;
    const detail = document.createElement("small");
    detail.textContent = description;
    copy.append(name,detail);
    button.append(icon,copy);
    button.onclick = () => {
      if (managed && current.role === "viewer") return;
      native.value = value;
      native.dispatchEvent(new Event("input", {bubbles:true}));
      toggle(false);
      trigger.focus();
    };
    menu.append(button);
  }
  native.hidden = true;
  native.required = false;
  native.after(wrap);
  wrap.append(trigger,menu);
  // Separate guard: the shared status picker must keep its own validation.
  native.form.addEventListener("submit", event => {
    if (!options.some(option => option[0] === native.value)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      trigger.setAttribute("aria-invalid", "true");
      toggle(true);
      trigger.focus();
    }
  }, true);
  trigger.onclick = () => toggle(menu.hidden);
  wrap.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      toggle(false);
      trigger.focus();
    }
  });
  wrap.addEventListener("focusout", event => {
    if (!wrap.contains(event.relatedTarget)) toggle(false);
  });
  native.addEventListener("input", refresh);
  refresh();
}

const screeningIcons = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4m.1 3h.01"/>',
  provider: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 10-2 2 2 2m8-4 2 2-2 2m-3-7-2 10"/>',
  deployer: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18m-11 0v2h4v-2"/>',
  prohibited: '<path d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 4h.01"/>',
  annex1: '<path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="m8 12 3 3 5-6"/>',
  annex3: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 4V2h6v2M8 10h8m-8 4h8m-8 4h5"/>',
  transparency: '<path d="M21 11a8 8 0 0 1-8 8H8l-5 3V11a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/><path d="M8 10h8m-8 4h5"/>'
};
const screeningChoices = {
  role: [
    ["unknown","Da chiarire","Non hai ancora informazioni sufficienti per individuare il ruolo.","help",""],
    ["provider","Fornitore","Sviluppa o fa sviluppare un sistema e lo immette sul mercato o in servizio con il proprio nome, nei casi previsti.","provider",""],
    ["deployer","Utilizzatore (deployer)","Usa un sistema di IA sotto la propria autorità per finalità professionali.","deployer",""]
  ],
  scenario: [
    ["prohibited","Possibile pratica vietata","Verifica le condizioni e le eventuali eccezioni dell’articolo 5.","prohibited","screening-critical"],
    ["annex1","Prodotto regolamentato o componente di sicurezza","Valuta le condizioni dell’articolo 6, paragrafo 1, e dell’allegato I.","annex1","screening-review"],
    ["annex3","Finalità dell’allegato III","Ad esempio selezione del personale: verifica finalità ed eventuali eccezioni applicabili.","annex3","screening-review"],
    ["transparency","Chatbot, deepfake o altri contenuti sintetici","Verifica i possibili obblighi di trasparenza dell’articolo 50.","transparency","screening-info"],
    ["other","Altro o informazioni insufficienti","Raccogli ulteriori informazioni su finalità, contesto e persone interessate.","help",""]
  ]
};

function attachScreeningPicker(native, options, label, placeholder) {
  const svg = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+path+'</svg>';
  const wrap = document.createElement("div");
  wrap.className = "risk-picker screening-picker";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "risk-trigger screening-trigger";
  const menu = document.createElement("div");
  menu.className = "risk-options screening-options";
  menu.id = "screeningOptions-" + native.name;
  menu.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", menu.id);
  function toggle(open) {
    toggleFloatingMenu(menu, trigger, open);
  }
  function refresh() {
    const selected = options.find(row => row[0] === native.value);
    trigger.innerHTML = '<span class="screening-current">'+(selected ? '<span class="screening-mini '+selected[4]+'">'+svg(screeningIcons[selected[3]])+'</span><span class="screening-selected-label">'+selected[1]+'</span>' : '<span class="screening-selected-label">'+placeholder+'</span>')+'</span>'+svg('<path d="m6 9 6 6 6-6"/>');
    trigger.setAttribute("aria-label", label + ": " + (selected ? selected[1] : placeholder));
    if (selected) trigger.removeAttribute("aria-invalid");
    menu.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.value === native.value)));
  }
  for (const [value,title,description,iconName,tone] of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "risk-choice screening-choice";
    button.dataset.value = value;
    const icon = document.createElement("span");
    icon.className = "screening-icon " + tone;
    icon.innerHTML = svg(screeningIcons[iconName]);
    const copy = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = title;
    const detail = document.createElement("small");
    detail.textContent = description;
    copy.append(name,detail);
    button.append(icon,copy);
    button.onclick = () => {
      if (native.value !== value) {
        native.value = value;
        native.dispatchEvent(new Event("input", {bubbles:true}));
        native.dispatchEvent(new Event("change", {bubbles:true}));
      }
      toggle(false);
      trigger.focus();
    };
    menu.append(button);
  }
  native.hidden = true;
  native.required = false;
  native.after(wrap);
  wrap.append(trigger,menu);
  native.form.addEventListener("submit", event => {
    if (!options.some(option => option[0] === native.value)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      trigger.setAttribute("aria-invalid", "true");
      toggle(true);
      trigger.focus();
    }
  }, true);
  trigger.onclick = () => toggle(menu.hidden);
  wrap.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      toggle(false);
      trigger.focus();
    }
  });
  wrap.addEventListener("focusout", event => {
    if (!wrap.contains(event.relatedTarget)) toggle(false);
  });
  native.addEventListener("input", refresh);
  refresh();
}

function enhanceForms() {
  attachExamples($("extraform"), page);
  if (page === "training") attachStatusPicker($("extraform").elements.status, trainingOptions, true);
  if (page === "consultations") {
    attachConsultationTypePicker($("consultForm").elements.type);
    attachStatusPicker($("consultForm").elements.status, consultationOptions, true);
  }
  if (page === "risk") {
    const form = $("assessment");
    attachScreeningPicker(form.elements.role, screeningChoices.role, "Ruolo", "Seleziona ruolo");
    attachScreeningPicker(form.elements.scenario, screeningChoices.scenario, "Contesto principale", "Seleziona contesto");
  }
  attachExamples($("profileform"), "profile");
}
attachExamples($("orgForm"), "neworg");

const docGroups = {
  systems: [
    "Registro dei casi d’uso",
    "Schede, finalità e rischi registrati.",
    [
      ["name", "Sistema IA"],
      ["purpose", "Finalità"],
      ["risk", "Rischio"],
      ["assessment.title", "Esito screening"],
      ["assessment.role", "Ruolo"],
      ["assessment.reason", "Motivazione"],
      ["assessment.owner", "Responsabile"],
      ["assessment.date", "Data valutazione"],
      ["assessment.sourceDate", "Fonti verificate il"],
      ["assessment.review", "Data riesame"],
      ["assessment.evidence", "Verifiche ed evidenze"],
    ],
  ],
  tasks: [
    "Piano d’azione",
    "Attività, scadenze e stati registrati.",
    [
      ["name", "Attività"],
      ["date", "Scadenza"],
      ["owner", "Responsabile"],
      ["status", "Stato"],
    ],
  ],
  training: [
    "Registro della formazione",
    "Corsi, destinatari e stati registrati.",
    [
      ["name", "Corso"],
      ["note", "Destinatari"],
      ["status", "Stato"],
    ],
  ],
};
function exportValue(record, key) {
  if (key === "assessment.evidence") return Object.values(assessmentEvidence(record.assessment, record.assessment || {})).map(item =>
    item.label + " (" + (item.done ? "verificata" : "da verificare") + ")" + (item.reference ? " · " + item.reference : "")
  ).join("\n");
  if (key.startsWith("assessment.")) return record.assessment?.[key.slice(11)];
  return record[key];
}
function exportCSV(k) {
  const cols = docGroups[k][2],
    cell = (v) =>
      '"' +
      String(v ?? "")
        .replace(/^(?=[\t\r\n]|\s*[=+@-])/, "'$&")
        .replace(/"/g, '""') +
      '"';
  const csv = [
    cols.map((c) => cell(c[1])).join(";"),
    ...(state[k] || []).map((x) => cols.map((c) => cell(exportValue(x, c[0]))).join(";")),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = k + "-" + current.id + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function printOrganizationLogo() {
  return validLogoData(current.logoData) ? '<img alt="Logo organizzazione" style="display:block;max-width:160px;max-height:70px;object-fit:contain;margin-bottom:12px" src="'+esc(current.logoData)+'">' : "";
}
function exportPDF(k, draft) {
  const g = docGroups[k],
    w = window.open("", "_blank");
  if (!w) {
    $("docNotice").textContent =
      "Consenti le finestre popup per esportare il PDF.";
    return;
  }
  w.opener = null;
  const body =
    k === "policy"
      ? '<p style="white-space:pre-wrap">' + esc(draft) + "</p>"
      : "<table><thead><tr>" +
        g[2].map((c) => "<th>" + esc(c[1]) + "</th>").join("") +
        "</tr></thead><tbody>" +
        ((state[k] || [])
          .map(
            (x) =>
              "<tr>" +
              g[2].map((c) => "<td>" + esc(exportValue(x, c[0])) + "</td>").join("") +
              "</tr>",
          )
          .join("") ||
          '<tr><td colspan="' +
            g[2].length +
            '">Nessun dato registrato</td></tr>') +
        "</tbody></table>";
  w.document.write(
    '<!doctype html><html lang="it"><meta charset="utf-8"><title>' +
      esc(g?.[0] || "Bozza policy IA") +
      "</title><style>body{font:14px system-ui;padding:24px;color:#30264C}table{border-collapse:collapse;width:100%}td,th{border:1px solid #E5DDF5;padding:10px;text-align:left;overflow-wrap:anywhere}tr{break-inside:avoid}thead{display:table-header-group}@page{margin:15mm}</style>" + printOrganizationLogo() + "<h1>" +
      esc(g?.[0] || "Bozza policy interna IA") +
      "</h1><p>" +
      esc(current.name) +
      " · " +
      new Date().toLocaleDateString("it-IT") +
      "</p>" +
      body +
      "</html>",
  );
  w.document.close();
  w.focus();
  w.print();
}
function policyTemplate() {
  return (
    "BOZZA — POLICY INTERNA SULL’USO DELL’IA\nOrganizzazione: " +
    current.name +
    "\n\n1. Finalità e ambito\nDefinire gli usi consentiti e i destinatari.\n\n2. Strumenti autorizzati\nRegistro attuale: " +
    ((state.systems || []).map((x) => x.name).join(", ") || "da compilare") +
    ". Verificare le autorizzazioni.\n\n3. Protezione dei dati\nNon inserire dati personali o riservati senza autorizzazione e verifiche appropriate.\n\n4. Supervisione umana\nVerificare risultati, errori e limiti prima dell’utilizzo.\n\n5. Formazione e segnalazioni\nDefinire formazione, referente e modalità di segnalazione.\n\n6. Approvazione e revisione\nResponsabile, data e versione: da definire.\nBozza da verificare e approvare prima dell’adozione."
  );
}


function resetAdvisorContext(){
  if(advisorSession.org!==current)advisorSession={org:current,messages:[],reply:null,topic:""};
}
const advisorIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2zM5 2v5M2.5 4.5h5"/></svg>';
function advisorPromptButtons(){
  return '<div class="advisor-prompts">'+[["Come siamo messi?","Come siamo messi rispetto all’AI Act?"],["Censisci un sistema","Registra un nuovo sistema IA"],["Priorità operative","Mostrami le priorità di oggi"],["Controlli da completare","Mostra i gap aperti"]].map(([label,q])=>'<button type="button" class="secondary" data-advisor-prompt="'+esc(q)+'">'+esc(label)+'</button>').join("")+'</div>';
}
function advisorDashboardHTML(){
  return '<article class="card advisor-hero dashboard-advisor"><div class="advisor-hero-kicker"><span class="advisor-emblem">'+advisorIcon+'</span><span>AIO ADVISOR</span></div><h2>Hai bisogno di aiuto?</h2><p>Chiedi un chiarimento o prepara un’attività senza cercare la funzione nel menu.</p><form id="advisorDashboardForm" class="advisor-composer"><label class="advisor-sr-only" for="advisorDashboardQuestion">Richiesta ad AIO Advisor</label><textarea id="advisorDashboardQuestion" name="question" maxlength="1500" rows="3" placeholder="Es. Registra un sistema IA ChatGPT per preparare email" required></textarea><div><small class="muted">Guida locale · nessun invio a provider AI</small><button type="submit">Invia ↑</button></div></form><button type="button" class="secondary dashboard-advisor-open" data-go="advisor">Apri conversazione</button></article>';
}
function openAdvisor(q){resetAdvisorContext();if(q)submitAdvisor(q,false);go("advisor");}
function submitAdvisor(question,refresh=true){
  resetAdvisorContext();if(!current.id)return;
  const q=String(question||"").trim().slice(0,1500);if(!q)return;
  const result=advisorResponse(q,state,advisorSession.topic);
  advisorSession.messages=[...advisorSession.messages,{role:"user",text:q},{role:"assistant",text:result.text}].slice(-30);
  advisorSession.reply=result;advisorSession.topic=result.topic||"";
  if(refresh)renderAdvisor();
}
function renderAdvisor(){
  resetAdvisorContext();
  const data=advisorContext(state),s=data.summary,r=advisorSession.reply,readonly=complianceReadonly();
  const route=(label,page,system="")=>'<button type="button" class="secondary" data-advisor-page="'+esc(page)+'" data-advisor-system="'+esc(system)+'">'+esc(label)+'</button>';
  const list=(items,fn)=>items.length?'<div class="advisor-list">'+items.map(fn).join("")+'</div>':'<p class="muted">Nessun elemento rilevato nei dati registrati.</p>';
  const item=(title,desc,action="")=>'<article class="advisor-item"><div><strong>'+esc(title)+'</strong><p>'+esc(desc)+'</p></div>'+action+'</article>';
  const metric=(label,value)=>'<div class="advisor-stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>';
  const overview=()=>'<h2>Il tuo percorso</h2><p class="muted">Indicatori operativi, non attestazioni di conformità.</p><div class="advisor-stats">'+metric("Sistemi censiti",s.systems)+metric("Screening salvati",s.screened)+metric("Controlli aperti",s.open)+metric("Attività completate",s.doneTasks+" / "+s.tasks)+'</div><div class="advisor-actions">'+route("Apri matrice","compliance")+route("Esplora dashboard","dashboard")+'</div>';
  const draft=()=>{
    if(readonly)return '<h2>Proposta in sola lettura</h2><p>Il tuo ruolo non consente di registrare o modificare dati.</p>';
    const system=r.view==="systemDraft",d=r.draft||{};
    return '<span class="advisor-kicker">ANTEPRIMA · NON SALVATA</span><h2>'+(system?"Nuovo sistema IA":"Nuova attività")+'</h2><p class="muted">Rivedi le informazioni prima di confermare. Nessuna modifica è stata effettuata.</p><form id="advisorDraftForm"><label>'+(system?"Nome dello strumento":"Nome attività")+'<input name="name" maxlength="150" value="'+esc(d.name)+'" required></label>'+
      (system?'<label>Finalità concreta<textarea name="purpose" maxlength="500" rows="3" required>'+esc(d.purpose)+'</textarea></label><p class="advisor-note">Rischio: da valutare. Completa lo screening separatamente.</p>':'<label>Responsabile<input name="owner" maxlength="150" value="'+esc(d.owner)+'" required></label><label>Scadenza interna<input type="date" name="date" value="'+esc(d.date)+'" required></label>')+
      '<p id="advisorDraftNotice" role="status"></p><div class="advisor-actions"><button type="submit">Conferma e registra</button><button type="button" class="secondary" id="advisorCancelDraft">Annulla proposta</button></div></form>';
  };
  let area=overview();
  if(r?.view==="systems")area='<h2>Sistemi registrati</h2>'+list(data.systems,x=>item(x.name,x.purpose||"Finalità da specificare",route(x.assessment?"Apri valutazione":"Avvia screening","risk",x.id)))+route("Apri registro","systems");
  else if(r?.view==="gaps")area='<h2>Controlli da approfondire</h2><p class="muted">Fino a 12 controlli aperti, con precedenza ai blocchi.</p>'+list(data.gaps,x=>item(x.systemName+" · "+x.label,x.article+" · "+(x.blocked?"Blocco da approfondire":x.status)))+route("Tutti i controlli","compliance");
  else if(r?.view==="priorities"){
    const p=data.priorities;
    area='<h2>Priorità operative</h2>'+list([...p.prohibited.map(x=>({...x,why:"Possibile pratica vietata",target:"risk"})),...p.screenings.map(x=>({...x,why:"Screening mancante",target:"risk"})),...p.overdue.map(x=>({...x,why:"Attività scaduta · "+x.date,target:"tasks"})),...p.reviews.map(x=>({...x,why:"Riesame entro 30 giorni o scaduto · "+x.date,target:"risk"})),...p.upcoming.map(x=>({...x,why:"Attività in scadenza · "+x.date,target:"tasks"}))].slice(0,15),x=>item(x.name,x.why,route("Apri",x.target,x.target==="risk"?x.id:"")))+route("Apri piano d’azione","tasks");
  }else if(["systemDraft","taskDraft"].includes(r?.view))area=draft();
  else if(r?.view==="policy")area='<h2>Bozza di policy interna</h2><p>Utilizza il modello modificabile già disponibile. La bozza non è approvata.</p>'+route("Apri editor documenti","docs");
  else if(r?.view==="evidence")area='<h2>Evidenze e documenti</h2><p>'+s.evidence+' evidenze registrate.</p>'+route("Apri archivio","evidence");
  else if(r?.view==="answer"){
    const refs=(r.references||[]).filter(x=>Array.isArray(x)&&/^https:\/\/(?:eur-lex\.europa\.eu|digital-strategy\.ec\.europa\.eu)(?:\/|$)/.test(x[1]));
    area='<h2>Approfondisci la risposta</h2>'+route(r.action||"Apri sezione",r.page||"dashboard")+(refs.length?'<h3>Riferimenti della guida</h3><div class="advisor-source-list">'+refs.map(([l,url])=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(l)+'</a>').join("")+'</div>':'');
  }
  $("content").innerHTML='<div class="advisor-page-heading"><div><h1>AIO Advisor</h1><p class="muted">Assistente operativo · modalità guidata locale</p></div>'+route("Guida normativa e AI opzionale","home")+'</div><div class="advisor-workspace"><section class="card advisor-conversation"><div class="advisor-panel-heading"><span class="advisor-emblem">'+advisorIcon+'</span><div><h2>Conversazione</h2><small class="muted">'+esc(current.displayName||current.name)+'</small></div></div><div class="advisor-messages" role="log" aria-live="polite">'+(advisorSession.messages.length?advisorSession.messages.map(m=>'<div class="advisor-message '+(m.role==="user"?"advisor-user":"advisor-assistant")+'"><span>'+(m.role==="user"?"Tu":"AIO Advisor")+'</span><p>'+esc(m.text)+'</p></div>').join(""):'<div class="advisor-message advisor-assistant"><span>AIO Advisor</span><p>Posso consultare i dati registrati, mostrarti le priorità e preparare schede o attività da confermare. Da dove vuoi iniziare?</p></div>')+'</div><form id="advisorForm" class="advisor-composer"><label class="advisor-sr-only" for="advisorQuestion">Scrivi una richiesta</label><textarea id="advisorQuestion" name="question" rows="3" maxlength="1500" placeholder="Es. Crea un’attività: verificare i contratti" required></textarea><div><button type="button" class="secondary" id="advisorReset">Nuova conversazione</button><button type="submit">Invia ↑</button></div></form>'+advisorPromptButtons()+'<p class="advisor-small">Conversazione non salvata. Azioni da confermare. Nessuna chiamata a un modello AI in questa modalità.</p></section><section class="card advisor-operation"><span class="advisor-kicker">AREA OPERATIVA</span>'+area+'</section><section class="card advisor-context-panel"><span class="advisor-kicker">CONTESTO</span><h2>'+esc(current.displayName||current.name)+'</h2><p class="muted">'+esc(current.sector||"Settore da specificare")+'</p><dl><dt>Referente</dt><dd>'+esc(current.contact||"Da indicare")+'</dd><dt>Modalità</dt><dd>'+esc(readonly?"Sola lettura":"Operativa")+'</dd></dl>'+route("Profilo organizzazione","profile")+'<p class="advisor-small">Informazioni dichiarate nel workspace, non verificate automaticamente.</p></section></div>';
  $("content").querySelectorAll("[data-advisor-page]").forEach(b=>b.onclick=()=>go(b.dataset.advisorPage,b.dataset.advisorSystem));
  $("content").querySelectorAll("[data-advisor-prompt]").forEach(b=>b.onclick=()=>submitAdvisor(b.dataset.advisorPrompt));
  $("advisorForm").onsubmit=e=>{e.preventDefault();submitAdvisor(e.target.elements.question.value);};
  $("advisorReset").onclick=()=>{advisorSession={org:current,messages:[],reply:null,topic:""};renderAdvisor();};
  const form=$("advisorDraftForm");
  if(form){
    const org=current,workspace=state,proposal=r;
    $("advisorCancelDraft").onclick=()=>{advisorSession.reply=null;advisorSession.messages.push({role:"assistant",text:"Proposta annullata. Nessun dato modificato."});renderAdvisor();};
    form.onsubmit=e=>{
      e.preventDefault();if(current!==org||state!==workspace||advisorSession.reply!==proposal||complianceReadonly())return;
      try{
        const {collection,record}=advisorDraft(proposal.view,Object.fromEntries(new FormData(form)),state);
        const entry={...record,id:crypto.randomUUID()};
        if(!saveComplianceChanges({[collection]:[...state[collection],entry]}))return;
        advisorSession.messages.push({role:"assistant",text:managed?"Registrazione pronta nel workspace. Salva modifiche sul server per sincronizzarla.":"Registrazione salvata nel workspace locale."});
        advisorSession.reply=collection==="systems"?{view:"systems"}:{view:"priorities"};renderAdvisor();
      }catch(error){$("advisorDraftNotice").textContent=error.message||"Operazione non riuscita.";}
    };
  }
  const log=$("content").querySelector(".advisor-messages");log.scrollTop=log.scrollHeight;
}

// Accessible charts use fixed SVG geometry and textual legends, with no external library.
const executiveColors={prohibited:"#B44B5C",high:"#BA7937",transparency:"#627EB5",other:"#8E79BD",pending:"#D9D4E3",blocked:"#B44B5C",gap:"#BA7937",progress:"#627EB5",verified:"#39816F",excluded:"#A5A1AF"};
const executiveIcons={
  systems:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9zM9 2v2m6-2v2M9 20v2m6-2v2M2 9h2m-2 6h2m16-6h2m-2 6h2"/>',
  tasks:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 11l2 2 5-5M8 17h8"/>',
  evidence:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8m-8 4h6"/>',
  training:'<path d="m2 9 10-5 10 5-10 5L2 9Zm4 2v6c3 3 9 3 12 0v-6m4-2v8"/>'
};
function executiveMetricsHTML(d){
  const kpi=(key,label,value,caption,target)=>'<button type="button" class="card executive-kpi" data-go="'+target+'"><span class="executive-kpi-top"><span class="executive-kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+executiveIcons[key]+'</svg></span><span class="executive-kpi-link" aria-hidden="true">↗</span></span><span class="executive-kpi-label">'+esc(label)+'</span><strong class="executive-kpi-value" data-metric="'+key+'">'+esc(value)+'</strong><span class="executive-kpi-caption">'+esc(caption)+'</span></button>';
  return '<div class="executive-intro"><p class="muted">Panoramica operativa · '+esc(current.displayName||current.name)+'</p><span class="executive-data-label">Dati del workspace</span></div><div class="executive-kpis">'+
    kpi("systems","Sistemi IA censiti",d.systems,d.screened+" screening salvati","systems")+
    kpi("tasks","Attività aperte",d.openTasks,d.overdue?d.overdue+" con scadenza superata":"Nessuna scadenza superata rilevata","tasks")+
    kpi("evidence","Evidenze registrate",d.evidence,"Inclusi riferimenti storici","evidence")+
    kpi("training","Iniziative formative completate",d.trainingDone+" / "+d.trainingTotal,"Secondo lo stato registrato","training")+'</div>';
}
function executiveChartsHTML(d){
  const screening=d.screening.map(x=>'<div class="executive-bar-row" data-series="'+x.id+'"><div class="executive-bar-label"><span>'+esc(x.label)+'</span><strong>'+x.count+'</strong></div><div class="executive-bar-track" aria-hidden="true"><span style="width:'+(d.systems?100*x.count/d.systems:0)+'%;background:'+executiveColors[x.id]+'"></span></div></div>').join("");
  const ringRadius=46,circumference=2*Math.PI*ringRadius;
  let offset=0;
  const segments=d.controlTotal?d.verification.filter(x=>x.count>0).map(x=>{
    const len=circumference*x.count/d.controlTotal,start=offset;offset+=len;
    return '<circle cx="60" cy="60" r="'+ringRadius+'" fill="none" stroke="'+executiveColors[x.id]+'" stroke-width="13" stroke-dasharray="'+len+' '+Math.max(0,circumference-len)+'" stroke-dashoffset="'+(-start)+'" transform="rotate(-90 60 60)"/>';
  }).join(""):"";
  const legend=d.verification.map(x=>'<div class="executive-legend-row" data-series="'+x.id+'"><span class="executive-legend-dot" style="background:'+executiveColors[x.id]+'" aria-hidden="true"></span><span>'+esc(x.label)+'</span><strong>'+x.count+'</strong></div>').join("");
  return '<article class="card executive-chart"><div class="executive-chart-heading"><div><h2>Esiti dello screening</h2><p class="muted">Una categoria per sistema censito</p></div><button type="button" class="secondary executive-link" data-go="risk">Dettagli ↗</button></div>'+
    (!d.systems?'<p class="executive-empty">Nessun sistema registrato. Aggiungi un utilizzo IA per visualizzare gli esiti.</p>':'')+'<div class="executive-bars">'+screening+'</div><p class="executive-chart-note">Esiti preliminari salvati; gli obblighi di trasparenza possono sovrapporsi ad altri scenari.</p></article>'+
    '<article class="card executive-chart"><div class="executive-chart-heading"><div><h2>Stato delle verifiche</h2><p class="muted">Controlli della matrice attuale</p></div><button type="button" class="secondary executive-link" data-go="compliance">Dettagli ↗</button></div>'+
    '<div class="executive-ring-layout"><div class="executive-ring"><svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle cx="60" cy="60" r="'+ringRadius+'" fill="none" stroke="#EDEAF2" stroke-width="13"/>'+segments+'</svg><div class="executive-ring-center"><strong>'+d.controlTotal+'</strong><span>Controlli</span></div></div><div class="executive-legend">'+legend+'</div></div>'+
    (!d.controlTotal?'<p class="executive-empty">La matrice non contiene ancora controlli.</p>':'')+'<p class="executive-chart-note">Ogni controllo è contato una sola volta; i blocchi hanno precedenza sullo stato registrato.</p></article>';
}
const complianceReadonly = ()=>managed && current.role === "viewer";
function saveComplianceChanges(changes) {
  if (complianceReadonly()) return false;
  const previous = Object.fromEntries(Object.keys(changes).map(k=>[k,state[k]]));
  Object.assign(state,changes);
  if (!validComplianceData(state) || new TextEncoder().encode(JSON.stringify(state)).length > 1024*1024) {
    for(const k of Object.keys(previous)) { if(previous[k]===undefined) delete state[k]; else state[k]=previous[k]; }
    alert("Dati non validi o limite del workspace di 1 MB superato. Conserva una copia e riduci i dati.");
    return false;
  }
  if (!save()) {
    for(const k of Object.keys(previous)) { if(previous[k]===undefined) delete state[k]; else state[k]=previous[k]; }
    return false;
  }
  return true;
}
function renderCompliance() {
  const rows = complianceMatrix(state), summary = complianceSummary(state), readonly = complianceReadonly();
  const options = state.systems.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join("");
  $("content").innerHTML = '<h1>Obblighi e lacune</h1><p class="muted">Verifica i controlli orientativi per ciascun sistema e documenta le misure necessarie.</p>'+
    '<div class="card compliance-work"><div class="matrix-toolbar"><div><h2>Controlli da esaminare</h2><p class="muted">'+summary.open+' aperti · '+summary.blocked+' blocchi · '+summary.verified+' verificati</p></div><button type="button" class="secondary" data-go="tasks">Apri piano d’azione</button></div>'+
    '<details class="matrix-help"><summary>Come valutare i controlli e consultare le fonti</summary><p>Conferma l’applicabilità, le scadenze e le eccezioni caso per caso. Una verifica richiede motivazione ed evidenza; un nuovo screening richiede nuove verifiche. La chiusura di un’attività non chiude il controllo. Questa matrice non sostituisce una valutazione giuridica.</p><p><a href="'+esc(sources.law)+'" target="_blank" rel="noopener noreferrer">AI Act</a> · <a href="'+esc(sources.timeline)+'" target="_blank" rel="noopener noreferrer">Calendario UE</a></p></details>'+
    '<div class="compliance-filters"><label>Sistema<select id="complianceSystem"><option value="">Tutti i sistemi</option>'+options+'</select></label><label>Visualizza<select id="complianceFilter"><option value="all">Tutti i controlli</option><option value="open">Gap aperti</option><option value="blocked">Blocchi</option><option value="verified">Verificati</option></select></label></div><p id="complianceNotice" role="status"></p><div id="complianceRows"></div></div>';
  const root = $("content");
  root.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>go(b.dataset.go));
  const refresh = ()=>{
    const sys=$("complianceSystem").value, filter=$("complianceFilter").value;
    const visible=rows.filter(r=>(!sys||r.systemId===sys)&&(filter==="all"||(filter==="open"&&!["Verificata","Non applicabile"].includes(r.status))||(filter==="blocked"&&r.blocked)||(filter==="verified"&&r.status==="Verificata")));
    $("complianceRows").innerHTML = visible.map(r=>{
      const i=rows.indexOf(r);
      const task=state.tasks.find(t=>t.complianceKey===r.key);
      return '<details class="compliance-row matrix-control" data-control="'+i+'"><summary class="compliance-row-head"><span class="matrix-control-title"><small>'+esc(r.systemName)+' · '+esc(r.article)+'</small><strong>'+esc(r.label)+'</strong></span><span class="compliance-status" data-status="'+esc(r.blocked?'Blocco':r.status)+'">'+esc(r.blocked?'Blocco da approfondire':r.status)+'</span><span class="matrix-chevron" aria-hidden="true">⌄</span></summary><div class="matrix-control-body"><p>'+esc(r.action)+'</p><p class="muted">'+esc(r.applicability)+' · Priorità '+esc(r.priority)+' · '+r.evidenceCount+' evidenze'+(r.review?' · Riesame '+esc(r.review):'')+'</p>'+
      (r.screeningReference?'<p class="muted">Riferimento dello screening: '+esc(r.screeningReference)+'</p>':'')+
      (readonly?'<p>Responsabile: '+esc(r.owner||'—')+' · '+esc(r.date||'—')+'</p><p>'+esc(r.reason)+'</p>':
      '<form class="compliance-check" data-check="'+i+'"><div class="compliance-fields"><label>Esito<select name="status">'+complianceStatuses.filter(s=>!r.blocked||!["Verificata","Non applicabile"].includes(s)).map(s=>'<option'+(s===r.status?' selected':'')+'>'+esc(s)+'</option>').join("")+'</select></label><label>Responsabile<input name="owner" maxlength="150" value="'+esc(r.owner)+'"></label><label>Scadenza interna<input type="date" name="date" value="'+esc(r.date)+'"></label></div><label>Motivazione / azione da svolgere<textarea name="reason" maxlength="2000" rows="2">'+esc(r.reason)+'</textarea></label><p class="matrix-inline-notice" role="status"></p><div class="compliance-actions"><button type="submit">Salva verifica</button><button type="button" class="secondary" data-evidence="'+i+'">Aggiungi evidenza</button><button type="button" class="secondary" data-gap="'+i+'" '+(task?'disabled':'')+'>'+(task?'Attività già creata':'Crea attività dal gap')+'</button></div></form>')+
      '</div></details>';
    }).join("") || '<p class="muted">Nessun controllo in questa vista. Censisci un sistema nel Registro IA e salva lo screening.</p>';
    $("complianceRows").querySelectorAll("[data-check]").forEach(form=>form.onsubmit=e=>{
      e.preventDefault(); if(complianceReadonly())return;
      const row=rows[Number(form.dataset.check)], data=Object.fromEntries(new FormData(form));
      if(!row)return;
      if(["Verificata","Non applicabile"].includes(data.status) && (!data.reason.trim() || !data.owner.trim() || (data.status==="Verificata"&&!row.evidenceCount))) {
        form.querySelector(".matrix-inline-notice").textContent="Indica responsabile, motivazione ed evidenza (per una verifica completata).";return;
      }
      if(row.blocked&&["Verificata","Non applicabile"].includes(data.status))return;
      const record={key:row.key,status:data.status,owner:data.owner.trim(),date:data.date,reason:data.reason.trim()};
      if(saveComplianceChanges({complianceChecks:[...(state.complianceChecks||[]).filter(x=>x.key!==row.key),record]})) {
        const previousSystem=$("complianceSystem").value,previousFilter=$("complianceFilter").value;
        render(); $("complianceSystem").value=previousSystem;$("complianceFilter").value=previousFilter;$("complianceFilter").dispatchEvent(new Event("change"));
        const updated=Array.from($("complianceRows").querySelectorAll(".matrix-control")).find(node=>Number(node.dataset.control)===rows.indexOf(row));
        if(updated){updated.open=true;const notice=updated.querySelector(".matrix-inline-notice");if(notice)notice.textContent=managed?"Verifica pronta per la sincronizzazione sul server.":"Verifica salvata.";}
        else $("complianceNotice").textContent="Verifica registrata; il controllo non rientra più nel filtro corrente.";
      }
    });
    $("complianceRows").querySelectorAll("[data-gap]").forEach(b=>b.onclick=()=>{
      if(complianceReadonly())return;const row=rows[Number(b.dataset.gap)];if(!row||state.tasks.some(t=>t.complianceKey===row.key))return;
      const form=b.closest("form"); const owner=form.elements.owner.value.trim();const date=form.elements.date.value;
      if(!owner||!date){form.querySelector(".matrix-inline-notice").textContent="Indica responsabile e scadenza interna prima di creare l’attività.";return;}
      const task={id:crypto.randomUUID(),name:(row.systemName+" · "+row.label).slice(0,150),owner,date,status:"Da fare",complianceKey:row.key,note:row.action};
      if(saveComplianceChanges({tasks:[...state.tasks,task]})){b.disabled=true;b.textContent="Attività già creata";form.querySelector(".matrix-inline-notice").textContent="Attività aggiunta al piano d’azione.";}
    });
    $("complianceRows").querySelectorAll("[data-evidence]").forEach(b=>b.onclick=()=>{
      const row=rows[Number(b.dataset.evidence)];if(!row)return;go("evidence");if($("evidenceForm")){$("evidenceForm").elements.key.value=row.key;$("evidenceForm").elements.title.focus();}
    });
  };
  $("complianceSystem").onchange=refresh;$("complianceFilter").onchange=refresh;refresh();
}
function renderComplianceEvidence() {
  const rows=complianceMatrix(state), items=state.complianceEvidence||[], readonly=complianceReadonly();
  $("content").innerHTML='<h1>Archivio evidenze</h1><p class="muted">Cataloga riferimenti documentali e piccoli PDF collegati ai controlli. Usa soltanto documenti autorizzati, evita dati personali non necessari e proteggi le copie JSON.</p>'+
    (readonly?'':'<div class="card compliance-work"><h2>Nuova evidenza</h2><form id="evidenceForm"><label>Controllo<select name="key" required><option value="">Seleziona controllo</option>'+rows.map(r=>'<option value="'+esc(r.key)+'">'+esc(r.systemName+' · '+r.label)+'</option>').join("")+'</select></label><div class="compliance-fields"><label>Titolo<input name="title" maxlength="150" required placeholder="Es. Verbale di formazione"></label><label>Data<input name="date" type="date" required></label></div><label>Riferimento documento<input name="reference" maxlength="2000" placeholder="Es. ID documento, percorso interno o URL"></label><div class="backup-file-picker"><span class="org-logo-label">Allegato PDF (facoltativo)</span><div class="org-logo-controls"><button type="button" class="org-logo-upload" id="evidencePdfChoose" aria-describedby="evidencePdfHelp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><span>Carica PDF</span></button><span id="evidencePdfName" class="org-logo-filename" role="status">Nessun file selezionato</span></div><input type="file" name="pdf" accept=".pdf,application/pdf" aria-label="Allegato PDF" hidden><small id="evidencePdfHelp" class="muted">PDF · massimo 256 KB. Per documenti più grandi inserisci un riferimento. Limite workspace: 1 MB.</small></div><p id="evidenceFormNotice" role="status"></p><label>Note<textarea name="note" maxlength="2000" rows="3"></textarea></label><button type="submit">Registra evidenza</button></form></div>')+
    '<div class="card"><h2>Evidenze registrate</h2><p id="evidenceNotice" role="status"></p><div class="compliance-evidence-list">'+items.map((e,i)=>{
      const row=rows.find(r=>r.key===e.key);
      return '<article class="compliance-row"><div class="compliance-row-head"><div><small>'+esc(row?row.systemName+' · '+row.label:'Controllo storico o non più presente')+'</small><h3>'+esc(e.title)+'</h3></div><span class="pill">'+esc(e.date)+'</span></div><p>Riferimento: '+esc(e.reference)+'</p><p class="muted">'+esc(e.note)+'</p>'+(e.pdfName?'<button type="button" class="secondary" data-download-evidence="'+i+'">Scarica '+esc(e.pdfName)+'</button> ':'')+(!readonly?'<button class="secondary" type="button" data-remove-evidence="'+i+'">Rimuovi evidenza</button>':'')+'</article>';
    }).join("")+'</div>'+(!items.length?'<p class="muted">Nessuna evidenza registrata.</p>':'')+'</div>';
  if($("evidenceForm")) {
    const form=$("evidenceForm"), input=form.elements.pdf, choose=$("evidencePdfChoose"), notice=$("evidenceFormNotice");
    choose.onclick=()=>input.click();
    input.onchange=()=>{$("evidencePdfName").textContent=input.files[0]?.name||"Nessun file selezionato";notice.textContent="";};
    form.onsubmit=async e=>{
      e.preventDefault(); if(complianceReadonly())return;
      const d=Object.fromEntries(new FormData(form)), file=input.files[0], org=current, workspace=state, submit=form.querySelector('button[type="submit"]');
      if(!rows.some(r=>r.key===d.key)||!d.title.trim()||(!d.reference.trim()&&!file)){notice.textContent="Indica titolo, controllo e un riferimento oppure un PDF.";return;}
      submit.disabled=true;choose.disabled=true;
      try{
        const entry={id:crypto.randomUUID(),key:d.key,title:d.title.trim(),reference:d.reference.trim()||file.name,date:d.date,note:d.note.trim()};
        if(file){
          if(file.size>evidencePdfMaxBytes||file.name.length>200||!/\.pdf$/i.test(file.name))throw new Error("Seleziona un PDF di massimo 256 KB.");
          const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
          for(let offset=0;offset<bytes.length;offset+=8192)binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
          entry.pdfData="data:application/pdf;base64,"+btoa(binary);entry.pdfName=file.name;
          if(!validEvidencePdf(entry.pdfData))throw new Error("Il file non ha un’intestazione PDF valida.");
        }
        if(current!==org||state!==workspace||!form.isConnected||complianceReadonly())return;
        if(saveComplianceChanges({complianceEvidence:[...(state.complianceEvidence||[]),entry]})){render();$("evidenceNotice").textContent="Evidenza registrata.";}
      }catch(error){if(form.isConnected)notice.textContent=error.message||"Impossibile leggere l’allegato.";}
      finally{submit.disabled=false;choose.disabled=false;}
    };
  }
  document.querySelectorAll("[data-download-evidence]").forEach(b=>b.onclick=()=>{
    const item=items[Number(b.dataset.downloadEvidence)];if(!item||!validEvidencePdf(item.pdfData))return;
    const bytes=Uint8Array.from(atob(item.pdfData.split(",")[1]),c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));const a=document.createElement("a");
    a.href=url;a.download=item.pdfName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  document.querySelectorAll("[data-remove-evidence]").forEach(b=>b.onclick=()=>{
    if(complianceReadonly()||!confirm("Rimuovere questo riferimento? Le verifiche senza evidenze torneranno da verificare."))return;
    const item=items[Number(b.dataset.removeEvidence)];if(!item)return;
    const remaining=items.filter(x=>x.id!==item.id);
    const checks=(state.complianceChecks||[]).map(x=>x.key===item.key&&x.status==="Verificata"&&!remaining.some(e=>e.key===x.key)?{...x,status:"Da verificare"}:x);
    if(saveComplianceChanges({complianceEvidence:remaining,complianceChecks:checks}))render();
  });
}
function exportComplianceDossier() {
  const w=window.open("","_blank");
  if(!w){$("docNotice").textContent="Consenti le finestre popup per esportare il fascicolo.";return;}
  w.opener=null;
  const rows=complianceMatrix(state), summary=complianceSummary(state), items=state.complianceEvidence||[];
  const table=(headers,records)=>'<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+(records.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join("")+'</tr>').join("")||'<tr><td colspan="'+headers.length+'">Nessun dato registrato</td></tr>')+'</tbody></table>';
  const group=k=>table(docGroups[k][2].map(c=>c[1]),(state[k]||[]).map(x=>docGroups[k][2].map(c=>exportValue(x,c[0]))));
  const profile=[["Ragione sociale",current.name],["Settore",current.sector],["Referente",current.contact],...orgProfileFields.map(([key,label])=>[label,current[key]]),["Visura camerale",current.visura]];
  const section=(title,body)=>'<h2>'+esc(title)+'</h2>'+body;
  const body=section("1. Identità dell’organizzazione",table(["Campo","Valore"],profile))+
    section("2. Stato del percorso",'<p>Screening: '+summary.screened+'/'+summary.systems+' · Controlli verificati: '+summary.verified+'/'+summary.relevant+' · Gap aperti: '+summary.open+' · Blocchi: '+summary.blocked+'</p>')+
    section("3. Registro IA e screening",group("systems"))+
    section("4. Matrice degli obblighi e gap analysis",table(["Sistema / controllo","Articolo / applicabilità","Stato","Responsabile / scadenza","Motivazione / evidenze"],rows.map(r=>[r.systemName+" · "+r.label,r.article+" · "+r.applicability,r.blocked?"Blocco da approfondire":r.status,r.owner+" · "+r.date,r.reason+" · "+r.evidenceCount+" riferimenti"])))+
    section("5. Piano d’azione",group("tasks"))+
    section("6. Registro formazione",group("training"))+
    section("7. Policy interna",'<p class="pre">'+esc(state.policyDraft||policyTemplate())+'</p>')+
    section("8. Archivio evidenze",table(["Controllo","Titolo / data","Riferimento","Note"],items.map(e=>{const r=rows.find(x=>x.key===e.key);return [r?r.systemName+" · "+r.label:"Storico / non presente",e.title+" · "+e.date,e.reference+(e.pdfName?" · Allegato: "+e.pdfName:""),e.note]})))+
    section("9. Monitoraggio e riesame",table(["Sistema","Responsabile","Data riesame"],state.systems.map(s=>[s.name,s.assessment?.owner,s.assessment?.review])))+
    section("10. Fonti e limiti",'<p>Regolamento (UE) 2024/1689 e modifiche. Verificare condizioni, eccezioni, date e ruolo. Il fascicolo rappresenta le informazioni registrate e non certifica la conformità.</p><p>'+esc(sources.law)+'<br>'+esc(sources.timeline)+'</p>');
  w.document.write('<!doctype html><html lang="it"><meta charset="utf-8"><title>Fascicolo AI Act</title><style>body{font:12px system-ui;color:#30264C;padding:20px}h1{font-size:28px}h2{font-size:17px;margin-top:24px;break-after:avoid}table{border-collapse:collapse;width:100%;table-layout:fixed}td,th{border:1px solid #E5DDF5;padding:7px;text-align:left;overflow-wrap:anywhere;vertical-align:top}th{background:#F2ECFA}tr{break-inside:avoid}thead{display:table-header-group}.pre{white-space:pre-wrap;overflow-wrap:anywhere}@page{size:A4 landscape;margin:12mm}@media print{body{padding:0}}</style>'+printOrganizationLogo()+'<h1>Fascicolo AI Act</h1><p>'+esc(current.name)+' · '+esc(new Date().toLocaleDateString("it-IT"))+'</p><p>Report operativo — non certificazione di conformità.</p>'+body+'</html>');
  w.document.close();w.focus();w.print();
}

function renderDocuments() {
  const icon = '<span class="doc-icon" aria-hidden="true">▤</span>';
  const card = (k) =>
    '<article class="card doc-card">' +
    icon +
    "<h2>" +
    docGroups[k][0] +
    '</h2><p class="muted">' +
    docGroups[k][1] +
    '</p><div class="doc-actions">' +
    '<button class="secondary" data-csv="' + k + '">↓ Esporta CSV</button>' +
    '<button class="secondary" data-pdf="' +
    k +
    '">↓ Esporta PDF</button></div></article>';
  $("content").innerHTML =
    '<h1>Documenti e fascicolo</h1><p class="muted">Prepara il report aziendale e la bozza di policy, oppure esporta i singoli registri.</p><div class="doc-grid doc-primary-grid">' +
    '<article class="card doc-card"><span class="doc-icon" aria-hidden="true">▤</span><h2>Fascicolo AI Act</h2><p class="muted">Anagrafica, sistemi, obblighi, gap, piano, formazione, policy ed evidenze.</p><div class="doc-actions"><button type="button" id="exportComplianceDossier">Stampa / salva PDF</button></div></article>' +
    '<article class="card doc-card">' +
    icon +
    '<h2>Policy interna sull’uso dell’IA</h2><p class="muted">Modello modificabile per strumenti, dati, verifiche e segnalazioni.</p><div class="doc-actions"><button id="preparePolicy" class="secondary">Prepara bozza</button><button id="exportPolicy" class="secondary">↓ Esporta bozza PDF</button></div></article></div><details class="card doc-exports"><summary>Esporta singoli registri (CSV o PDF)</summary><div class="doc-grid">'+card("systems")+card("tasks")+card("training")+'</div></details><p id="docNotice" role="status"></p><div id="policyArea" hidden class="card"><h2>Bozza modificabile</h2><textarea id="policyText" rows="17" aria-label="Testo della policy"></textarea><div class="doc-actions"><button id="savePolicy">Salva bozza</button><button class="secondary" id="closePolicy">Chiudi</button></div></div><details class="card doc-sources"><summary>Fonti normative ufficiali</summary><p class="muted">Verifica la versione applicabile alla data della valutazione.</p><div class="source-grid"><a class="source-card" target="_blank" rel="noopener noreferrer" href="https://eur-lex.europa.eu/eli/reg/2024/1689/oj?locale=it"><div class="source-art eu-art" aria-hidden="true">✦ EU ✦</div><div class="source-body"><small>GAZZETTA UFFICIALE UE</small><h3>Regolamento (UE) 2024/1689</h3><p>Il testo ufficiale dell’AI Act.</p><strong>Consulta il regolamento →</strong></div></a><a class="source-card" target="_blank" rel="noopener noreferrer" href="https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:32024R1689"><div class="source-art law-art" aria-hidden="true">§</div><div class="source-body"><small>EUR-LEX</small><h3>Testo e modifiche</h3><p>Consulta le informazioni legislative e le versioni disponibili.</p><strong>Apri EUR-Lex →</strong></div></a><a class="source-card" target="_blank" rel="noopener noreferrer" href="https://digital-strategy.ec.europa.eu/it/policies/regulatory-framework-ai"><div class="source-art guide-art" aria-hidden="true">◎</div><div class="source-body"><small>COMMISSIONE EUROPEA</small><h3>Guida all’AI Act</h3><p>Informazioni sull’applicazione del regolamento.</p><strong>Consulta la guida →</strong></div></a></div></details>';
  document
    .querySelectorAll("[data-csv]")
    .forEach((b) => (b.onclick = () => exportCSV(b.dataset.csv)));
  document
    .querySelectorAll("[data-pdf]")
    .forEach((b) => (b.onclick = () => exportPDF(b.dataset.pdf)));
  $("exportComplianceDossier").onclick = exportComplianceDossier;
  $("savePolicy").onclick = () => {
    if (managed && current.role === "viewer") return;
    const old = state.policyDraft;
    state.policyDraft = $("policyText").value;
    try {
      persist();
      $("docNotice").textContent = "Bozza salvata per questa organizzazione.";
    } catch {
      state.policyDraft = old;
      $("docNotice").textContent =
        "Salvataggio non riuscito: spazio locale insufficiente.";
    }
  };
  $("closePolicy").onclick = () => {
    $("policyArea").hidden = true;
  };
}

function openPolicyPreview(printNow = false) {
  const w = window.open("", "_blank");
  if (!w) {
    $("docNotice").textContent =
      "Consenti le finestre popup per visualizzare la policy.";
    return;
  }
  w.opener = null;
  const sections = [
    [
      "Strumenti autorizzati",
      "Usare soltanto gli strumenti approvati per le attività indicate nel registro. Prima di attivare una nuova funzione IA, chiedere conferma al referente.",
    ],
    [
      "Dati e riservatezza",
      "Seguire le regole interne sulla gestione delle informazioni. Verificare che account, finalità e dati siano autorizzati prima di inserire informazioni riservate. In caso di dubbio, usare dati sintetici o coinvolgere il referente.",
    ],
    [
      "Verifica degli output",
      "Controllare accuratezza, completezza e fonti degli output prima di usarli. Applicare i passaggi di verifica umana previsti per ciascun processo.",
    ],
    [
      "Quando coinvolgere il referente",
      "Segnalare al referente un nuovo strumento, un cambio di finalità, l’uso per decisioni che riguardano persone o un output sospetto.",
    ],
  ];
  const content =
    state.policyDraft != null
      ? '<section><div style="white-space:pre-wrap">' +
        esc(state.policyDraft) +
        "</div></section>"
      : sections
          .map(
            ([title, body]) =>
              "<section><h2>" +
              esc(title) +
              "</h2><p>" +
              esc(body) +
              "</p></section>",
          )
          .join("");
  w.document.write(
    '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bozza di policy interna | AI ACT</title><style> *{box-sizing:border-box}body{margin:0;padding:12px 24px;font:15px system-ui;color:#30264C;background:#fff}main{max-width:1000px;margin:auto}button{font:inherit;cursor:pointer;border:0;border-radius:9px;padding:12px 16px;background:linear-gradient(115deg,#E4EFFF,#D9C9F8);color:#30264C}h1{font-size:30px;margin:10px 0 18px}h2{font-size:17px;margin:0 0 16px}p{line-height:1.6}header{border-bottom:1px solid #E4EFFF;padding:14px 0 24px}section{padding:28px 0;border-bottom:1px solid #E4EFFF;break-inside:avoid}.draft{margin:18px 0;font-weight:700}@media print{button{display:none}body{padding:0}@page{margin:15mm}}</style></head><body><main><button id="printPolicy">Stampa o salva come PDF</button><header>' + printOrganizationLogo() + '<strong>AI ACT</strong><h1>Bozza di policy interna</h1><div>' +
      esc(current.name) +
      (current.kind ? " · " + esc(current.kind) : "") +
      " · " +
      new Date().toLocaleDateString("it-IT", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }) +
      (/demo/i.test(current.name) ? " · Dati simulati" : "") +
      '</div></header><p class="draft">Bozza da validare</p>' +
      content +
      "</main></body></html>",
  );
  w.document.close();
  w.document.getElementById("printPolicy").onclick = () => w.print();
  w.focus();
  if (printNow) w.print();
}
function bindPolicyPreview() {
  $("preparePolicy").onclick = () => openPolicyPreview();
  $("exportPolicy").onclick = () => openPolicyPreview(true);
  const editButton = document.createElement("button");
  editButton.className = "secondary";
  editButton.textContent = "Modifica bozza";
  editButton.onclick = () => {
    $("policyArea").hidden = false;
    $("policyText").value = state.policyDraft ?? policyTemplate();
    $("policyText").focus();
  };
  $("preparePolicy").after(editButton);
}
function journeyButton(label,target,secondary=false){
  return '<button type="button" class="'+(secondary?"secondary journey-secondary":"journey-primary")+'" data-journey-page="'+esc(target.page)+'" data-journey-system="'+esc(target.system||"")+'">'+esc(label)+'</button>';
}
function guidedJourneyHTML(){
  const j=journeyProgress(current),step=j.next<0?null:j.steps[j.next];
  return '<article class="card journey-hero"><div class="journey-eyebrow">PERCORSO DI ADEGUAMENTO</div><h2>Il tuo prossimo passo</h2><p class="muted">Tappe sempre accessibili, in base alle priorità.</p><div class="journey-next'+(j.urgent?' journey-urgent':'')+'"><div><span class="journey-kicker">'+(j.urgent?'ATTENZIONE PRIORITARIA':step?'PROSSIMO PASSO · '+(j.next+1)+' DI '+j.steps.length:'RIESAME PERIODICO')+'</span><h3>'+esc(step?step.title:"Rivedi il percorso")+'</h3><p>'+esc(j.reason)+'</p>'+(step?'<small>'+esc(step.detail)+'</small>':'')+'</div>'+journeyButton(j.target.action,j.target)+'</div><div class="journey-list-heading"><h3>Le tue tappe</h3><small>'+j.readyCount+' / '+j.steps.length+' con dati operativi presenti</small></div><ol class="journey-list">'+j.steps.map((s,i)=>'<li><button type="button" class="journey-step'+(i===j.next?' is-next':'')+'" data-journey-page="'+esc(s.page)+'" data-journey-system="'+esc(s.system)+'" '+(i===j.next?'aria-current="step"':'')+'><span class="journey-number">'+String(i+1).padStart(2,"0")+'</span><span class="journey-step-copy"><strong>'+esc(s.title)+'</strong><small>'+esc(i===j.next?"Apri per proseguire":s.detail)+'</small></span><span class="journey-status'+(s.ready?' has-data':'')+'">'+esc(i===j.next?'Consigliata · '+s.status:s.status)+'</span><span class="journey-arrow" aria-hidden="true">›</span></button></li>').join("")+'</ol><p class="journey-disclaimer">Le tappe indicano solo dati e attività registrati, non una certificazione né una verifica completa degli obblighi.</p></article>';
}
function guideDashboard(){
  if(current.id)return;
  const guide=document.createElement("section");guide.className="card journey-welcome";
  guide.innerHTML='<div class="journey-eyebrow">BENVENUTO IN AIO ACT</div><h2>Inizia dalla tua organizzazione</h2><p class="muted">Scegli lo spazio di lavoro per vedere il percorso personalizzato, registrare gli utilizzi dell’IA e capire quali verifiche affrontare.</p><div class="journey-actions"><button type="button" id="journeyChoose">Seleziona organizzazione</button>'+(!managed?'<button type="button" class="secondary" id="journeyCreate">Crea organizzazione</button>':'<button type="button" class="secondary" id="journeyManage">Gestisci organizzazioni</button>')+'</div><div class="journey-intro"><strong>01 · Conosci la tua organizzazione</strong><strong>02 · Registra e valuta gli usi IA</strong><strong>03 · Individua misure ed evidenze</strong></div><p class="journey-disclaimer">Nessuna organizzazione viene selezionata automaticamente. La guida non attesta la conformità legale.</p>';
  $("content").append(guide);
  $("journeyChoose").onclick=()=>{$("orgPicker")?.querySelector(".org-picker-trigger")?.focus();$("orgPicker")?.querySelector(".org-picker-trigger")?.click();};
  if($("journeyCreate"))$("journeyCreate").onclick=()=>{$("orgSelect").value="new";$("orgSelect").onchange();};
  if($("journeyManage"))$("journeyManage").onclick=()=>go("settings");
}
function mountJourneyNavigation(){
  if(!current.id)return;
  const root=$("content"),j=journeyProgress(current),index=j.steps.findIndex(s=>s.page===page||(page==="evidence"&&s.page==="docs"));
  if(index>=0){
    const s=j.steps[index],head=document.createElement("div");head.className="journey-page-strip";
    head.innerHTML='<div><span class="journey-kicker">TAPPA '+(index+1)+' DI '+j.steps.length+'</span><small>'+esc(s.description)+'</small></div>'+journeyButton("Torna al percorso",{page:"dashboard"},true);
    root.querySelector("h1")?.after(head);
    const footer=document.createElement("div");footer.className="card journey-footer";
    footer.innerHTML='<div><p class="muted">Salva le modifiche prima di proseguire.</p></div><div class="journey-actions">'+(index>0?journeyButton("← Tappa precedente",j.steps[index-1],true):"")+(index<j.steps.length-1?journeyButton("Continua: "+j.steps[index+1].title+" →",j.steps[index+1]):journeyButton("Rivedi il percorso",{page:"dashboard"}))+'</div>';
    if(page==="docs")footer.innerHTML=footer.innerHTML.replace('</div><div class="journey-actions">','</div><div class="journey-actions">'+journeyButton("Apri archivio evidenze",{page:"evidence"},true));
    root.append(footer);
  }
  root.querySelectorAll("[data-journey-page]").forEach(b=>b.onclick=()=>go(b.dataset.journeyPage,b.dataset.journeySystem||""));
}

function readLegacy() {
  try {
    const value = JSON.parse(localStorage.getItem("aio-act-v1"));
    if (Array.isArray(value?.systems) && Array.isArray(value?.tasks))
      return value;
  } catch {}
}

function prepareWorkspace(org) {
  const data = org.data;
  if (!Array.isArray(data.consultations)) {
    data.consultations = ["interviews", "survey"].flatMap((type) =>
      (Array.isArray(data[type]) ? data[type] : []).map((item) => ({
        ...item,
        type,
      })),
    );
  }
}

function consultationsHTML() {
  const rows = state.consultations
    .map(
      (record, index) =>
        "<tr><td>" +
        (record.type === "survey" ? "Survey" : "Intervista") +
        "</td><td>" +
        esc(record.name) +
        "</td><td>" +
        esc(record.note) +
        "</td><td>" +
        esc(record.status) +
        '</td><td><button class="secondary" data-consult-edit="' +
        index +
        '">Modifica</button> ' +
        '<button class="secondary" data-consult-delete="' +
        index +
        '">Elimina</button></td></tr>',
    )
    .join("");
  return `<div class="card">
    <p class="muted">Raccogli attività e risultati delle interviste e delle survey. I questionari si distribuiscono fuori da questo registro.</p>
    <form id="consultForm"><div class="toolbar">
      <label>Tipo<select name="type" required><option value="">Seleziona tipo</option><option value="interviews">Intervista</option><option value="survey">Survey</option></select></label>
      <label>Titolo<input name="name" required maxlength="150"></label>
      <label>Destinatari o esito<input name="note" required maxlength="500"></label>
      <label>Stato<select name="status" required><option value="">Seleziona stato</option><option>Da fare</option><option>In corso</option><option>Completato</option></select></label>
      <button>Salva rilevazione</button><button type="button" id="cancelConsult" class="secondary" hidden>Annulla</button>
    </div></form>
    <div class="scroll"><table><thead><tr><th>Tipo</th><th>Titolo</th><th>Destinatari o esito</th><th>Stato</th><th>Azioni</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function bindConsultations() {
  const form = $("consultForm");
  let editingIndex = null;
  const commit = (records) => {
    const previous = state.consultations;
    state.consultations = records;
    if (save()) render();
    else state.consultations = previous;
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (managed && current.role === "viewer") return;
    const value = Object.fromEntries(new FormData(form));
    value.name = value.name.trim(); value.note = value.note.trim();
    if (!["interviews","survey"].includes(value.type) || !value.name || !value.note || !consultationOptions.some(option => option[0] === value.status)) { alert("Seleziona tipo e stato e completa titolo e destinatari o esito."); return; }
    const rows = [...state.consultations];
    if (editingIndex === null) rows.push(value);
    else rows[editingIndex] = { ...rows[editingIndex], ...value };
    commit(rows);
  };
  document.querySelectorAll("[data-consult-edit]").forEach(
    (button) =>
      (button.onclick = () => {
        editingIndex = Number(button.dataset.consultEdit);
        const record = state.consultations[editingIndex];
        for (const field of ["type", "name", "note", "status"])
          form.elements[field].value = record[field] ?? "";
        form.elements.type.dispatchEvent(new Event("input", {bubbles:true}));
        form.elements.status.dispatchEvent(new Event("input", {bubbles:true}));
        $("cancelConsult").hidden = false;
        form.elements.name.focus();
      }),
  );
  $("cancelConsult").onclick = () => render();
  document.querySelectorAll("[data-consult-delete]").forEach(
    (button) =>
      (button.onclick = () => {
        if (!(managed && current.role === "viewer") && confirm("Eliminare questa rilevazione?"))
          commit(
            state.consultations.filter(
              (_, i) => i !== Number(button.dataset.consultDelete),
            ),
          );
      }),
  );
}

function renderAssessment() {
  const record = state.systems.find(item => item.id === assessmentSystem);
  const saved = record?.assessment;
  const readonly = managed && current.role === "viewer";
  const selected = (key, value) => saved?.[key] === value ? " selected" : "";
  return `<div class="card assessment-card">
    <p>Verifica quali obblighi approfondire e conserva la motivazione della decisione.</p>
    <form id="assessment">
      <label>Sistema del Registro IA<select name="system">
        <option value="">Screening senza salvataggio</option>
        ${state.systems.map(item => `<option value="${esc(item.id)}"${item === record ? " selected" : ""}>${esc(item.name)}</option>`).join("")}
      </select></label>
      <div class="assessment-grid">
        <label>Ruolo<select name="role" required><option value="">Seleziona ruolo</option><option value="unknown"${selected("role", "unknown")}>Da chiarire</option><option value="provider"${selected("role", "provider")}>Fornitore</option><option value="deployer"${selected("role", "deployer")}>Utilizzatore (deployer)</option></select></label>
        <label>Contesto principale<select name="scenario" required>
          <option value="">Seleziona contesto</option>
          <option value="prohibited"${selected("scenario", "prohibited")}>Possibile pratica vietata</option>
          <option value="annex1"${selected("scenario", "annex1")}>Prodotto regolamentato o componente di sicurezza</option>
          <option value="annex3"${selected("scenario", "annex3")}>Finalità dell’allegato III, es. selezione del personale</option>
          <option value="transparency"${selected("scenario", "transparency")}>Chatbot, deepfake o altri contenuti sintetici</option>
          <option value="other"${selected("scenario", "other")}>Altro o informazioni insufficienti</option>
        </select></label>
      </div>
      <label class="check-label"><input type="checkbox" name="transparency"${saved?.transparency ? " checked" : ""}> Interagisce direttamente con persone o genera contenuti</label>
      <div class="assessment-grid">
        <label>Responsabile<input name="owner" maxlength="150" value="${esc(saved?.owner)}" ${readonly ? "readonly" : ""}></label>
        <label>Data di riesame<input type="date" name="review" value="${esc(saved?.review)}" ${readonly ? "readonly" : ""}></label>
      </div>
      <label>Motivazione<textarea name="reason" rows="3" maxlength="1600" ${readonly ? "readonly" : ""}>${esc(saved?.reason)}</textarea></label>
      ${saved?.date ? `<p class="muted">Ultimo salvataggio ${esc(saved.date.slice(0, 10))}.</p>` : ""}
      <button type="submit">Verifica obblighi possibili</button>
      <div id="assessmentResult" aria-live="polite"></div>
      <p id="assessmentNotice" role="status"></p>
    </form>
    ${renderServerNormativePanel(record)}
    <div class="assessment-sources"><a href="${sources.consolidated}">AI Act consolidato</a> · <a href="${sources.amendment}">Digital Omnibus</a> · <a href="${sources.timeline}">Calendario UE</a> · <a href="${sources.transparency}">Guida alla trasparenza</a></div>
  </div>`;
}


function renderServerNormativePanel(record) {
  if (!managed || !current.id || !record) return "";
  return `<section class="card normative-server-card" id="normativeServerCard">
    <div class="normative-server-heading"><div><h2>Valutazione normativa strutturata</h2><p class="muted">Analisi deterministica eseguita e conservata sul server, collegata a questo sistema del Registro IA.</p></div><span class="normative-server-tag">Motore versionato</span></div>
    <div id="normativeServerContent" aria-live="polite"><p class="muted">Caricamento della valutazione...</p></div>
  </section>`;
}

function bindServerNormativeAssessment(system, form) {
  const panel = $("normativeServerContent");
  if (!panel) return;
  const orgId = current.id;
  const base = "orgs/" + encodeURIComponent(orgId) + "/normative-assessments";
  const readonly = current.role === "viewer";
  let active = null;
  let loading = false;
  const statusLabels = {
    applicable: "Applicabile da approfondire",
    not_applicable: "Non applicabile a questa regola",
    not_yet_applicable: "Applicazione futura",
    needs_information: "Informazioni mancanti",
    conditional: "Condizionato",
    review_required: "Revisione umana richiesta",
    deadline_passed: "Termine trascorso · verificare",
  };
  const safe = value => esc(value == null ? "" : String(value));
  const options = (items, selected = "") => '<option value="">Seleziona una risposta</option>' +
    items.map(([value, label]) => '<option value="' + safe(value) + '"' + (String(selected) === String(value) ? " selected" : "") + '>' + safe(label) + '</option>').join("");
  const questionControl = key => {
    if (key === "role") return options([["provider","Fornitore"],["deployer","Utilizzatore (deployer)"],["both","Entrambi"]]);
    if (key === "scenario") return options([["annex1","Allegato I · prodotti regolamentati"],["annex3","Allegato III · finalità specifiche"],["other","Altro / non determinato"]]);
    if (key === "companySize") return options([["sme","PMI"],["startup","Start-up"],["smc","Small mid-cap"],["other","Nessuna di queste / non applicabile"]]);
    if (key === "biasProcessingRole") return options([["provider","In qualità di provider"],["deployer","In qualità di deployer"],["both","In entrambi i ruoli"]]);
    if (key === "highRiskClassification") return options([["confirmed_high_risk","Sì, alto rischio confermato"],["confirmed_not_high_risk","No, valutazione documentata esclude l'alto rischio"]]);
    return options([["true","Sì"],["false","No"]]);
  };
  function renderStart() {
    panel.innerHTML = readonly
      ? '<p class="muted">Non sono ancora presenti valutazioni strutturate per questo sistema. Chiedi a un amministratore o collaboratore di avviarne una.</p>'
      : `<p>Avvia una valutazione con i dati dichiarati. Il motore propone una domanda alla volta e conserva ogni revisione.</p>
        <form id="normativeStartForm" class="normative-start-form">
          <div class="assessment-grid">
            <label>Ruolo dell’organizzazione
              <select name="role" required>
                ${options([["unknown","Da chiarire"],["provider","Fornitore"],["deployer","Utilizzatore (deployer)"],["both","Entrambi"]], form.elements.role.value || "unknown")}
              </select>
            </label>
            <label>Contesto principale
              <select name="scenario" required>
                ${options([["unknown","Da chiarire"],["annex1","Allegato I · prodotti regolamentati"],["annex3","Allegato III · finalità specifiche"],["other","Altro / non determinato"]], ["annex1","annex3","other"].includes(form.elements.scenario.value) ? form.elements.scenario.value : "unknown")}
              </select>
            </label>
          </div>
          <p class="field-help">La selezione del contesto è uno screening iniziale, non una classificazione legale definitiva.</p>
          <button type="submit">Avvia valutazione strutturata</button>
        </form>`;
    const start = $("normativeStartForm");
    if (start) start.onsubmit = async event => {
      event.preventDefault();
      if (loading) return;
      loading = true;
      const submit = start.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const created = await api(base, "POST", {
          role: start.elements.role.value,
          scenario: start.elements.scenario.value,
          systemId: system.id,
          facts: {},
        });
        active = await api(base + "/" + created.id);
        renderDetail();
      } catch (error) {
        panel.insertAdjacentHTML("afterbegin", '<p class="normative-error" role="alert">' + safe(error.message) + '</p>');
      } finally {
        loading = false;
        if (submit.isConnected) submit.disabled = false;
      }
    };
  }
  function renderDetail() {
    if (!active || !panel.isConnected) return;
    const result = active.result || {};
    const evaluations = Array.isArray(result.evaluations) ? result.evaluations : [];
    const next = result.nextQuestion;
    const unresolved = evaluations.some(item => item.status === "needs_information");
    const history = Array.isArray(active.versions) ? active.versions : [];
    const reviews = Array.isArray(active.reviews) ? active.reviews : [];
    const latestReview = reviews[0] || null;
    const changesRequested = latestReview?.assessmentVersion === active.version && latestReview?.outcome === "changes_requested";
    const rows = evaluations.map(item => {
      const legalLabels = { binding: "norma vincolante", non_binding: "orientamento non vincolante", reference_only: "testo di riferimento", draft_non_binding: "bozza non vincolante" };
      const sourceLinks = (item.sourceIds || []).map(id => NORMATIVE_SOURCE_BY_ID[id])
        .filter(source => source && source.official === true && typeof source.url === "string" && source.url.startsWith("https://"))
        .map(source => '<a href="' + safe(source.url) + '" target="_blank" rel="noopener noreferrer">' + safe(source.title) + ' · ' + safe(legalLabels[source.legalStatus] || "fonte ufficiale") + '</a>')
        .join(" · ");
      return `<details class="normative-rule">
        <summary><span>${safe(item.title)}</span><span class="normative-status">${safe(statusLabels[item.status] || item.status)}</span></summary>
        <p>${safe(item.reason)}</p>
        <p class="field-help">Disposizioni: ${safe((item.provisions || []).join(", ") || "da verificare")} · Stato del dato: ${safe(item.evidenceStatus || "missing")}</p>
        ${sourceLinks ? '<p class="field-help">Fonti ufficiali: ' + sourceLinks + '</p>' : ""}
        ${item.appliesFrom ? '<p class="field-help">Decorrenza: ' + safe(item.appliesFrom) + '</p>' : ""}
        ${item.deadline ? '<p class="field-help">Termine: ' + safe(item.deadline) + '</p>' : ""}
        ${item.requiresHumanReview ? '<p class="normative-review-note">Richiede revisione umana.</p>' : ""}
      </details>`;
    }).join("");
    panel.innerHTML = `<div class="normative-meta">
      <span>Versione ${safe(active.version)}</span><span>Registro ${safe(active.registryVersion)}</span><span>Motore ${safe(active.engineVersion)}</span><span>Fonti revisionate il ${safe(NORMATIVE_REGISTRY_REVIEWED_AT)}</span><span>Valutata il ${safe(result.evaluatedAt || "")}</span>
    </div>
    <p class="normative-review-note">Stato: ${active.reviewStatus === "reviewed" ? "Revisionata da una persona" : "Non ancora revisionata"}. Le risposte sono dichiarazioni, non evidenze verificate. Nessun esito equivale a una certificazione o a una conclusione legale.</p>
    <div class="normative-rule-list">${rows || '<p class="muted">Nessun esito disponibile.</p>'}</div>
    ${changesRequested ? '<p class="normative-complete-note">Il revisore ha richiesto una nuova valutazione. Questa versione resta conservata nello storico.</p>' : active.reviewStatus === "reviewed" ? '<p class="normative-complete-note">Questa versione è stata esaminata da una persona. Le modifiche sono bloccate; per nuovi fatti avvia una nuova valutazione, mantenendo lo storico.</p>' : next ? `<form id="normativeAnswerForm" class="normative-question">
      <h3>Prossima informazione necessaria</h3><p>${safe(next.prompt)}</p>
      <label>La tua risposta<select name="answer" required>${questionControl(next.key)}</select></label>
      <p class="field-help">La risposta viene registrata come dichiarata e genera una nuova versione della valutazione.</p>
      ${readonly ? '<p class="muted">Il tuo ruolo consente la sola lettura.</p>' : '<button type="submit">Salva risposta e continua</button>'}
    </form>` : unresolved ? '<p class="normative-review-note">Restano informazioni mancanti, ma non è disponibile una domanda automatica per completarle. Non segnare questa valutazione come esaminata: richiede un approfondimento umano.</p>' : '<p class="normative-complete-note">Non risultano altre domande nel perimetro attualmente modellato. Verifica gli esiti e le informazioni mancanti con una persona competente.</p>'}
    ${!readonly && !next && !unresolved && active.reviewStatus === "unreviewed" && !changesRequested ? `<form id="normativeReviewForm" class="normative-question">
      <h3>Revisione umana</h3>
      <label>Nota del revisore<textarea name="note" minlength="10" maxlength="2000" required placeholder="Descrivi cosa hai esaminato o quali nuovi elementi sono necessari."></textarea></label>
      <p class="field-help">La revisione attesta l'esame umano di questa versione; non certifica la conformità legale.</p>
      <div class="normative-review-actions"><button type="submit" name="outcome" value="reviewed">Segna come esaminata</button><button type="submit" class="secondary" name="outcome" value="changes_requested">Richiedi nuova valutazione</button></div>
    </form>` : ""}
    ${!readonly && !next && !unresolved && (active.reviewStatus === "reviewed" || changesRequested) ? '<button type="button" class="secondary" id="newNormativeAssessment">Avvia nuova valutazione</button>' : ""}
    <details class="normative-history"><summary>Cronologia delle versioni (${history.length})</summary><ol>${history.map(item => '<li>Versione ' + safe(item.version) + ' · ' + safe(item.createdAt ? new Date(item.createdAt).toLocaleString("it-IT") : "") + ' · registro ' + safe(item.registryVersion) + ' · motore ' + safe(item.engineVersion) + '</li>').join("")}</ol></details>
    <details class="normative-history"><summary>Revisioni umane (${reviews.length})</summary><ol>${reviews.map(item => '<li>' + safe(item.outcome === "reviewed" ? "Esaminata" : "Nuova valutazione richiesta") + ' · versione ' + safe(item.assessmentVersion) + ' · ' + safe(new Date(item.createdAt).toLocaleString("it-IT")) + ' · ' + safe(item.note) + '</li>').join("")}</ol></details>
    <button type="button" class="secondary" id="reloadNormativeAssessment">Aggiorna valutazione</button>
    <p class="field-help">${safe(result.note || "")}</p>`;
    const reviewForm = $("normativeReviewForm");
    if (reviewForm) reviewForm.onsubmit = async event => {
      event.preventDefault();
      if (loading) return;
      const outcome = event.submitter?.value || "reviewed";
      const note = reviewForm.elements.note.value;
      if (note.trim().length < 10) return;
      loading = true;
      const submit = event.submitter || reviewForm.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await api(base + "/" + active.id + "/review", "POST", {
          assessmentVersion: active.version,
          outcome,
          note,
        });
        active = await api(base + "/" + active.id);
        renderDetail();
      } catch (error) {
        panel.insertAdjacentHTML("afterbegin", '<p class="normative-error" role="alert">' + safe(error.message) + '</p>');
      } finally {
        loading = false;
        if (submit.isConnected) submit.disabled = false;
      }
    };
    const newAssessment = $("newNormativeAssessment");
    if (newAssessment) newAssessment.onclick = () => {
      active = null;
      renderStart();
    };
    const answerForm = $("normativeAnswerForm");
    if (answerForm && !readonly) answerForm.onsubmit = async event => {
      event.preventDefault();
      if (loading) return;
      const answer = answerForm.elements.answer.value;
      if (!answer) return;
      loading = true;
      const submit = answerForm.querySelector('[type="submit"]');
      submit.disabled = true;
      const patch = { expectedVersion: active.version };
      if (next.key === "role" || next.key === "scenario") patch[next.key] = answer;
      else patch.facts = { [next.key]: ["companySize", "biasProcessingRole", "highRiskClassification"].includes(next.key) ? answer : answer === "true" };
      try {
        await api(base + "/" + active.id, "PATCH", patch);
        active = await api(base + "/" + active.id);
        renderDetail();
      } catch (error) {
        panel.insertAdjacentHTML("afterbegin", '<p class="normative-error" role="alert">' + safe(error.message) + '</p>');
      } finally {
        loading = false;
        if (submit.isConnected) submit.disabled = false;
      }
    };
    $("reloadNormativeAssessment").onclick = load;
  }
  async function load() {
    if (loading || !panel.isConnected) return;
    loading = true;
    try {
      const list = await api(base + "?systemId=" + encodeURIComponent(system.id));
      if (!panel.isConnected) return;
      if (!list.length) {
        active = null;
        renderStart();
      } else {
        const candidate = list.find(item => item.reviewStatus === "unreviewed" && item.nextQuestion) || list.find(item => item.reviewStatus === "unreviewed") || list[0];
        active = await api(base + "/" + candidate.id);
        renderDetail();
      }
    } catch (error) {
      panel.innerHTML = '<p class="normative-error" role="alert">' + safe(error.message) + '</p>';
    } finally {
      loading = false;
    }
  }
  load();
}

function bindAssessment() {
  const form = $("assessment");
  const resultBox = $("assessmentResult");
  const notice = $("assessmentNotice");
  const readonly = managed && current.role === "viewer";
  const system = state.systems.find(item => item.id === assessmentSystem);
  const context = () => ({role:form.elements.role.value,scenario:form.elements.scenario.value,transparency:form.elements.transparency.checked});
  const renderResult = (result, previous = {}, showSave = false) => {
    const checks = assessmentChecks(form.elements.scenario.value, form.elements.role.value, form.elements.transparency.checked);
    resultBox.innerHTML = `<h2>${esc(result.title)}</h2><ul>${result.next.map(value => `<li>${esc(value)}</li>`).join("")}</ul>
      <p class="muted">Esito orientativo. Fonti verificate il ${esc(result.checked)} · registro ${esc(result.registryVersion)}.</p>
      <fieldset><legend>Verifiche ed evidenze</legend>${checks.map(check => {
        const evidence = previous[check.id];
        return `<div class="evidence-row">
          <label class="check-label"><input name="done-${check.id}" type="checkbox" ${evidence?.done ? "checked" : ""} ${readonly ? "disabled" : ""}> ${esc(check.label)}</label>
          <label>Riferimento all’evidenza<input name="evidence-${check.id}" maxlength="500" value="${esc(evidence?.reference)}" placeholder="Es. procedura interna, versione o riferimento" ${readonly ? "readonly" : ""}></label>
        </div>`;
      }).join("")}</fieldset>
      ${system && !readonly && showSave ? '<button id="saveAssessment" type="button">Salva valutazione nella scheda</button>' : ""}`;
    if (!$("saveAssessment")) return;
    $("saveAssessment").onclick = () => {
      for (const key of ["owner", "review", "reason"]) {
        const field = form.elements[key];
        if (!field.value.trim()) {
          notice.textContent = "Completa responsabile, data di riesame e motivazione per salvare.";
          field.focus();
          return;
        }
      }
      const previousAssessment = system.assessment;
      const previousHistory = system.assessmentHistory;
      const changed = previousAssessment && (previousAssessment.role !== context().role || previousAssessment.scenario !== context().scenario || Boolean(previousAssessment.transparency) !== context().transparency);
      if (changed) system.assessmentHistory = [...(Array.isArray(previousHistory) ? previousHistory : []), previousAssessment];
      system.assessment = {
        role: form.elements.role.value, scenario: form.elements.scenario.value,
        transparency: form.elements.transparency.checked, title: result.title,
        owner: form.elements.owner.value.trim(), review: form.elements.review.value,
        reason: form.elements.reason.value.trim(), date: new Date().toISOString(),
        sourceDate: result.checked, registryVersion: result.registryVersion,
        evidence: Object.fromEntries(checks.map(check => [check.id, {
          label: check.label, done: form.elements["done-" + check.id].checked,
          reference: form.elements["evidence-" + check.id].value.trim()
        }]))
      };
      if (!save()) {
        if (previousAssessment === undefined) delete system.assessment; else system.assessment = previousAssessment;
        if (previousHistory === undefined) delete system.assessmentHistory; else system.assessmentHistory = previousHistory;
        return;
      }
      notice.textContent = managed ? "Valutazione pronta. Premi Salva modifiche sul server per sincronizzarla." : "Valutazione salvata nel Registro IA.";
    };
  };
  form.elements.system.onchange = () => {
    assessmentSystem = form.elements.system.value;
    render();
  };
  const showResult = () => {
    const result = assess(Object.fromEntries(new FormData(form)));
    if (result) {
      renderResult(result, assessmentEvidence(system?.assessment, context()), true);
      const saved = system?.assessment;
      if (saved && (saved.role !== context().role || saved.scenario !== context().scenario || Boolean(saved.transparency) !== context().transparency)) notice.textContent = "Contesto modificato: ricontrolla tutte le evidenze. Al salvataggio la valutazione precedente sarà conservata nella copia JSON.";
    }
  };
  form.onsubmit = event => { event.preventDefault(); showResult(); };
  for (const key of ["role", "scenario", "transparency"]) {
    form.elements[key].onchange = () => { resultBox.replaceChildren(); notice.textContent = ""; };
  }
  if (system?.assessment) showResult();
  if (managed && current.id && system) bindServerNormativeAssessment(system, form);
}


let endpointAvailable = false;
let credentials;
let busy = false;

async function api(path, method = "GET", data) {
  const response = await fetch("./api/" + path, {
    method,
    cache: "no-store",
    ...(data === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || "Richiesta non riuscita."), {status:response.status});
  return result;
}

function updateAccountStatus(message) {
  const bar = $("accountStatus");
  bar.hidden = !managed && !message;
  bar.replaceChildren();
  if (message) bar.append(document.createTextNode(message + " "));
  if (managed && current?.id) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = busy
      ? "Operazione in corso…"
      : dirty
        ? "Salva modifiche sul server"
        : "Dati sincronizzati";
    button.disabled = busy || !dirty;
    button.onclick = saveManaged;
    bar.append(button);
  }
  $("modeLabel").textContent = managed ? "Area con account" : "Modalità locale";
}

async function saveManaged() {
  if (busy || !dirty) return;
  busy = true;
  updateAccountStatus();
  // Snapshot independent of nested data edited while the request is in flight.
  const payload = JSON.parse(JSON.stringify(workspacePayload(current)));
  try {
    const { version } = await api("orgs/" + current.id, "PUT", {
      ...payload,
      version: current.version,
      keepDocument: !!(payload.visura && !payload.visuraData),
    });
    current.version = version;
    const listEntry = orgs.find((item) => item.id === current.id);
    if (listEntry) {listEntry.name=payload.name;listEntry.displayName=payload.displayName;}
    syncOrg();
    if (JSON.stringify(workspacePayload(current)) === JSON.stringify(payload)) {
      delete current.visuraData;
      dirty = false;
    }
    updateAccountStatus("Salvataggio completato.");
  } catch (error) {
    updateAccountStatus(error.message);
  } finally {
    busy = false;
    if ($("accountStatus").lastChild?.tagName === "BUTTON") {
      const button = $("accountStatus").lastChild;
      button.textContent = dirty
        ? "Salva modifiche sul server"
        : "Dati sincronizzati";
      button.disabled = !dirty;
    }
  }
}

function workspacePayload(org) {
  const { version, role, ...payload } = org;
  return payload;
}

function canLeave() {
  return (
    !busy &&
    (!dirty || confirm("Abbandonare le modifiche non salvate sul server?"))
  );
}

async function switchManaged(id, destination = "dashboard") {
  if (!canLeave()) {
    syncOrg();
    return;
  }
  busy = true;
  try {
    const next = await api("orgs/" + id);
    prepareWorkspace(next);
    current = next;
    state = next.data;
    dirty = false;
    syncOrg();
    $("messages").replaceChildren();
    $("question").value = "";
    go(destination);
    updateAccountStatus();
  } catch (error) {
    syncOrg();
    updateAccountStatus(error.message);
  } finally {
    busy = false;
    const button = $("accountStatus").lastChild;
    if (button?.tagName === "BUTTON" && dirty) {
      button.disabled = false;
      button.textContent = "Salva modifiche sul server";
    }
  }
}

async function enterManaged() {
  const list = await api("orgs");
  const next = { id: "", name: "", data: { systems: [], tasks: [] } };
  prepareWorkspace(next);
  managed = true;
  dirty = false;
  orgs = list;
  current = next;
  state = next.data;
  syncOrg();
  $("messages").replaceChildren();
  $("question").value = "";
  go(list.length ? "dashboard" : "settings");
  updateAccountStatus();
}

function downloadWorkspace() {
  const payload = workspacePayload(current);
  const download = (data) => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "copilota-workspace.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (!managed || !payload.visura || payload.visuraData)
    return download(payload);
  fetch("./api/orgs/" + current.id + "/document")
    .then(async (response) => {
      if (!response.ok) throw new Error("Documento non disponibile.");
      const blob = await response.blob();
      const reader = new FileReader();
      reader.onload = () => download({ ...payload, visuraData: reader.result });
      reader.onerror = () =>
        updateAccountStatus("Impossibile esportare il documento.");
      reader.readAsDataURL(blob);
    })
    .catch((error) => updateAccountStatus(error.message));
}

async function renderAudit() {
  const content = $("content");
  content.innerHTML = `
    <h1>Registro attività</h1>
    <p class="muted">Storico delle operazioni registrate per l’organizzazione attiva. Le modifiche ai dati non vengono copiate nel registro: sono salvati soltanto metadati essenziali.</p>
    <div id="auditIntegrity" class="card" role="status">Verifica del registro in corso…</div>
    <div id="auditEvents" class="card"><p class="muted">Caricamento eventi…</p></div>
    <p class="muted">La verifica controlla la continuità della catena di hash applicativa. Non costituisce una certificazione e non protegge da modifiche dirette al database o da un amministratore dell’infrastruttura.</p>
  `;
  try {
    const result = await api("orgs/" + encodeURIComponent(current.id) + "/audit?limit=50");
    const integrity = content.querySelector("#auditIntegrity");
    if (!integrity || !content.contains(integrity)) return;
    integrity.textContent = result.integrity.valid
      ? "Integrità della catena verificata · " + result.integrity.eventsChecked + " eventi controllati."
      : "Attenzione: anomalia di integrità alla sequenza " + result.integrity.invalidSequence + ".";
    integrity.classList.add(result.integrity.valid ? "audit-integrity-ok" : "audit-integrity-warning");
    const labels = {
      "organization.created": "Organizzazione creata",
      "organization.deleted": "Organizzazione eliminata",
      "workspace.updated": "Workspace aggiornato",
      "membership.invitation_accepted": "Invito accettato",
      "membership.removed": "Membro rimosso",
      "membership.role_changed": "Ruolo del membro modificato",
      "invitation.created": "Invito creato",
      "invitation.revoked": "Invito revocato",
      "invitation.delivery_failed": "Invio invito non riuscito",
      "normative.assessment.created": "Valutazione normativa creata",
      "normative.assessment.updated": "Valutazione normativa aggiornata",
      "normative.assessment.reviewed": "Valutazione normativa esaminata",
      "normative.assessment.changes_requested": "Nuova valutazione normativa richiesta",
    };
    const eventsBox = content.querySelector("#auditEvents");
    if (!eventsBox) return;
    const events = Array.isArray(result.events) ? result.events : [];
    eventsBox.innerHTML = events.length
      ? '<div class="scroll"><table><thead><tr><th>Data e ora</th><th>Operazione</th><th>Dettagli</th><th>Riferimento</th></tr></thead><tbody>' +
        events.map(event => {
          const metadata = event.metadata || {};
          const details = Number.isInteger(metadata.assessmentVersion)
            ? "Valutazione v" + metadata.assessmentVersion + " · " + (metadata.outcome === "reviewed" ? "esaminata" : "nuova valutazione richiesta")
            : Array.isArray(metadata.changedFields)
              ? "Campi: " + metadata.changedFields.join(", ")
              : metadata.role
              ? "Ruolo: " + metadata.role
              : Number.isInteger(metadata.toVersion)
                ? "Versione " + metadata.fromVersion + " → " + metadata.toVersion
                : Number.isInteger(metadata.version)
                  ? "Versione " + metadata.version
                  : "";
          return '<tr><td>' + esc(new Date(event.occurredAt).toLocaleString("it-IT")) +
            '</td><td>' + esc(labels[event.action] || event.action) +
            '</td><td>' + esc(details || "Operazione registrata") +
            '</td><td><code title="' + esc(event.eventHash) + '">' + esc(event.eventId) +
            '</code></td></tr>';
        }).join("") +
        '</tbody></table></div>'
      : '<p class="muted">Nessuna operazione registrata per questa organizzazione.</p>';
  } catch (error) {
    const integrity = content.querySelector("#auditIntegrity");
    const eventsBox = content.querySelector("#auditEvents");
    if (integrity) integrity.textContent = error.message || "Registro attività non disponibile.";
    if (eventsBox) eventsBox.replaceChildren();
  }
}

function renderSettings() {
  $("content").innerHTML = `<h1>Dati e account</h1><p class="muted">Gestisci il tuo spazio di lavoro, gli accessi e la conservazione dei dati.</p><div class="settings-grid">
  <article class="card settings-card"><span class="step-icon" aria-hidden="true">▤</span><h2>La tua organizzazione</h2><p><strong>${esc(current.name)}</strong></p><p class="muted">Consulta e aggiorna i dati aziendali e i referenti.</p><button id="settingsProfile">Gestisci organizzazione</button></article>
  <article class="card settings-card"><span class="step-icon" aria-hidden="true">◎</span><h2>Salvataggio dei dati</h2><p><strong>${managed ? "Archivio sul server" : "Archivio locale nel browser"}</strong></p><p class="muted">${managed ? "Usa Salva modifiche sul server per sincronizzare il workspace." : "I dati sono salvati su questo dispositivo. Conserva una copia prima di cancellare i dati del sito."}</p><span class="pill">${managed ? (dirty ? "Modifiche da salvare" : "Nessuna modifica in attesa") : "Modalità locale"}</span></article>
  <article class="card settings-card"><span class="step-icon" aria-hidden="true">◇</span><h2>Riservatezza e accessi</h2><p class="muted">Gli account sul server consentono di gestire gli accessi autorizzati. Evita dati riservati nelle domande al Copilota.</p><button id="settingsAccess" class="secondary">Gestisci accesso</button></article></div>
  <section id="accountPanel" class="card settings-panel"></section><details class="card technical-tools"><summary>Strumenti avanzati · trasferimento e copie dei dati</summary><p class="muted">Usa questa funzione solo per trasferire il workspace o conservarne una copia. Il file può contenere informazioni riservate.</p>${current?.id ? '<button id="exportWorkspace" class="secondary">Scarica copia dei dati</button>' : ""}</details>${managed ? '<button id="logout" class="secondary">Esci dall’account</button>' : ""}`;
  $("settingsProfile").onclick = () => go("profile");
  if (!current.id) $("settingsProfile").disabled = true;
  $("settingsAccess").onclick = () => $("accountPanel").scrollIntoView({behavior:"smooth",block:"start"});
  if ($("exportWorkspace")) $("exportWorkspace").onclick = downloadWorkspace;
  if (!managed) {
    const tools = $("content").querySelector(".technical-tools");
    const block = document.createElement("div");
    block.innerHTML = `<form id="restoreLocal"><div class="backup-file-picker"><span class="org-logo-label">Ripristina una copia JSON</span><div class="org-logo-controls"><button type="button" class="org-logo-upload" id="backupFileChoose" aria-describedby="backupFileHelp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><span id="backupFileChooseText">Carica copia JSON</span></button><span class="org-logo-filename" id="backupFileName" role="status">Nessun file selezionato</span></div><input type="file" name="file" accept=".json,application/json" aria-label="Ripristina una copia JSON" hidden><small id="backupFileHelp" class="muted">JSON · massimo 8 MB</small></div><button type="submit" class="secondary">Importa come nuova organizzazione</button></form><p id="localDataNotice" role="status"></p>${current.id ? '<button type="button" class="secondary" id="deleteLocalOrg">Elimina organizzazione locale</button>' : ""}`;
    tools.append(block);
    const restoreForm = $("restoreLocal");
    const backupInput = restoreForm.elements.file;
    const backupChoose = $("backupFileChoose");
    const backupChooseText = $("backupFileChooseText");
    const backupName = $("backupFileName");
    const updateBackupSelection = () => {
      const file = backupInput.files[0];
      backupName.textContent = file ? file.name : "Nessun file selezionato";
      backupChooseText.textContent = file ? "Sostituisci file" : "Carica copia JSON";
    };
    backupChoose.onclick = () => backupInput.click();
    backupInput.onchange = () => {
      updateBackupSelection();
      $("localDataNotice").textContent = "";
    };
    restoreForm.onsubmit = async event => {
      event.preventDefault();
      const form = event.target, button = form.querySelector('button[type="submit"]'), notice = $("localDataNotice");
      if (!backupInput.files.length) {
        notice.textContent = "Seleziona un file JSON non superiore a 8 MB.";
        backupChoose.focus();
        return;
      }
      button.disabled = true;
      backupChoose.disabled = true;
      try {
        const file = form.elements.file.files[0];
        if (!file || file.size > 8*1024*1024) throw new Error("Seleziona un file JSON non superiore a 8 MB.");
        const data = validateWorkspaceBackup(JSON.parse(await file.text()));
        if (managed) throw new Error("Modalità di archiviazione cambiata. Ripeti l’operazione.");
        const copy = {...data,id:crypto.randomUUID()}; prepareWorkspace(copy);
        const previous = orgs;
        orgs = [...orgs,copy];
        if (!save()) { orgs = previous; throw new Error("Copia non importata: archivio locale pieno o non disponibile."); }
        syncOrg(); form.reset(); updateBackupSelection(); notice.textContent = "Copia importata. Selezionala dal menu delle organizzazioni.";
      } catch (error) { notice.textContent = "Importazione non riuscita: " + error.message; }
      finally { button.disabled = false; backupChoose.disabled = false; }
    };
    if ($("deleteLocalOrg")) $("deleteLocalOrg").onclick = () => {
      if (managed || !current.id || !confirm("Eliminare definitivamente "+current.name+" da questo browser? Scarica prima una copia JSON se vuoi conservarne i dati.")) return;
      const previousOrgs = orgs, previousCurrent = current;
      orgs = orgs.filter(org => org.id !== current.id);
      current = {id:"",name:"",data:{systems:[],tasks:[],consultations:[]}}; state = current.data;
      if (!save()) { orgs = previousOrgs; current = previousCurrent; state = current.data; return; }
      $("messages").replaceChildren(); $("question").value = ""; $("chat").hidden = true;
      syncOrg(); go("settings");
    };
  }
  if ($("logout"))
    $("logout").onclick = async () => {
      if (!canLeave()) return;
      try {
        await api("logout", "POST");
        dirty = false;
        location.reload();
      } catch (error) {
        updateAccountStatus(error.message);
      }
    };
  const panel = $("accountPanel");
  if (!managed) {
    panel.innerHTML = '<div class="account-settings-intro"><div><h2>Accesso e collaborazione</h2><p class="muted">'+(endpointAvailable?'Accedi con un account verificato per gestire le organizzazioni sul server.':'La versione locale conserva i dati nel browser. L’area account richiede il server configurato.')+'</p></div><div class="account-controls"><button type="button" class="secondary" data-account-view="login">Accedi</button><button type="button" data-account-view="register">Registrati</button></div></div>';
    return;
  }
  panel.innerHTML = `<h2>Organizzazioni</h2><p>Account ${esc(credentials.email)}${current.role ? " · " + esc(roleLabel(current.role)) : ""}</p>
    <form id="newServerOrg"><label>Denominazione<input name="name" required maxlength="150"></label><button>Crea organizzazione</button></form>
    <form id="importWorkspace"><label>Importa una copia da JSON<input name="file" type="file" accept=".json,application/json" required></label><button>Importa come nuova organizzazione</button></form>
    ${
      current.role === "owner"
        ? `<h2>Team e permessi</h2><div id="memberList"></div><div class="account-team-box"><h3>Invita un collaboratore</h3><p class="muted">L’invito è valido 7 giorni e può essere accettato soltanto con l’email verificata del destinatario.</p><form id="inviteForm"><label>Email<input name="email" type="email" required maxlength="254"></label><label>Ruolo<select name="role" required><option value="">Seleziona ruolo</option><option value="editor">Collaboratore</option><option value="viewer">Lettore</option></select></label><button type="submit">Invia invito</button></form><div id="invitationList"></div><p id="invitationNotice" role="status"></p></div>
    <form id="memberForm"><label>Email di un membro dell’organizzazione<input name="email" type="email" required></label>
    <label>Permesso<select name="role"><option value="editor">Collaboratore</option><option value="viewer">Lettore</option><option value="remove">Revoca</option></select></label>
    <button>Aggiorna accesso</button></form><p><button id="deleteOrg" class="secondary">Elimina organizzazione</button></p>`
        : ""
    }`;
  const create = async (payload) => {
    if (!canLeave()) return;
    const id = (await api("orgs", "POST", payload)).id;
    orgs = await api("orgs");
    dirty = false;
    await switchManaged(id);
  };
  $("newServerOrg").onsubmit = async (event) => {
    event.preventDefault();
    await runForm(event.target, () =>
      create({
        name: new FormData(event.target).get("name"),
        data: { systems: [], tasks: [] },
      }),
    );
  };
  $("importWorkspace").onsubmit = async (event) => {
    event.preventDefault();
    await runForm(event.target, async () => {
      const file = event.target.elements.file.files[0];
      if (file.size > 8 * 1024 * 1024) throw new Error("File troppo grande.");
      await create(JSON.parse(await file.text()));
    });
  };
  if ($("memberForm")) {
    const id = current.id;
    const refresh = async () => {
      const rows = await api("orgs/" + id + "/members");
      if (current.id !== id || !$("memberList")) return;
      $("memberList").innerHTML =
        "<ul>" +
        rows
          .map(
            (row) =>
              "<li>" +
              esc(row.email) +
              " · " +
              esc(roleLabel(row.role)) +
              "</li>",
          )
          .join("") +
        "</ul>";
    };
    refresh().catch((error) => updateAccountStatus(error.message));
    const refreshInvitations = async () => {
      const rows = await api("orgs/"+id+"/invitations");
      if (current.id !== id || !$("invitationList")) return;
      $("invitationList").innerHTML = rows.length ? '<h3>Inviti in attesa</h3><ul class="account-invites">'+rows.map(row=>'<li><span><strong>'+esc(row.email)+'</strong><small>'+esc(roleLabel(row.role))+' · scade il '+esc(new Date(row.expires).toLocaleDateString("it-IT"))+'</small></span><button type="button" class="secondary" data-revoke-invite="'+esc(row.id)+'">Revoca</button></li>').join("")+'</ul>' : '<p class="muted">Nessun invito in attesa.</p>';
      $("invitationList").querySelectorAll("[data-revoke-invite]").forEach(button=>button.onclick=async()=>{
        if(current.id!==id || !confirm("Revocare questo invito?"))return;
        button.disabled=true;
        try{await api("orgs/"+id+"/invitations","DELETE",{id:button.dataset.revokeInvite});await refreshInvitations();}catch(error){updateAccountStatus(error.message);button.disabled=false;}
      });
    };
    refreshInvitations().catch(error=>updateAccountStatus(error.message));
    $("inviteForm").onsubmit=async event=>{
      event.preventDefault(); const form=event.target;
      await runForm(form,async()=>{
        await api("orgs/"+id+"/invitations","POST",Object.fromEntries(new FormData(form)));
        if(current.id!==id || !form.isConnected)return;
        form.reset();$("invitationNotice").textContent="Invito inviato.";
        await refreshInvitations();
      });
    };
    $("memberForm").onsubmit = async (event) => {
      event.preventDefault();
      await runForm(event.target, async () => {
        await api(
          "orgs/" + id + "/members",
          "PUT",
          Object.fromEntries(new FormData(event.target)),
        );
        await refresh();
      });
    };
    $("deleteOrg").onclick = async () => {
      if (
        !canLeave() ||
        !confirm(
          "Eliminare definitivamente l’organizzazione e i suoi dati attivi?",
        )
      )
        return;
      try {
        await api("orgs/" + id, "DELETE");
        await enterManaged();
      } catch (error) {
        updateAccountStatus(error.message);
      }
    };
  }
}

function roleLabel(role) {
  return {
    owner: "Amministratore",
    editor: "Collaboratore",
    viewer: "Lettore",
  }[role];
}

async function runForm(form, action) {
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    await action();
  } catch (error) {
    updateAccountStatus(error.message);
  } finally {
    button.disabled = false;
  }
}

function render() {
  closeFloatingMenu();
  accountUI.renderBar();
  applyJourneyAccess();
  if (!current.id && page !== "settings") {
    const section = titles[page] || "Dashboard";
    if (page === "dashboard") {
      $("content").innerHTML = '<h1>Dashboard</h1>';
    } else {
      $("content").innerHTML = '<h1>'+esc(section)+'</h1><div class="card" style="max-width:720px;margin:24px auto;padding:30px"><h2>Seleziona un’organizzazione</h2><p class="muted">Per aprire '+esc(section)+' scegli lo spazio di lavoro. Nessuna organizzazione viene selezionata automaticamente.</p><div id="workspaceChoices" class="workspace-choices"></div></div>';
      for (const option of $("orgSelect").options) {
        if (!option.value) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary";
        button.textContent = option.textContent;
        button.onclick = () => {
          $("orgSelect").value = option.value;
          $("orgSelect").onchange();
        };
        $("workspaceChoices").append(button);
      }
      if (managed && !orgs.length) {
        const button = document.createElement("button");
        button.textContent = "Gestisci organizzazioni";
        button.onclick = () => go("settings");
        $("workspaceChoices").append(button);
      }
    }
    $("crumb").textContent = section;
    $("copilot").hidden = true;
    $("chat").hidden = true;
    document.querySelectorAll("nav button[data-page]").forEach(b=>{
      const active = b.dataset.page === page;
      b.classList.toggle("active",active);
      if (active) b.setAttribute("aria-current","page");
      else b.removeAttribute("aria-current");
    });
    updateTopbarActive();
    if (page === "dashboard") guideDashboard();
    return;
  }
  $("copilot").hidden = !current.id || page === "advisor" || page === "dashboard";
  if (page === "settings") renderSettings();
  else if (page === "audit") renderAudit();
  else if (page === "advisor") renderAdvisor();
  else if (page === "compliance") renderCompliance();
  else if (page === "evidence") renderComplianceEvidence();
  else if (page === "docs") {
    renderDocuments();
    bindPolicyPreview();
  } else if (extraTitles[page]) renderExtra();
  else renderCore();
  enhanceForms();
  if (page === "dashboard") guideDashboard();
  mountJourneyNavigation();
  applyJourneyAccess();
  if (managed && current.role === "viewer") {
    for (const selector of [
      "#add",
      "[data-edit]",
      "[data-delete]",
      "[data-consult-edit]",
      "[data-consult-delete]",
      "[data-remove]",
      "[data-training-edit]",
      "#extraform",
      "#consultForm",
      "#savePolicy",
      "#visuraRemove",
      "#orgLogoRemove",
      "#orgLogoChoose",
      "#profileform button[type=submit]",
      "#profileform button:not([type])",
      "#profileform input",
      "#profileform select",
      "#profileform .dropzone",
      '[data-start="census"]',
      '[data-start="hr"]',
    ]) {
      document.querySelectorAll(selector).forEach((node) => {
        node.inert = true;
      });
    }
  }
  document.querySelectorAll("nav button[data-page]").forEach((button) => {
    const active = button.dataset.page === page;
    button.classList.toggle("active", active);
    if (active) {
      button.setAttribute("aria-current", "page");
     } else button.removeAttribute("aria-current");
  });
  updateTopbarActive();
  $("crumb").textContent = titles[page] || "";
  $("copilot").textContent = "AIO Advisor";
  if ($("enableAI"))
    $("enableAI").hidden = !(managed && credentials?.aiEnabled && current.id);
}

function askGuide(question) {
  if (guideBusy) return;
  $("question").value = question;
  $("chat").hidden = false;
  $("chatForm").requestSubmit();
}
$("chatForm").onsubmit = async (event) => {
  event.preventDefault();
  if (guideBusy) return;
  const input = $("question"), question = input.value.trim();
  if (!question) return;
  const id = current.id;
  if (guideContext.org !== id) guideContext = {org:id,topic:""};
  input.value = "";
  $("chat").hidden = false;
  const messages = $("messages");
  const add = (value, className) => {
    const node = document.createElement("div");
    node.className = className;
    node.textContent = value;
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
    return node;
  };
  const button = (label, handler) => {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "secondary";
    node.textContent = label;
    node.onclick = handler;
    return node;
  };
  const references = items => {
    if (!items?.length) return;
    const links = document.createElement("div");
    links.className = "guide-sources";
    for (const [label,url] of items) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      links.append(link);
    }
    messages.append(links);
  };
  add(question, "bubble mine");
  const generative = Boolean(managed && id && credentials?.aiEnabled && $("aiConsent").checked);
  $("chatMode").textContent = generative ? "Copilota generativo" : "Guida AI Act · guida locale";
  if (!generative) {
    const reply = localCopilot(question, state, guideContext.topic);
    guideContext = {org:id,topic:reply.topic};
    add(reply.text, "bubble");
    messages.append(button(reply.action, () => {
      $("chat").hidden = true;
      go(reply.page);
    }));
    references(reply.references);
    if (reply.reviewed) { const note = document.createElement("small"); note.className = "muted"; note.textContent = "Riferimenti della guida · revisione " + reply.reviewed.split("-").reverse().join("/") + " · registro " + reply.registryVersion; messages.append(note); }
    if (reply.suggestions?.length) {
      const options = document.createElement("div");
      options.className = "guide-suggestions";
      reply.suggestions.forEach(text => options.append(button(text, () => askGuide(text))));
      messages.append(options);
    }
    messages.scrollTop = messages.scrollHeight;
    return;
  }
  guideBusy = true;
  const submit = $("chatForm").querySelector("button");
  submit.disabled = true;
  const pending = add("Sto elaborando la domanda…", "bubble");
  try {
    const result = await api("orgs/" + id + "/copilot", "POST", { question });
    if (!managed || current.id !== id) return;
    pending.textContent = result.answer;
    references([["Fonti ufficiali UE",sources.guidance]]);
  } catch (error) {
    if (current.id === id) pending.textContent = "Copilota non disponibile: " + error.message + " Puoi disattivare il Copilota generativo e usare la guida locale.";
  } finally {
    guideBusy = false;
    submit.disabled = false;
    messages.scrollTop = messages.scrollHeight;
  }
};

window.addEventListener("beforeunload", (event) => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = "";
});

const accountUI = createAccountUI({api,esc,getCurrent:()=>current,getCredentials:()=>credentials,isManaged:()=>managed,canLeave,
  onLogin:async user=>{credentials=user;await enterManaged();},
  onProfile:user=>{credentials=user;accountUI.renderBar();},
  onInvite:async()=>{orgs=await api("orgs");syncOrg();render();},
  onSessionEnd:()=>{dirty=false;},go,toggleMenu:toggleFloatingMenu,closeMenu:closeFloatingMenu,
  openBackup:()=>{const tools=$("content").querySelector(".technical-tools");if(tools){tools.open=true;tools.scrollIntoView({block:"start",behavior:"smooth"});}}
});
render();
const localModeNotice = $("localModeNotice");
if (
  location.protocol !== "file:" &&
  !location.hostname.endsWith(".github.io")
) {
  try {
    const status = await api("status");
    endpointAvailable = status.accountEnabled === true;
    accountUI.setStatus(status);
    if (!endpointAvailable && localModeNotice) localModeNotice.hidden = false;
    if (endpointAvailable) {
      try {
        credentials = await api("me");
        await enterManaged();
      } catch {
        if (page === "settings") render();
      }
    }
  } catch {
    if (localModeNotice) localModeNotice.hidden = false;
  }
} else if (localModeNotice) {
  localModeNotice.hidden = false;
}

accountUI.handleLink();
