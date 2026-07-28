'use client';

import { useCallback, useEffect } from 'react';

// Barcode scanner support.
//
// How the hardware works: a USB or Bluetooth barcode scanner is not a camera
// peripheral to the browser -- it enumerates as a KEYBOARD ("HID keyboard
// wedge"). When it reads a label it types the decoded characters into whatever
// element has focus, very fast, then sends a terminator, which is Enter on
// virtually every scanner's default configuration.
//
// So the only thing that matters is: THE SCAN BOX MUST HAVE FOCUS.
//
// An earlier version of this file also listened for keystrokes at the document
// level, so a scan would be caught even when focus was elsewhere. That turned
// out to be actively harmful: with both paths live, a scan that arrived while
// the box happened to have focus was captured twice, and a refocus landing
// mid-scan split one barcode across the two paths -- producing a spurious
// "not found" followed by a phantom success. One capture point only.
//
// Focus is instead held aggressively: the box takes focus on mount, reclaims it
// whenever the operator clicks dead space, and is re-checked on a timer as a
// backstop. The operator never has to click anything.

// Scanners can be configured with prefixes and suffixes, and some keyboard
// layouts deliver stray whitespace. Hyphens are stripped so a scanner that is
// configured to omit them still matches. Our barcodes are A-Z, 0-9 and hyphen
// only -- deliberately, because that set survives every keyboard layout a
// wedge might be interpreted under.
export function normaliseCode(raw: string) {
  return raw.replace(/[\s-]/g, '').trim().toUpperCase();
}

// Keeps the scan box focused so the scanner always has somewhere to type.
export function useStickyFocus(
  ref: React.RefObject<HTMLInputElement | null>,
  enabled = true
) {
  const refocus = useCallback(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el || el.disabled) return;
    const active = document.activeElement as HTMLElement | null;
    if (active === el) return;
    // Never fight the operator while they are entering text somewhere else --
    // a courier name, a search box.
    //
    // Buttons and links are deliberately NOT in this list. Clicking one leaves
    // focus sitting on it, and that is exactly the state we must recover from:
    // the hub operator clicks "Open" on a batch and then immediately scans, so
    // treating a focused button as "busy" sent every scan into a dead element.
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    el.focus();
  }, [ref, enabled]);

  useEffect(() => {
    if (!enabled) return;
    refocus();

    // Reclaim focus after a click on dead space, which is the common way it
    // gets lost mid-session.
    const onPointerUp = () => setTimeout(refocus, 0);
    document.addEventListener('pointerup', onPointerUp);

    // Backstop for anything the click handler misses.
    const timer = setInterval(refocus, 2000);

    return () => {
      document.removeEventListener('pointerup', onPointerUp);
      clearInterval(timer);
    };
  }, [refocus, enabled]);

  return refocus;
}

// ---------------------------------------------------------------- feedback

// The operator is looking at the vial, not the screen, so the outcome has to be
// audible. Web Audio needs no asset files.
type Tone = 'ok' | 'duplicate' | 'error';

let audioContext: AudioContext | null = null;

function beep(frequency: number, ms: number, delayMs = 0) {
  try {
    audioContext ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    const ctx = audioContext;
    if (ctx.state === 'suspended') ctx.resume();
    const start = ctx.currentTime + delayMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    // Short attack and release so rapid scans do not click.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.09, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + ms / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + ms / 1000 + 0.02);
  } catch {
    // Audio is an enhancement; a blocked AudioContext must never break scanning.
  }
}

export function scanFeedback(tone: Tone) {
  if (tone === 'ok') beep(1046, 70);                                   // one short high note
  else if (tone === 'duplicate') { beep(660, 60); beep(660, 60, 110); } // two mid notes
  else beep(180, 260);                                                 // one long low buzz

  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(tone === 'error' ? [120, 60, 120] : 40);
  }
}
