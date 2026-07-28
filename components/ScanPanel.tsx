'use client';

import { CheckCircle2, ScanLine, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { normaliseCode, scanFeedback, useStickyFocus } from '@/lib/scanner';

export type ScanOutcome = { tone: 'ok' | 'duplicate' | 'error'; message: string };

// Shared scanning surface for the dispatch desk and the hub receipt bench.
//
// Designed for someone holding a vial in one hand and a scanner in the other:
// no clicking required (the box holds its own focus), audible confirmation, and
// a result panel large enough to read from arm's length.
export default function ScanPanel({
  title,
  hint,
  progress,
  onScan,
  enabled = true
}: {
  title: string;
  hint?: string;
  progress?: { done: number; total: number };
  onScan: (code: string) => ScanOutcome;
  enabled?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const [last, setLast] = useState<(ScanOutcome & { code: string; at: number }) | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const refocus = useStickyFocus(inputRef, enabled);

  function handle(rawCode: string) {
    const code = normaliseCode(rawCode);
    if (!code) return;
    const outcome = onScan(code);
    scanFeedback(outcome.tone);
    setLast({ ...outcome, code: rawCode.trim().toUpperCase(), at: Date.now() });
    setTyped('');
    refocus();
  }

  // Clear the flash so a repeated identical scan still reads as a new event.
  useEffect(() => {
    if (!last) return;
    const t = setTimeout(() => setLast((l) => (l && Date.now() - l.at >= 2400 ? null : l)), 2500);
    return () => clearTimeout(t);
  }, [last]);

  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className={`scan-panel${enabled ? '' : ' is-disabled'}`}>
      <div className="scan-head">
        <span className="scan-title"><ScanLine size={18} aria-hidden="true" />{title}</span>
        {progress && (
          <span className="scan-progress" aria-live="polite">
            <strong>{progress.done}</strong> of {progress.total}
          </span>
        )}
      </div>

      {progress && (
        <div className="viz-bar-track" style={{ marginBottom: 10 }}>
          <span className="viz-bar-fill" style={{ width: `${pct}%`, background: pct === 100 ? '#0ca30c' : '#2a78d6' }} />
        </div>
      )}

      <input
        ref={inputRef}
        data-scan-input="true"
        className="input scan-input"
        value={typed}
        disabled={!enabled}
        autoComplete="off"
        spellCheck={false}
        placeholder="Ready to scan"
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handle(typed);
          }
        }}
        aria-label="Scan or enter a sample barcode"
      />

      <p className="mini scan-hint">
        {hint || 'This box keeps itself focused — just scan.'}
      </p>

      {/* Large, colour-plus-icon-plus-text result: the operator glances, not reads. */}
      <div className={`scan-result${last ? ` tone-${last.tone}` : ' is-idle'}`} role="status" aria-live="assertive">
        {last ? (
          <>
            {last.tone === 'ok' ? <CheckCircle2 size={22} aria-hidden="true" /> : <XCircle size={22} aria-hidden="true" />}
            <div>
              <strong>{last.message}</strong>
              <span>{last.code}</span>
            </div>
          </>
        ) : (
          <span className="mini">Waiting for a scan...</span>
        )}
      </div>
    </div>
  );
}
