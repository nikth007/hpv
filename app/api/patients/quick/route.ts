import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { auditLog, outboxEvent, recordStatusChange } from '@/lib/audit';
import { requireUser, roleCan } from '@/lib/auth';
import { hashIdentifier, maskAbha, normalizeAadhaar, normalizeAbha } from '@/lib/crypto';
import { isDemoMode, query } from '@/lib/db';
import { decideDuplicate, linkPatients } from '@/lib/duplicates';
import { quickRegister } from '@/lib/mock-store';
import { nextPatientCode, nextSampleId } from '@/lib/sequence';
import { quickRegisterSchema } from '@/lib/validators';
import { AppError } from '@/lib/api-error';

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
      if ('blockMessage' in result && result.blockMessage) {
        return NextResponse.json({ error: result.blockMessage, duplicate: result.duplicate }, { status: 409 });
      }
      return NextResponse.json(result, { status: 201 });
    }

    const aadhaar = normalizeAadhaar(body.aadhaar);
    const abha = normalizeAbha(body.abhaNumber);
    const aadhaarHash = aadhaar ? hashIdentifier(aadhaar) : null;
    const abhaHash = abha ? hashIdentifier(abha) : null;
    const uhid = body.uhid || null;

    const decision = await decideDuplicate(user, aadhaarHash, abhaHash, uhid);

    if (decision.action === 'BLOCK') {
      await auditLog(user, 'QUICK_REGISTER_BLOCKED_DUPLICATE', 'patient', decision.match.patientId, {
        daysSinceLastSample: decision.match.daysSinceLastSample,
        uhidProvided: Boolean(uhid)
      });
      return NextResponse.json({ error: decision.message, duplicate: decision.match }, { status: 409 });
    }

    let patient: any;
    let notice: string | null = null;

    if (decision.action === 'REUSE') {
      // A later screening round for someone this centre already holds: add the
      // sample to the existing record rather than creating a second patient.
      const rows = await query<any>(
        `SELECT p.id, p.patient_code as "patientCode", p.full_name as "fullName", p.uhid,
                pi.aadhaar_last4 as "aadhaarLast4"
         FROM patients p LEFT JOIN patient_identifiers pi ON pi.patient_id = p.id
         WHERE p.id = $1`,
        [decision.patientId]
      );
      patient = rows[0];
      // Fill identifiers this record did not have yet; never overwrite one.
      if (aadhaarHash || abhaHash) {
        await query(
          `UPDATE patient_identifiers
           SET aadhaar_hash = COALESCE(aadhaar_hash, $2), aadhaar_last4 = COALESCE(aadhaar_last4, $3),
               abha_hash = COALESCE(abha_hash, $4), abha_number = COALESCE(abha_number, $5)
           WHERE patient_id = $1`,
          [patient.id, aadhaarHash, aadhaar ? aadhaar.slice(-4) : null, abhaHash, abha ? maskAbha(abha) : null]
        );
        patient.aadhaarLast4 ||= aadhaar ? aadhaar.slice(-4) : null;
      }
      if (decision.setUhid) {
        // Registered before UHID capture: record her UHID on the existing record.
        await query(`UPDATE patients SET uhid = $1, updated_at = now() WHERE id = $2 AND uhid IS NULL`, [decision.setUhid, patient.id]);
        patient.uhid = decision.setUhid;
        await auditLog(user, 'PATIENT_UHID_RECORDED', 'patient', patient.id, { source: 'quick_register' });
      }
      notice = `Existing patient ${patient.patientCode} reused — last screened ${decision.match.daysSinceLastSample ?? 'over 30'} days ago.`;
    } else {
      let patientRows: any[];
      try {
        patientRows = await query<any>(
          `INSERT INTO patients(patient_code, full_name, age_years, gender, mobile, center_id, consent, uhid, created_by)
           VALUES($1,$2,$3,'female',$4,$5,$6,$7,$8)
           RETURNING id, patient_code as "patientCode", full_name as "fullName", uhid`,
          [await nextPatientCode(user.centerId), body.fullName.trim(), body.ageYears, body.mobile, user.centerId, body.consent, uhid, user.id]
        );
      } catch (error: any) {
        // Two desks registering the same UHID at the same moment.
        if (String(error?.message || '').includes('idx_patients_uhid_center')) {
          throw new AppError('This UHID was registered at this centre a moment ago. Search for her and collect the sample from her record.', 409);
        }
        throw error;
      }
      patient = patientRows[0];

      await query(
        `INSERT INTO patient_identifiers(patient_id, aadhaar_hash, aadhaar_last4, abha_hash, abha_number)
         VALUES($1,$2,$3,$4,$5)`,
        [patient.id, aadhaarHash, aadhaar ? aadhaar.slice(-4) : null, abhaHash, abha ? maskAbha(abha) : null]
      );

      if (decision.action === 'LINK') {
        // Registered before at another spoke: allowed, but the two records are
        // linked so follow-up at either site can see the other's history.
        const byUhid = decision.matchedBy === 'uhid';
        await linkPatients(user, patient.id, decision.match.patientId, byUhid ? 'SAME_UHID_DIFFERENT_CENTER' : 'SAME_IDENTIFIER_DIFFERENT_CENTER');
        await auditLog(user, 'PATIENT_LINKED_ACROSS_CENTERS', 'patient', patient.id, {
          linkedPatientId: decision.match.patientId,
          otherCenterId: decision.match.centerId,
          matchedBy: decision.matchedBy
        });
        notice = byUhid
          ? `This UHID is also registered at ${decision.match.centerName || 'another centre'}. The records have been linked.`
          : `This person is also registered at ${decision.match.centerName || 'another centre'}. The records have been linked.`;
      }
    }

    const sampleRows = await query<any>(
      `INSERT INTO samples(sample_id, patient_id, center_id, collection_mode, collected_by, his_visit_id)
       VALUES($1,$2,$3,$4,$5,$6)
       RETURNING id, sample_id as "sampleId", collection_date as "collectionDate", status, his_visit_id as "hisVisitId"`,
      [await nextSampleId(user.centerId), patient.id, user.centerId, body.collectionMode, user.id, body.hisVisitId || null]
    );
    const sample = sampleRows[0];

    await recordStatusChange(user, sample.id, null, 'COLLECTED', `Collected at ${user.centerName || 'spoke'}`);
    await auditLog(user, 'QUICK_REGISTERED', 'sample', sample.id, {
      patientId: patient.id,
      sampleId: sample.sampleId,
      aadhaarStoredAsHash: Boolean(aadhaarHash),
      uhidProvided: Boolean(patient.uhid)
    });
    // HIS consumes this event: UHID + visit ID say which record and encounter.
    await outboxEvent('SAMPLE_COLLECTED', 'sample', sample.id, { ...sample, patientId: patient.id, uhid: patient.uhid || null }, 'his');

    return NextResponse.json(
      {
        patient,
        notice,
        sample: {
          ...sample,
          patientName: patient.fullName,
          uhid: patient.uhid || null,
          aadhaarLast4: aadhaar ? aadhaar.slice(-4) : patient.aadhaarLast4 || null,
          centerName: user.centerName
        }
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error, 'patients/quick');
  }
}
