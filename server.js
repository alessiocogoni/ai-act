import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import { sources, validComplianceData } from "./risk.js";
import { createAccountService } from "./account-service.js";
import { createAuditService } from "./audit-service.js";
import { evaluateNormativeRules } from "./normative-engine.js";

const derive = promisify(scrypt);
const port = Number(process.env.PORT || 8000);
const origin = new URL(process.env.APP_ORIGIN || "http://localhost:" + port);
if (
  origin.protocol !== "https:" &&
  !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
) {
  throw new Error("Configurare APP_ORIGIN con un indirizzo HTTPS.");
}
process.umask(0o077);
const path = resolve(process.env.DB_PATH || "private/copilota.sqlite");
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, password TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS organizations (id TEXT PRIMARY KEY, payload TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, pdf BLOB);
  CREATE TABLE IF NOT EXISTS memberships (
    org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('owner','editor','viewer')),
    PRIMARY KEY (org_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS normative_assessments (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    system_id TEXT,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    registry_version TEXT NOT NULL,
    engine_version TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('provider','deployer','both','unknown')),
    scenario TEXT NOT NULL CHECK(scenario IN ('annex1','annex3','other','unknown')),
    facts_json TEXT NOT NULL,
    result_json TEXT NOT NULL,
    review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK(review_status IN ('unreviewed','reviewed'))
  );
  CREATE INDEX IF NOT EXISTS normative_assessments_org_created
    ON normative_assessments(org_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS normative_assessment_reviews (
    id TEXT PRIMARY KEY,
    org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    assessment_id TEXT NOT NULL REFERENCES normative_assessments(id) ON DELETE CASCADE,
    assessment_version INTEGER NOT NULL,
    reviewer_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    outcome TEXT NOT NULL CHECK(outcome IN ('reviewed','changes_requested')),
    note TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS normative_assessment_reviews_history
    ON normative_assessment_reviews(org_id, assessment_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS normative_assessment_versions (
    assessment_id TEXT NOT NULL REFERENCES normative_assessments(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    actor_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    registry_version TEXT NOT NULL,
    engine_version TEXT NOT NULL,
    role TEXT NOT NULL,
    scenario TEXT NOT NULL,
    facts_json TEXT NOT NULL,
    result_json TEXT NOT NULL,
    PRIMARY KEY (assessment_id, version)
  );

`);

const assessmentColumns = new Set(db.prepare("PRAGMA table_info(normative_assessments)").all().map(row => row.name));
if (!assessmentColumns.has("system_id")) db.exec("ALTER TABLE normative_assessments ADD COLUMN system_id TEXT");
if (!assessmentColumns.has("updated_at")) db.exec("ALTER TABLE normative_assessments ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0");
if (!assessmentColumns.has("version")) db.exec("ALTER TABLE normative_assessments ADD COLUMN version INTEGER NOT NULL DEFAULT 1");
if (!assessmentColumns.has("engine_version")) db.exec("ALTER TABLE normative_assessments ADD COLUMN engine_version TEXT NOT NULL DEFAULT '1.0.0'");
db.exec("CREATE INDEX IF NOT EXISTS normative_assessments_org_system ON normative_assessments(org_id, system_id, updated_at DESC)");
db.prepare("UPDATE normative_assessments SET updated_at = created_at WHERE updated_at = 0").run();
db.prepare("INSERT OR IGNORE INTO normative_assessment_versions (assessment_id, version, actor_id, created_at, registry_version, engine_version, role, scenario, facts_json, result_json) SELECT id, 1, created_by, created_at, registry_version, engine_version, role, scenario, facts_json, result_json FROM normative_assessments").run();

const files = new Map(
  [
    ["/", ["index.html", "text/html; charset=utf-8"]],
    ["/index.html", ["index.html", "text/html; charset=utf-8"]],
    ["/legal.html", ["legal.html", "text/html; charset=utf-8"]],
    ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
    ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
    ["/account-ui.js", ["account-ui.js", "text/javascript; charset=utf-8"]],
    ["/risk.js", ["risk.js", "text/javascript; charset=utf-8"]],
    ["/normative-registry.js", ["normative-registry.js", "text/javascript; charset=utf-8"]],
    ["/advisor.js", ["advisor.js", "text/javascript; charset=utf-8"]],
    ["/journey.js", ["journey.js", "text/javascript; charset=utf-8"]],
    ["/journey-access.js", ["journey-access.js", "text/javascript; charset=utf-8"]],
    ["/visura.js", ["visura.js", "text/javascript; charset=utf-8"]],
    ["/dashboard.js", ["dashboard.js", "text/javascript; charset=utf-8"]],
    ["/workspace.css", ["workspace.css", "text/css; charset=utf-8"]],
  ].map(([url, [file, type]]) => [
    url,
    { body: readFileSync(new URL(file, import.meta.url)), type },
  ]),
);

const hash = (value) => createHash("sha256").update(value).digest("hex");
const secretEqual = (a, b) =>
  timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
const aiEnabled = Boolean(
  process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL,
);
const secureCookie = origin.protocol === "https:" ? "; Secure" : "";
const cookie = (value, age) =>
  "session=" +
  value +
  "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
  age +
  secureCookie;
const error = (status, message) =>
  Object.assign(new Error(message), { status });
const json = (res, value, status = 200) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
};
const attempts = new Map();
function limit(key, max, interval) {
  const now = Date.now();
  for (const [id, entry] of attempts)
    if (entry.until <= now) attempts.delete(id);
  const entry = attempts.get(key) || { count: 0, until: now + interval };
  if (entry.count >= max) throw error(429, "Riprova più tardi.");
  entry.count++;
  attempts.set(key, entry);
}

async function body(req, max = 8 * 1024 * 1024) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw error(415, "Formato non supportato.");
  const buffers = [];
  let size = 0;
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > max) {
      req.resume();
      throw error(413, "Dimensione massima superata.");
    }
    buffers.push(part);
  }
  try {
    const value = JSON.parse(Buffer.concat(buffers).toString("utf8"));
    if (!value || Array.isArray(value) || typeof value !== "object")
      throw new Error();
    return value;
  } catch {
    throw error(400, "Dati non validi.");
  }
}

function normalizeWorkspace(value, id) {
  if (
    !value ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 150 ||
    !value.data ||
    !Array.isArray(value.data.systems) ||
    !Array.isArray(value.data.tasks) ||
    !validComplianceData(value.data) ||
    Buffer.byteLength(JSON.stringify(value.data)) > 1024 * 1024
  )
    throw error(400, "Dati del workspace non validi.");
  for (const key of [
    "systems",
    "tasks",
    "docs",
    "training",
    "interviews",
    "survey",
    "consultations",
  ]) {
    const rows = value.data[key];
    if (
      rows !== undefined &&
      (!Array.isArray(rows) ||
        rows.some(
          (row) => !row || Array.isArray(row) || typeof row !== "object",
        ))
    ) {
      throw error(400, "Registro non valido.");
    }
  }
  const payload = { id, name: value.name.trim(), data: value.data };
  for (const key of ["kind", "tax", "sector", "contact", "displayName", "vat", "fiscalCode", "legalForm", "ateco", "rea", "registrationDate", "incorporationDate", "address", "postalCode", "city", "province", "country", "phone", "email", "pec"]) {
    if (typeof value[key] === "string") payload[key] = value[key].slice(0, 500);
  }
  if (value.logoData != null) {
    const m = typeof value.logoData === "string" && value.logoData.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!m || m[2].length > Math.ceil(2*1024*1024/3)*4) throw error(400,"Logo non valido o superiore a 2 MB.");
    const bytes=Buffer.from(m[2],"base64");
    const valid=m[1]==="png"?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):m[1]==="jpeg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WEBP";
    if (!valid || bytes.length>2*1024*1024) throw error(400,"Logo PNG, JPG o WEBP non valido.");
    payload.logoData=value.logoData;
  }
  if (value.visuraExtraction != null) {
    const extraction = value.visuraExtraction;
    const allowed = new Set(["name", "displayName", "vat", "fiscalCode", "legalForm", "ateco", "rea", "registrationDate", "incorporationDate", "address", "postalCode", "city", "province", "country", "email", "pec"]);
    if (!extraction || typeof extraction !== "object" || Array.isArray(extraction) || typeof extraction.extractedAt !== "string" || !Number.isFinite(Date.parse(extraction.extractedAt)) || !extraction.values || typeof extraction.values !== "object" || Array.isArray(extraction.values) || Object.entries(extraction.values).some(([key, item]) => !allowed.has(key) || typeof item !== "string" || item.length > 500)) throw error(400, "Metadati di estrazione visura non validi.");
    payload.visuraExtraction = { status: "unverified", extractedAt: extraction.extractedAt, method: ["pdf-text-or-ocr", "pdf-text", "ocr"].includes(extraction.method) ? extraction.method : "pdf-text-or-ocr", pages: Number.isInteger(extraction.pages) ? Math.min(Math.max(extraction.pages, 1), 30) : 1, values: extraction.values };
  }
  let pdf = null;
  if (value.visuraData != null || value.visura) {
    const encoded =
      typeof value.visuraData === "string" &&
      value.visuraData.match(
        /^data:(?:application\/(?:pdf|octet-stream)|);base64,([A-Za-z0-9+/]+={0,2})$/,
      );
    pdf = encoded && Buffer.from(encoded[1], "base64");
    if (
      !pdf ||
      pdf.length > 2 * 1024 * 1024 ||
      pdf.subarray(0, 5).toString() !== "%PDF-"
    ) {
      throw error(400, "La visura deve essere un PDF di massimo 2 MB.");
    }
    payload.visura =
      typeof value.visura === "string"
        ? value.visura.slice(0, 200)
        : "visura.pdf";
  }
  return { payload: JSON.stringify(payload), pdf };
}

function transaction(action) {
  db.exec("BEGIN IMMEDIATE");
  try {
    action();
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

const normativeBooleanFacts = new Set([
  "generatesOrManipulatesRelevantMaterial","intendedPurposeProhibited",
  "reasonablyForeseeableReproducible","adequateSafeguards","deployerUseProhibited",
  "usesSpecialCategoryDataForBias","biasLikelyHarm","highRiskClassificationValidated",
  "strictlyNecessary","alternativeDataIneffective","safeguardsInPlace",
  "rightsAndFreedomsSafeguards","reuseRestrictionsAndPseudonymization",
  "accessControlsAndConfidentiality","noThirdPartyAccessOrTransfer",
  "deletionAfterPurposeOrRetention","recordsOfProcessingRationale",
  "generatesSyntheticContent","placedOnMarketBefore2026_08_02","safetyComponent",
  "systemItselfIsRegulatedProduct","solelyNonSafetyUse","failureEndangersHealthSafety",
  "annexIProductRegimeApplies","thirdPartyConformityAssessmentRequired","thirdPartyAssessmentOnlyNonSafetyRisks",
  "publicAuthorityOrPublicService","annex3Point2","annex3Point5bOr5c",
  "officialSimplifiedFormAvailable",
]);
const normativeCategoricalFacts = new Set(["biasProcessingRole","highRiskClassification"]);
const normativeRoles = new Set(["provider","deployer","both","unknown"]);
const normativeScenarios = new Set(["annex1","annex3","other","unknown"]);

function sanitizeNormativeFacts(value, previous = {}) {
  const incoming = value === undefined ? {} : value;
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming))
    throw error(400, "I fatti dichiarati devono essere un oggetto.");
  const clean = { ...previous };
  for (const [key, fact] of Object.entries(incoming)) {
    if (!normativeBooleanFacts.has(key) && !normativeCategoricalFacts.has(key) && key !== "companySize")
      throw error(400, "Campo non previsto nei fatti dichiarati: " + key);
    if (key === "companySize") {
      if (!["sme", "startup", "smc", "other", null].includes(fact))
        throw error(400, "Dimensione aziendale non valida.");
    } else if (key === "biasProcessingRole") {
      if (!["provider", "deployer", "both", null].includes(fact))
        throw error(400, "Ruolo del trattamento non valido.");
    } else if (key === "highRiskClassification") {
      if (!["confirmed_high_risk", "confirmed_not_high_risk", null].includes(fact))
        throw error(400, "Stato della classificazione non valido.");
    } else if (fact !== true && fact !== false && fact !== null) {
      throw error(400, "I fatti booleani devono essere true, false o null.");
    }
    clean[key] = fact;
  }
  return clean;
}

function validateNormativeSystem(orgId, systemId) {
  if (systemId === undefined || systemId === null) return null;
  if (typeof systemId !== "string" || !systemId.trim() || systemId.length > 128)
    throw error(400, "Identificativo del sistema non valido.");
  const row = db.prepare("SELECT payload FROM organizations WHERE id = ?").get(orgId);
  if (!row) throw error(404, "Organizzazione non trovata.");
  const workspace = JSON.parse(row.payload);
  if (!Array.isArray(workspace.data?.systems) || !workspace.data.systems.some(system => system.id === systemId))
    throw error(404, "Sistema IA non trovato nell'organizzazione.");
  return systemId;
}

const audit = createAuditService({ db });
const accounts = createAccountService({db,origin,body,json,error,limit,transaction,cookie,normalizeWorkspace,aiEnabled,audit});

async function copilot(req, res, account) {
  if (!aiEnabled) throw error(503, "Copilota AI non configurato.");
  limit("ai:" + account.id, 10, 600_000);
  const { question } = await body(req, 8192);
  if (
    typeof question !== "string" ||
    !question.trim() ||
    question.length > 1500
  )
    throw error(400, "Inserisci una domanda di massimo 1500 caratteri.");
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.OPENAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL,
        store: false,
        max_output_tokens: 700,
        instructions:
          "Rispondi in italiano come guida orientativa sull’AI Act, chiedi dettagli se mancano e non inventare obblighi o fonti. Indica il limite della risposta e rimanda alle fonti ufficiali: " +
          Object.values(sources).join(" "),
        input: question,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error();
    const answer = (await response.json()).output
      ?.flatMap((item) => item.content || [])
      .filter((item) => item.type === "output_text")
      .map((item) => item.text)
      .join("\n");
    if (!answer) throw new Error();
    json(res, { answer, sources });
  } catch {
    throw error(502, "Copilota AI temporaneamente non disponibile.");
  }
}

const server = createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  );
  res.setHeader("Cache-Control", "no-store");
  const url = req.url?.split("?")[0];
  const requestUrl = new URL(req.url || "/", origin);
  const method = req.method;
  try {
    if (url === "/api/status" && method === "GET")
      return json(res, accounts.status());
    const asset = files.get(url);
    if (asset && ["GET", "HEAD"].includes(method)) {
      res.writeHead(200, { "Content-Type": asset.type });
      return res.end(method === "HEAD" ? undefined : asset.body);
    }
    if (!url?.startsWith("/api/")) throw error(404, "Pagina non trovata.");
    if (method !== "GET" && req.headers.origin !== origin.origin)
      throw error(403, "Origine della richiesta non valida.");
    if (method === "POST" && ["/api/login","/api/register","/api/verification/request","/api/verification/confirm","/api/password/request","/api/password/reset"].includes(url))
      return await accounts.publicRoute(req,res,url);

    const token = /(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/.exec(
      req.headers.cookie || "",
    )?.[1];
    const account = accounts.authenticateToken(token);
    if (!account) throw error(401, "Accedi per continuare.");
    if (url === "/api/logout" && method === "POST") {
      db.prepare("DELETE FROM sessions WHERE token = ?").run(hash(token));
      res.setHeader("Set-Cookie", cookie("", 0));
      return json(res, {});
    }
    if (url === "/api/me" || url.startsWith("/api/account/"))
      return await accounts.accountRoute(req,res,url,account);
    if (url === "/api/orgs" && method === "GET") {
      const rows = db
        .prepare(
          "SELECT id, role, payload FROM organizations JOIN memberships ON org_id = id WHERE user_id = ?",
        )
        .all(account.id);
      return json(
        res,
        rows.map((row) => ({
          id: row.id,
          role: row.role,
          name: JSON.parse(row.payload).name,
          displayName: JSON.parse(row.payload).displayName,
        })),
      );
    }
    if (url === "/api/orgs" && method === "POST") {
      const id = randomUUID();
      const value = await body(req);
      const { payload, pdf } = normalizeWorkspace(value, id);
      transaction(() => {
        db.prepare(
          "INSERT INTO organizations (id, payload, pdf) VALUES (?, ?, ?)",
        ).run(id, payload, pdf);
        db.prepare("INSERT INTO memberships VALUES (?, ?, 'owner')").run(
          id,
          account.id,
        );
        audit.append({
          orgId: id,
          actorId: account.id,
          action: "organization.created",
          entityType: "organization",
          entityId: id,
          metadata: { source: "workspace", version: 0 },
        });
      });
      return json(res, { id }, 201);
    }

    const match =
      /^\/api\/orgs\/([a-f0-9-]{36})(?:\/(members|copilot|document|invitations|audit|normative-assessments)(?:\/([a-f0-9-]{36})(?:\/(review))?)?)?$/.exec(
        url,
      );
    if (!match) throw error(404, "Funzione non trovata.");
    const [, id, section, assessmentId, subresource] = match;
    const member = db.prepare(
      "SELECT role FROM memberships WHERE org_id = ? AND user_id = ?",
    );
    const role = member.get(id, account.id)?.role;
    if (!role) throw error(404, "Organizzazione non trovata.");
    if (section === "normative-assessments") {
      if (method === "POST" && !assessmentId) {
        if (!["owner", "editor"].includes(role)) throw error(403, "Accesso in sola lettura.");
        limit("normative-assessment:" + id + ":" + account.id, 30, 600_000);
        const value = await body(req, 16 * 1024);
        if (!value || typeof value !== "object" || Array.isArray(value)) throw error(400, "Richiesta non valida.");
        if (Object.keys(value).some(key => !["role","scenario","facts","systemId"].includes(key))) throw error(400, "La richiesta contiene campi non previsti.");
        if (!normativeRoles.has(value.role) || !normativeScenarios.has(value.scenario))
          throw error(400, "Ruolo o scenario non valido.");
        const systemId = validateNormativeSystem(id, value.systemId);
        const cleanFacts = sanitizeNormativeFacts(value.facts);
        const evaluation = evaluateNormativeRules({ role: value.role, scenario: value.scenario, facts: cleanFacts });
        const newAssessmentId = randomUUID();
        const createdAt = Date.now();
        transaction(() => {
          db.prepare("INSERT INTO normative_assessments (id, org_id, system_id, created_by, created_at, updated_at, version, registry_version, engine_version, role, scenario, facts_json, result_json, review_status) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'unreviewed')").run(
            newAssessmentId, id, systemId, account.id, createdAt, createdAt,
            evaluation.registryVersion, evaluation.engineVersion, value.role, value.scenario,
            JSON.stringify(cleanFacts), JSON.stringify(evaluation)
          );
          db.prepare("INSERT INTO normative_assessment_versions (assessment_id, version, actor_id, created_at, registry_version, engine_version, role, scenario, facts_json, result_json) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)").run(
            newAssessmentId, account.id, createdAt, evaluation.registryVersion, evaluation.engineVersion,
            value.role, value.scenario, JSON.stringify(cleanFacts), JSON.stringify(evaluation)
          );
          audit.append({
            orgId: id,
            actorId: account.id,
            action: "normative.assessment.created",
            entityType: "normative_assessment",
            entityId: newAssessmentId,
            metadata: {
              registryVersion: evaluation.registryVersion,
              engineVersion: evaluation.engineVersion,
              role: value.role,
              scenario: value.scenario,
              systemId,
              version: 1,
              statusCounts: evaluation.counts,
            },
          });
        });
        return json(res, {
          id: newAssessmentId,
          systemId,
          createdAt,
          updatedAt: createdAt,
          createdBy: account.id,
          version: 1,
          registryVersion: evaluation.registryVersion,
          engineVersion: evaluation.engineVersion,
          role: value.role,
          scenario: value.scenario,
          reviewStatus: "unreviewed",
          result: evaluation,
        }, 201);
      }

      if (method === "POST" && assessmentId && subresource === "review") {
        if (!["owner", "editor"].includes(role)) throw error(403, "Accesso in sola lettura.");
        limit("normative-review:" + id + ":" + account.id, 30, 600_000);
        const value = await body(req, 8 * 1024);
        const allowed = new Set(["assessmentVersion", "outcome", "note"]);
        if (Object.keys(value).some(key => !allowed.has(key))) throw error(400, "La richiesta contiene campi non previsti.");
        if (!Number.isInteger(value.assessmentVersion) || value.assessmentVersion < 1) throw error(400, "Versione della valutazione non valida.");
        if (!["reviewed", "changes_requested"].includes(value.outcome)) throw error(400, "Esito della revisione non valido.");
        if (typeof value.note !== "string" || value.note.trim().length < 10 || value.note.trim().length > 2000) throw error(400, "La nota di revisione deve contenere da 10 a 2000 caratteri.");
        const row = db.prepare("SELECT id, version, registry_version, engine_version, result_json FROM normative_assessments WHERE org_id = ? AND id = ?").get(id, assessmentId);
        if (!row) throw error(404, "Valutazione normativa non trovata.");
        if (row.version !== value.assessmentVersion) throw error(409, "La valutazione è stata aggiornata. Ricarica la versione più recente.");
        const currentResult = JSON.parse(row.result_json);
        if (value.outcome === "reviewed" && (currentResult.nextQuestion || currentResult.evaluations.some(item => item.status === "needs_information"))) throw error(409, "Completa prima le informazioni richieste prima di segnare la valutazione come esaminata.");
        const reviewId = randomUUID();
        const createdAt = Date.now();
        const reviewStatus = "reviewed";
        transaction(() => {
          const updated = db.prepare("UPDATE normative_assessments SET review_status = ?, updated_at = ? WHERE org_id = ? AND id = ? AND version = ?").run(reviewStatus, createdAt, id, assessmentId, value.assessmentVersion);
          if (updated.changes !== 1) throw error(409, "La valutazione è stata aggiornata. Ricarica la versione più recente.");
          db.prepare("INSERT INTO normative_assessment_reviews (id, org_id, assessment_id, assessment_version, reviewer_id, created_at, outcome, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(reviewId, id, assessmentId, value.assessmentVersion, account.id, createdAt, value.outcome, value.note.trim());
          audit.append({
            orgId: id,
            actorId: account.id,
            action: value.outcome === "reviewed" ? "normative.assessment.reviewed" : "normative.assessment.changes_requested",
            entityType: "normative_assessment",
            entityId: assessmentId,
            metadata: {
              assessmentVersion: value.assessmentVersion,
              registryVersion: row.registry_version,
              engineVersion: row.engine_version,
              outcome: value.outcome,
              noteLength: value.note.trim().length,
            },
          });
        });
        return json(res, {
          id: reviewId,
          assessmentId,
          assessmentVersion: value.assessmentVersion,
          reviewerId: account.id,
          createdAt,
          outcome: value.outcome,
          reviewStatus,
        }, 201);
      }
      if (method === "PATCH" && assessmentId && !subresource) {
        if (!["owner", "editor"].includes(role)) throw error(403, "Accesso in sola lettura.");
        limit("normative-assessment:" + id + ":" + account.id, 60, 600_000);
        const value = await body(req, 16 * 1024);
        if (!value || typeof value !== "object" || Array.isArray(value)) throw error(400, "Richiesta non valida.");
        const allowedPatchKeys = new Set(["expectedVersion", "role", "scenario", "facts"]);
        if (Object.keys(value).some(key => !allowedPatchKeys.has(key)))
          throw error(400, "La richiesta contiene campi non previsti.");
        if (!Number.isInteger(value.expectedVersion) || value.expectedVersion < 1)
          throw error(400, "Versione attesa non valida.");
        const row = db.prepare("SELECT id, system_id, created_by, created_at, updated_at, version, registry_version, role, scenario, facts_json, review_status FROM normative_assessments WHERE org_id = ? AND id = ?").get(id, assessmentId);
        if (!row) throw error(404, "Valutazione normativa non trovata.");
        if (row.review_status !== "unreviewed") throw error(409, "La valutazione non è più modificabile.");
        if (row.version !== value.expectedVersion) throw error(409, "La valutazione è stata aggiornata da un altro utente. Ricarica l'ultima versione.");
        const nextRole = value.role === undefined ? row.role : value.role;
        const nextScenario = value.scenario === undefined ? row.scenario : value.scenario;
        if (!normativeRoles.has(nextRole) || !normativeScenarios.has(nextScenario))
          throw error(400, "Ruolo o scenario non valido.");
        const cleanFacts = sanitizeNormativeFacts(value.facts, JSON.parse(row.facts_json));
        const evaluation = evaluateNormativeRules({ role: nextRole, scenario: nextScenario, facts: cleanFacts });
        const nextVersion = row.version + 1;
        const updatedAt = Date.now();
        const changedFields = [
          ...(value.role === undefined ? [] : ["role"]),
          ...(value.scenario === undefined ? [] : ["scenario"]),
          ...Object.keys(value.facts || {}).map(key => "facts." + key),
        ];
        transaction(() => {
          const updated = db.prepare("UPDATE normative_assessments SET updated_at = ?, version = ?, registry_version = ?, engine_version = ?, role = ?, scenario = ?, facts_json = ?, result_json = ? WHERE org_id = ? AND id = ? AND version = ? AND review_status = 'unreviewed'").run(
            updatedAt, nextVersion, evaluation.registryVersion, evaluation.engineVersion, nextRole, nextScenario,
            JSON.stringify(cleanFacts), JSON.stringify(evaluation), id, assessmentId, value.expectedVersion
          );
          if (updated.changes !== 1) throw error(409, "La valutazione è stata aggiornata da un altro utente. Ricarica l'ultima versione.");
          db.prepare("INSERT INTO normative_assessment_versions (assessment_id, version, actor_id, created_at, registry_version, engine_version, role, scenario, facts_json, result_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
            assessmentId, nextVersion, account.id, updatedAt, evaluation.registryVersion, evaluation.engineVersion,
            nextRole, nextScenario, JSON.stringify(cleanFacts), JSON.stringify(evaluation)
          );
          audit.append({
            orgId: id,
            actorId: account.id,
            action: "normative.assessment.updated",
            entityType: "normative_assessment",
            entityId: assessmentId,
            metadata: {
              registryVersion: evaluation.registryVersion,
              engineVersion: evaluation.engineVersion,
              version: nextVersion,
              changedFields,
              statusCounts: evaluation.counts,
            },
          });
        });
        return json(res, {
          id: assessmentId,
          systemId: row.system_id,
          createdAt: row.created_at,
          updatedAt,
          createdBy: row.created_by,
          version: nextVersion,
          registryVersion: evaluation.registryVersion,
          engineVersion: evaluation.engineVersion,
          role: nextRole,
          scenario: nextScenario,
          reviewStatus: row.review_status,
          result: evaluation,
        });
      }
      if (method === "GET" && !assessmentId) {
        const rawLimit = requestUrl.searchParams.get("limit");
        const requestedLimit = rawLimit === null ? 50 : Number(rawLimit);
        const safeLimit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 50) : 50;
        const systemId = validateNormativeSystem(id, requestUrl.searchParams.get("systemId"));
        const rows = systemId
          ? db.prepare("SELECT id, system_id, created_by, created_at, updated_at, version, registry_version, engine_version, role, scenario, review_status, result_json FROM normative_assessments WHERE org_id = ? AND system_id = ? ORDER BY updated_at DESC, rowid DESC LIMIT ?").all(id, systemId, safeLimit)
          : db.prepare("SELECT id, system_id, created_by, created_at, updated_at, version, registry_version, engine_version, role, scenario, review_status, result_json FROM normative_assessments WHERE org_id = ? ORDER BY updated_at DESC, rowid DESC LIMIT ?").all(id, safeLimit);
        return json(res, rows.map(row => {
          const result = JSON.parse(row.result_json);
          return {
            id: row.id,
            systemId: row.system_id,
            createdBy: row.created_by,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            version: row.version,
            registryVersion: row.registry_version,
            engineVersion: row.engine_version,
            role: row.role,
            scenario: row.scenario,
            reviewStatus: row.review_status,
            counts: result.counts,
            nextQuestion: result.nextQuestion,
            statuses: result.evaluations.map(item => ({ ruleId: item.ruleId, status: item.status })),
          };
        }));
      }
      if (method === "GET" && assessmentId && !subresource) {
        const row = db.prepare("SELECT id, system_id, created_by, created_at, updated_at, version, registry_version, engine_version, role, scenario, facts_json, result_json, review_status FROM normative_assessments WHERE org_id = ? AND id = ?").get(id, assessmentId);
        if (!row) throw error(404, "Valutazione normativa non trovata.");
        const versions = db.prepare("SELECT version, actor_id, created_at, registry_version, engine_version, role, scenario, result_json FROM normative_assessment_versions WHERE assessment_id = ? ORDER BY version DESC").all(assessmentId);
        const reviews = db.prepare("SELECT id, assessment_version, reviewer_id, created_at, outcome, note FROM normative_assessment_reviews WHERE org_id = ? AND assessment_id = ? ORDER BY created_at DESC, id DESC").all(id, assessmentId);
        return json(res, {
          id: row.id,
          systemId: row.system_id,
          createdBy: row.created_by,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          version: row.version,
          registryVersion: row.registry_version,
          engineVersion: row.engine_version,
          role: row.role,
          scenario: row.scenario,
          facts: JSON.parse(row.facts_json),
          result: JSON.parse(row.result_json),
          reviewStatus: row.review_status,
          reviews: reviews.map(review => ({ id: review.id, assessmentVersion: review.assessment_version, reviewerId: review.reviewer_id, createdAt: review.created_at, outcome: review.outcome, note: review.note })),
          versions: versions.map(version => ({
            version: version.version,
            actorId: version.actor_id,
            createdAt: version.created_at,
            registryVersion: version.registry_version,
            engineVersion: version.engine_version,
            role: version.role,
            scenario: version.scenario,
            counts: JSON.parse(version.result_json).counts,
          })),
        });
      }
      throw error(405, "Metodo non consentito.");
    }
    if (section === "invitations") return await accounts.invitationsRoute(req,res,id,account);
    if (section === "audit" && method === "GET" && !assessmentId) {
      if (role !== "owner") throw error(403, "Solo il titolare può consultare il registro audit.");
      const rawLimit = requestUrl.searchParams.get("limit");
      const rawBefore = requestUrl.searchParams.get("before");
      const requestedLimit = rawLimit === null ? 50 : Number(rawLimit);
      const requestedBefore = rawBefore === null ? undefined : Number(rawBefore);
      return json(res, {
        integrity: audit.verify(id),
        events: audit.list(id, {
          limit: Number.isInteger(requestedLimit) ? requestedLimit : 50,
          before: Number.isInteger(requestedBefore) ? requestedBefore : undefined,
        }),
      });
    }
    if (section === "audit") throw error(405, "Metodo non consentito.");
    if (section === "copilot" && method === "POST")
      return await copilot(req, res, account);
    if (section === "document" && method === "GET") {
      const pdf = db
        .prepare("SELECT pdf FROM organizations WHERE id = ?")
        .get(id).pdf;
      if (!pdf) throw error(404, "Documento non trovato.");
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="visura.pdf"',
      });
      return res.end(pdf);
    }
    if (!section && method === "GET") {
      const row = db
        .prepare("SELECT payload, version FROM organizations WHERE id = ?")
        .get(id);
      return json(res, {
        ...JSON.parse(row.payload),
        role,
        version: row.version,
      });
    }
    if (!section && method === "PUT") {
      const value = await body(req);
      const writableRole = member.get(id, account.id)?.role;
      if (!["editor", "owner"].includes(writableRole))
        throw error(403, "Accesso in sola lettura.");
      const old = db
        .prepare("SELECT payload, pdf FROM organizations WHERE id = ?")
        .get(id);
      const samePDF = value.keepDocument === true && old.pdf;
      if (samePDF) delete value.visura;
      const normalized = normalizeWorkspace(value, id);
      if (samePDF) {
        const payload = JSON.parse(normalized.payload);
        payload.visura = JSON.parse(old.payload).visura;
        normalized.payload = JSON.stringify(payload);
      }
      const expectedVersion = typeof value.version === "number" ? value.version : -1;
      const changedFields = Object.keys(value).filter(key => [
        "name","kind","sector","contact","displayName","vat","fiscalCode",
        "legalForm","ateco","rea","registrationDate","incorporationDate",
        "address","postalCode","city","province","country","phone","email",
        "pec","data","logoData","visura","visuraExtraction",
      ].includes(key));
      transaction(() => {
        const result = db
          .prepare(
            "UPDATE organizations SET payload = ?, pdf = ?, version = version + 1 WHERE id = ? AND version = ?",
          )
          .run(
            normalized.payload,
            samePDF ? old.pdf : normalized.pdf,
            id,
            expectedVersion,
          );
        if (!result.changes)
          throw error(
            409,
            "Workspace aggiornato altrove. Esporta la bozza o ricarica prima di riprovare.",
          );
        audit.append({
          orgId: id,
          actorId: account.id,
          action: "workspace.updated",
          entityType: "workspace",
          entityId: id,
          metadata: {
            fromVersion: expectedVersion,
            toVersion: expectedVersion + 1,
            changedFields,
          },
        });
      });
      return json(res, { version: expectedVersion + 1 });
    }
    if (!section && method === "DELETE" && role === "owner") {
      transaction(() => {
        const version = db.prepare("SELECT version FROM organizations WHERE id = ?").get(id)?.version ?? 0;
        audit.append({
          orgId: id,
          actorId: account.id,
          action: "organization.deleted",
          entityType: "organization",
          entityId: id,
          metadata: { version },
        });
        db.prepare("DELETE FROM organizations WHERE id = ?").run(id);
      });
      return json(res, {});
    }
    if (section === "members" && role === "owner") {
      if (method === "GET") {
        return json(
          res,
          db
            .prepare(
              "SELECT email, role FROM memberships JOIN users ON user_id = users.id WHERE org_id = ?",
            )
            .all(id),
        );
      }
      if (method === "PUT") {
        const { email, role: nextRole } = await body(req, 4096);
        const user =
          typeof email === "string" &&
          db
            .prepare("SELECT users.id FROM users JOIN account_profiles ON user_id=users.id WHERE email = ? AND verified_at IS NOT NULL")
            .get(email.trim().toLowerCase());
        if (
          !user ||
          user.id === account.id ||
          !["editor", "viewer", "remove"].includes(nextRole)
        )
          throw error(400, "Account o ruolo non valido.");
        if (
          !db
            .prepare(
              "SELECT 1 FROM memberships WHERE org_id = ? AND user_id = ? AND role = 'owner'",
            )
            .get(id, account.id)
        )
          throw error(403, "Permessi insufficienti.");
        const existingRole = member.get(id,user.id)?.role;
        if (!existingRole || existingRole === "owner") throw error(400,"Modifica soltanto i permessi di un membro già presente. Per nuovi utenti usa gli inviti.");
        transaction(() => {
          if (nextRole === "remove") {
            db.prepare(
              "DELETE FROM memberships WHERE org_id = ? AND user_id = ? AND role != 'owner'",
            ).run(id, user.id);
          } else {
            db.prepare(
              "INSERT INTO memberships VALUES (?, ?, ?) ON CONFLICT(org_id,user_id) DO UPDATE SET role = excluded.role WHERE role != 'owner'",
            ).run(id, user.id, nextRole);
          }
          audit.append({
            orgId: id,
            actorId: account.id,
            action: nextRole === "remove" ? "membership.removed" : "membership.role_changed",
            entityType: "membership",
            entityId: user.id,
            metadata: { memberId: user.id, previousRole: existingRole, role: nextRole },
          });
        });
        return json(res, {});
      }
    }
    throw error(403, "Operazione non consentita.");
  } catch (e) {
    if (!e.status) console.error(e.name);
    if (!res.headersSent)
      json(
        res,
        { error: e.status ? e.message : "Errore interno." },
        e.status || 500,
      );
  }
});
server.listen(port, process.env.BIND_HOST || "127.0.0.1", () =>
  console.log("Copilota AI Act pronto sulla porta " + port),
);
