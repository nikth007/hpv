import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { isDatabaseEnabled, query } from '@/lib/db';

// Staging receiver for future LIS/HIS integration.
//
// This endpoint was unauthenticated AND wrote to the database with an arbitrary
// JSON body, so any internet caller could fill outbox_events. It now requires an
// HMAC signature over the raw body using LIS_WEBHOOK_SECRET. For production also
// add a source IP allowlist and replay protection (a nonce plus timestamp window).
const SIGNATURE_HEADER = 'x-lis-signature';

function timingSafeEquals(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function isAuthorised(request: Request, rawBody: string) {
  const secret = process.env.LIS_WEBHOOK_SECRET;
  // No secret configured means the integration is not live; refuse rather than
  // fall open.
  if (!secret) return false;
  const provided = request.headers.get(SIGNATURE_HEADER);
  if (!provided) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeEquals(provided.trim().toLowerCase(), expected);
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();

    if (!isAuthorised(request, rawBody)) {
      // Deliberately vague: an unauthenticated caller learns nothing about
      // whether the secret is missing or merely wrong.
      return NextResponse.json({ error: 'This request could not be verified.' }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      return NextResponse.json({ error: 'The request body was not valid JSON.' }, { status: 400 });
    }

    if (!isDatabaseEnabled) {
      return NextResponse.json({ accepted: true, mode: 'demo', message: 'Webhook accepted in demo mode; no database write performed.' });
    }

    await query(
      `INSERT INTO outbox_events(event_type, aggregate_type, aggregate_id, payload, target_system, status)
       VALUES('LIS_WEBHOOK_RECEIVED','integration',gen_random_uuid(),$1,'lis','pending')`,
      [JSON.stringify(payload)]
    );

    return NextResponse.json({ accepted: true });
  } catch (error) {
    return errorResponse(error, 'integrations/lis/webhook');
  }
}
