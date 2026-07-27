import { isDatabaseEnabled, isUuid, query } from './db';
import type { SessionUser } from './types';

export async function auditLog(
  user: SessionUser | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata: Record<string, unknown> = {}
) {
  if (!isDatabaseEnabled) return;
  await query(
    `INSERT INTO audit_logs(user_id, action, entity_type, entity_id, metadata)
     VALUES($1,$2,$3,$4,$5)`,
    [user?.id ?? null, action, entityType, entityId && isUuid(entityId) ? entityId : null, JSON.stringify(metadata)]
  );
}

// Brief section 4.3: every status transition for every sample is recorded.
// Insert-only -- the table carries DO INSTEAD NOTHING rules against UPDATE and
// DELETE, so history cannot be rewritten.
export async function recordStatusChange(
  user: SessionUser | null,
  sampleIds: string | string[],
  fromStatus: string | null,
  toStatus: string,
  notes?: string | null
) {
  if (!isDatabaseEnabled) return;
  const ids = (Array.isArray(sampleIds) ? sampleIds : [sampleIds]).filter((id) => isUuid(id));
  if (!ids.length) return;
  // One statement for the whole batch: dispatch and receipt move 40+ samples at
  // a time and must not become 40 round trips.
  await query(
    `INSERT INTO sample_status_log(sample_id, from_status, to_status, performed_by_user_id, notes)
     SELECT id, $2, $3, $4, $5 FROM unnest($1::uuid[]) AS id`,
    [ids, fromStatus, toStatus, user?.id ?? null, notes ?? null]
  );
}

export async function outboxEvent(
  eventType: string,
  aggregateType: string,
  aggregateId: string,
  payload: Record<string, unknown>,
  targetSystem = 'future-integrations'
) {
  if (!isDatabaseEnabled) return;
  await query(
    `INSERT INTO outbox_events(event_type, aggregate_type, aggregate_id, payload, target_system)
     VALUES($1,$2,$3,$4,$5)`,
    [eventType, aggregateType, aggregateId, JSON.stringify(payload), targetSystem]
  );
}
