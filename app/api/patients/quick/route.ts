import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { auditLog, outboxEvent, recordStatusChange } from '@/lib/audit';
import { requireUser, roleCan } from '@/lib/auth';
import { hashIdentifier, maskAbha, normalizeAadhaar, normalizeAbha } from '@/lib/crypto';
import { isDemoMode, query } from '@/lib/db';
import { quickRegister } from '@/lib/mock-store';
import { nextPatientCode, nextSampleId } from '@/lib/sequence';
import { quickRegisterSchema } from '@/lib/validators';

// Phase 1 of the two-phase registration flow (brief section 3.2).
//
// The coordinator is standing at a collection desk with a queue. Registering a
// patient, creating the sample and getting a barcode used to be three separate
// round trips across two page regions. This does all of it in one call and
// returns the sample, so the next screen is the printable label.
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (!roleCan(user, 'register')) {
      return NextResponse.json({ error: 'Your role cannot register patients.' }, { status: 403 });
    }
    const body = quickRegisterSchema.parse(await request.json());

    if (isDemoMode) {
      const result = quickRegister(body, user);
      if ('duplicate' in result && result.duplicate) {
        return NextResponse.json(
          { error: 'This Aadhaar is already registered.', duplicate: result.duplicate },
          { status: 409 }
        );
      }
      return NextResponse.json(result, { status: 201 });
    }

    const aadhaar = normalizeAadhaar(body.aadhaar);
    const abha = normalizeAbha(body.abhaNumber);
    const aadhaarHash = aadhaar ? hashIdentifier(aadhaar) : null;
    const abhaHash = abha ? hashIdentifier(abha) : null;

    const existing = await query<any>(
      `SELECT p.id,
              p.patient_code as "patientCode",
              p.full_name as "fullName",
              p.center_id as "centerId",
              c.name as "centerName",
              (SELECT s.sample_id FROM samples s WHERE s.patient_id = p.id ORDER BY s.collection_date DESC LIMIT 1) as "lastSampleId",
              (SELECT s.collection_date FROM samples s WHERE s.patient_id = p.id ORDER BY s.collection_date DESC LIMIT 1) as "lastCollectionDate"
       FROM patients p
       LEFT JOIN patient_identifiers pi ON pi.patient_id = p.id
       LEFT JOIN centers c ON c.id = p.center_id
       WHERE pi.aadhaar_hash = $1
       LIMIT 1`,
      [aadhaarHash]
    );

    if (existing.length) {
      const match = existing[0];
      await auditLog(user, 'QUICK_REGISTER_DUPLICATE', 'patient', match.id, { centerId: user.centerId });
      return NextResponse.json(
        {
          error: 'This Aadhaar is already registered.',
          duplicate: {
            patientCode: match.patientCode,
            fullName: match.centerId === user.centerId ? match.fullName : undefined,
            centerName: match.centerName,
            sameCenter: match.centerId === user.centerId,
            lastSampleId: match.lastSampleId,
            lastCollectionDate: match.lastCollectionDate
          }
        },
        { status: 409 }
      );
    }

    const patientRows = await query<any>(
      `INSERT INTO patients(patient_code, full_name, age_years, gender, mobile, center_id, consent, created_by)
       VALUES($1,$2,$3,'female',$4,$5,$6,$7)
       RETURNING id, patient_code as "patientCode", full_name as "fullName"`,
      [await nextPatientCode(user.centerId), body.fullName.trim(), body.ageYears, body.mobile, user.centerId, body.consent, user.id]
    );
    const patient = patientRows[0];

    await query(
      `INSERT INTO patient_identifiers(patient_id, aadhaar_hash, aadhaar_last4, abha_hash, abha_number)
       VALUES($1,$2,$3,$4,$5)`,
      [patient.id, aadhaarHash, aadhaar ? aadhaar.slice(-4) : null, abhaHash, abha ? maskAbha(abha) : null]
    );

    const sampleRows = await query<any>(
      `INSERT INTO samples(sample_id, patient_id, center_id, collection_mode, collected_by)
       VALUES($1,$2,$3,$4,$5)
       RETURNING id, sample_id as "sampleId", collection_date as "collectionDate", status`,
      [await nextSampleId(user.centerId), patient.id, user.centerId, body.collectionMode, user.id]
    );
    const sample = sampleRows[0];

    await recordStatusChange(user, sample.id, null, 'COLLECTED', `Collected at ${user.centerName || 'spoke'}`);
    await auditLog(user, 'QUICK_REGISTERED', 'sample', sample.id, {
      patientId: patient.id,
      sampleId: sample.sampleId,
      aadhaarStoredAsHash: Boolean(aadhaarHash)
    });
    await outboxEvent('SAMPLE_COLLECTED', 'sample', sample.id, { ...sample, patientId: patient.id });

    return NextResponse.json(
      {
        patient,
        sample: {
          ...sample,
          patientName: patient.fullName,
          aadhaarLast4: aadhaar ? aadhaar.slice(-4) : null,
          centerName: user.centerName
        }
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error, 'patients/quick');
  }
}
