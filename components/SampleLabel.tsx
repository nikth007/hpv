'use client';

import JsBarcode from 'jsbarcode';
import { useEffect, useRef } from 'react';
import { formatIstDate } from '@/lib/time';

// One label renderer for both the single-label page and the bulk sheet.
// The bulk sheet previously printed the sample ID as text only, with no
// barcode, so the only way to get scannable labels was to open one page per
// sample -- unworkable at 120 samples a day, and it left the hub receipt
// screen (which is built around scanning) with nothing to scan.
export default function SampleLabel({ sample }: { sample: any }) {
  const barcodeRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (sample?.sampleId && barcodeRef.current) {
      JsBarcode(barcodeRef.current, sample.sampleId, {
        format: 'CODE128',
        width: 2,
        height: 58,
        displayValue: false,
        margin: 0
      });
    }
  }, [sample?.sampleId]);

  return (
    <div className="label-sheet">
      <strong>HPV DNA SCREENING</strong>
      <svg ref={barcodeRef} aria-label={`Barcode ${sample?.sampleId || ''}`} />
      <div className="barcode">{sample?.sampleId}</div>
      <div>Patient: {sample?.patientName || '-'}</div>
      {sample?.uhid && <div>UHID: {sample.uhid}</div>}
      <div>Masked ID: Aadhaar ****{sample?.aadhaarLast4 || 'NA'}</div>
      <div>Center: {sample?.centerName || '-'}</div>
      <div>Collected: {formatIstDate(sample?.collectionDate)}</div>
    </div>
  );
}
