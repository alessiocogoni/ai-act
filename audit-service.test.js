import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createAuditService } from "./audit-service.js";

function fixture() {
  const db = new DatabaseSync(":memory:");
  let clock = 1000;
  let id = 0;
  const audit = createAuditService({
    db,
    now: () => ++clock,
    uuid: () => "event-" + ++id,
  });
  return { db, audit };
}

test("audit events are ordered, tenant-scoped and hash chained", () => {
  const { db, audit } = fixture();
  try {
    audit.append({ orgId: "org-a", actorId: "user-1", action: "workspace.created", entityType: "workspace", entityId: "org-a" });
    audit.append({ orgId: "org-a", actorId: "user-1", action: "workspace.updated", entityType: "workspace", entityId: "org-a", metadata: { fromVersion: 0, toVersion: 1, changedFields: ["data"] } });
    audit.append({ orgId: "org-b", actorId: "user-2", action: "workspace.created", entityType: "workspace", entityId: "org-b" });

    assert.equal(audit.verify("org-a").valid, true);
    assert.equal(audit.verify("org-a").eventsChecked, 2);
    assert.equal(audit.list("org-a").length, 2);
    assert.equal(audit.list("org-b").length, 1);
    assert.equal(audit.list("org-a")[0].action, "workspace.updated");
    assert.deepEqual(audit.list("org-a")[0].metadata.changedFields, ["data"]);
  } finally {
    db.close();
  }
});

test("audit pagination returns only earlier sequence numbers", () => {
  const { db, audit } = fixture();
  try {
    for (let i = 0; i < 5; i++) {
      audit.append({ orgId: "org-a", actorId: "user-1", action: "task.updated", entityType: "task", entityId: "task-" + i });
    }
    assert.deepEqual(audit.list("org-a", { limit: 2 }).map(x => x.sequence), [5, 4]);
    assert.deepEqual(audit.list("org-a", { limit: 2, before: 4 }).map(x => x.sequence), [3, 2]);
    assert.equal(audit.list("org-a", { limit: 1000 }).length, 5);
  } finally {
    db.close();
  }
});

test("tampering with an event invalidates the chain", () => {
  const { db, audit } = fixture();
  try {
    audit.append({ orgId: "org-a", actorId: "user-1", action: "workspace.created", entityType: "workspace" });
    audit.append({ orgId: "org-a", actorId: "user-1", action: "workspace.updated", entityType: "workspace" });
    db.prepare("UPDATE audit_events SET action = ? WHERE org_id = ? AND sequence = 1").run("tampered", "org-a");
    const result = audit.verify("org-a");
    assert.equal(result.valid, false);
    assert.equal(result.invalidSequence, 1);
  } finally {
    db.close();
  }
});

test("invalid events and oversized metadata are rejected", () => {
  const { db, audit } = fixture();
  try {
    assert.throws(() => audit.append({ orgId: "", actorId: "u", action: "x", entityType: "workspace" }), TypeError);
    assert.throws(() => audit.append({ orgId: "org-a", actorId: "u", action: "x", entityType: "workspace", metadata: { note: "x".repeat(5000) } }), TypeError);
    assert.throws(() => audit.append({ orgId: "org-a", actorId: "u", action: "x", entityType: "workspace", metadata: [] }), TypeError);
  } finally {
    db.close();
  }
});
