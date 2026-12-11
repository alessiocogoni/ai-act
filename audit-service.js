import { createHash, randomUUID } from "node:crypto";

const digest = value => createHash("sha256").update(value).digest("hex");
const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function eventPayload(row) {
  return JSON.stringify({
    orgId: row.org_id,
    sequence: row.sequence,
    eventId: row.event_id,
    actorId: row.actor_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    occurredAt: row.occurred_at,
    metadataJson: row.metadata,
    previousHash: row.previous_hash,
  });
}

function present(value, max = 200) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

export function createAuditService({ db, now = () => Date.now(), uuid = randomUUID }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_events (
      org_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      event_id TEXT NOT NULL UNIQUE,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      occurred_at INTEGER NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      previous_hash TEXT NOT NULL,
      event_hash TEXT NOT NULL,
      PRIMARY KEY (org_id, sequence)
    );
    CREATE INDEX IF NOT EXISTS audit_events_org_time
      ON audit_events(org_id, occurred_at DESC);
  `);

  function append({
    orgId,
    actorId,
    action,
    entityType,
    entityId = "",
    metadata = {},
  }) {
    if (!present(orgId) || !present(actorId) || !present(action, 100) ||
        !present(entityType, 100) || typeof entityId !== "string" ||
        entityId.length > 200 || !isRecord(metadata)) {
      throw new TypeError("Evento audit non valido.");
    }
    const metadataJson = JSON.stringify(metadata);
    if (Buffer.byteLength(metadataJson, "utf8") > 4096) {
      throw new TypeError("Metadati audit troppo voluminosi.");
    }

    const previous = db.prepare(
      "SELECT sequence, event_hash FROM audit_events WHERE org_id = ? ORDER BY sequence DESC LIMIT 1"
    ).get(orgId);
    const row = {
      org_id: orgId,
      sequence: (previous?.sequence || 0) + 1,
      event_id: uuid(),
      actor_id: actorId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      occurred_at: now(),
      metadata: metadataJson,
      previous_hash: previous?.event_hash || "",
    };
    const eventHash = digest(eventPayload(row));
    db.prepare(`
      INSERT INTO audit_events (
        org_id, sequence, event_id, actor_id, action, entity_type,
        entity_id, occurred_at, metadata, previous_hash, event_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      row.org_id, row.sequence, row.event_id, row.actor_id, row.action,
      row.entity_type, row.entity_id, row.occurred_at, row.metadata,
      row.previous_hash, eventHash
    );
    return { eventId: row.event_id, sequence: row.sequence, eventHash, occurredAt: row.occurred_at };
  }

  function verify(orgId) {
    if (!present(orgId)) throw new TypeError("Organizzazione non valida.");
    const rows = db.prepare(
      "SELECT * FROM audit_events WHERE org_id = ? ORDER BY sequence ASC"
    ).all(orgId);
    let previousHash = "";
    let expectedSequence = 1;
    for (const row of rows) {
      if (row.sequence !== expectedSequence || row.previous_hash !== previousHash) {
        return { valid: false, eventsChecked: expectedSequence - 1, invalidSequence: row.sequence };
      }
      const expectedHash = digest(eventPayload(row));
      if (expectedHash !== row.event_hash) {
        return { valid: false, eventsChecked: expectedSequence - 1, invalidSequence: row.sequence };
      }
      previousHash = row.event_hash;
      expectedSequence++;
    }
    return { valid: true, eventsChecked: rows.length, lastSequence: rows.length };
  }

  function list(orgId, { limit = 50, before } = {}) {
    if (!present(orgId)) throw new TypeError("Organizzazione non valida.");
    const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 50;
    const cursor = Number.isInteger(before) && before > 0 ? before : null;
    const rows = db.prepare(`
      SELECT sequence, event_id, actor_id, action, entity_type, entity_id,
             occurred_at, metadata, previous_hash, event_hash
      FROM audit_events
      WHERE org_id = ? AND (? IS NULL OR sequence < ?)
      ORDER BY sequence DESC
      LIMIT ?
    `).all(orgId, cursor, cursor, safeLimit);
    return rows.map(row => ({
      sequence: row.sequence,
      eventId: row.event_id,
      actorId: row.actor_id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      occurredAt: row.occurred_at,
      metadata: JSON.parse(row.metadata),
      previousHash: row.previous_hash,
      eventHash: row.event_hash,
    }));
  }

  return { append, list, verify };
}
