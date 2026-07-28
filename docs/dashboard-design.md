# Live dashboard — chart and colour decisions

Why each chart on `/dashboard` is the shape and colour it is. Colour was chosen
last, and every palette was run through a validator rather than eyeballed.

## Form, chosen before colour

| Card | Data's job | Form | Why not something else |
|---|---|---|---|
| Five "today" tiles | single current values | **stat tiles** | a five-bar chart of unrelated measures compares things that are not comparable |
| Samples collected, 14 days | trend over time, one series | **area + line** | one series needs no legend — the title names it |
| Where samples are right now | part-to-whole, ordered stages | **stacked bar** + bar list | a pie cannot be read at these proportions, and the stages are ordered |
| Result mix | part-to-whole, 3 states | **stacked bar** | states, so status colour + labels |
| Genotype of positives | magnitude comparison | **bar list** | — |
| Referral follow-up | ordered funnel stages | **bar list**, ordinal ramp | — |
| Referral conversion | one ratio against a limit | **meter** | not a two-slice pie |
| Samples / positivity by spoke | magnitude comparison | **bar list** | — |
| Age of women screened | magnitude across ordered bands | **bar list** | — |

## Palettes, validated not eyeballed

Run against `scripts/validate_palette.js` on the white card surface (`#ffffff`),
light mode.

**Ordinal blue** — pipeline stages, funnel, spoke comparison, age bands.
Steps 250/350/450/550/650 of the blue ramp:

```
#86b6ef  #5598e7  #2a78d6  #1c5cab  #104281   → ALL CHECKS PASS
  lightness monotone · adjacent ΔL ≥ 0.06 · light end 2.11:1 · single hue (3° spread)
```

The obvious first attempt failed and was corrected:

```
#b7d3f6 … (6 steps)  → FAILED
  light end #b7d3f6 at 1.54:1 — below the 2:1 floor
  #2a78d6 ↔ #256abf ΔL 0.048 — below the 0.06 floor
```

That is why the ramp starts at step 250, never 150, and skips every other step
rather than taking six consecutive ones.

**Status** — result mix and flags. Fixed palette, never themed:

```
good #0ca30c   warning #fab219   critical #d03b3b
```

The categorical validator flags `#fab219` for the lightness band and sub-3:1
contrast. That is expected and documented: status colours are a fixed palette
whose light-surface contrast is deliberately low, and the prescribed mitigation
is **icon + label**. So every status mark here ships with its text label and
count beside it — the legend under each stacked bar, the label on each bar row,
the `AlertTriangle` plus wording on the overdue-referrals flag. Colour never
carries the meaning alone.

## Other rules honoured

- **One axis.** No dual-axis chart anywhere. Positivity rate is its own card
  beside the count card rather than a second scale on one chart.
- **Legend for ≥ 2 series**, with the value and percentage direct-labelled.
- **2px surface gap** between adjacent stacked segments.
- **Hit targets wider than the marks** — the trend chart has 24px invisible
  hover columns over 3px dots.
- **Text wears text tokens**, never the series colour.
- **Reduced motion** — the live pulse is disabled under
  `prefers-reduced-motion`.

## Live updating

`/api/dashboard/live` is polled once a second. Three things keep that honest
rather than wasteful:

- **One round trip.** The endpoint is a single SQL statement returning one JSON
  document, not a dozen queries.
- **Paused while hidden.** The Page Visibility API stops polling when the tab is
  backgrounded and resumes with an immediate fetch, so a dashboard left open
  overnight costs nothing.
- **No overlapping requests.** A poll is skipped if the previous one is still in
  flight, so a slow link degrades to a lower refresh rate instead of a queue.

A failed poll does **not** blank the numbers. The last known figures stay on
screen and the badge switches to "Not updating — showing last known figures". A
dashboard that silently freezes while looking live is worse than one that admits
it has stopped.

Counters tween between values so an update reads as movement rather than a jump.

---

# Barcode scanning

## Is every barcode unique?

Yes, and it is guaranteed at three independent layers. Checked against the live
database:

```
samples_sample_id_key -> UNIQUE (sample_id)     database constraint
duplicate sample_id rows: 0                    12 samples, 12 distinct barcodes
characters outside [A-Z0-9-]: 0                keyboard-wedge safe
```

1. **Allocation** — `id_sequences` hands out each day's number with a single
   `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`. Verified with 8 concurrent
   clients × 30 allocations: exactly 1..240, no duplicates, no gaps.
2. **Application** — a collision retries with a fresh number.
3. **Database** — `UNIQUE (sample_id)`. Even if the first two failed, a
   duplicate `INSERT` physically cannot succeed.

The format is also deliberately scanner-safe: `HPV-STN-20260728-0001` uses only
A–Z, 0–9 and hyphen. That set survives every keyboard layout a wedge scanner
might be interpreted under, and encodes compactly in CODE128.

## How a scanner actually behaves

A USB or Bluetooth barcode scanner is **not** a camera peripheral to the
browser. It enumerates as a **keyboard** ("HID keyboard wedge"). On a read it
types the decoded characters into whatever element has focus — very fast — then
sends Enter.

Everything else follows from that:

| Consequence | What the app does |
|---|---|
| The scan goes wherever focus is | The scan box holds its own focus: on mount, after any click on dead space, and on a 2s backstop timer |
| Nothing tells the operator it worked | Distinct audio per outcome (Web Audio, no asset files) plus vibration on mobile |
| The operator is looking at the vial, not the screen | Result panel is large, colour + icon + sentence, readable at arm's length |
| Scanner configs vary | Codes are normalised — case-insensitive, whitespace and hyphens stripped — so a scanner set to omit hyphens still matches |

Audio: one short high note = accepted, two mid notes = already scanned, one long
low buzz = rejected.

## Two mistakes worth recording

**Two capture paths.** The first version also listened for keystrokes at the
document level, so a scan would register even when focus was elsewhere. With
both paths live, a scan arriving while the box happened to have focus was
processed twice — the second pass reporting the sample as a duplicate of itself
— and a refocus landing mid-scan split one barcode across the two paths,
producing a spurious "not found" followed by a phantom success. There is now
exactly one capture point.

**Refusing to take focus from a button.** The focus guard originally skipped
refocus whenever a `BUTTON` had focus, to avoid fighting the operator. But
clicking "Open" on a batch leaves focus on that button, which is precisely the
state to recover from — so every scan at the hub went into a dead element. The
guard now only defers to text-entry fields.

## Where scanning is wired in

- **Dispatch** (`/batches`) — scan each vial as it goes into the box. Faster
  than ticking 40 checkboxes and self-verifying: you cannot tick the wrong row.
- **Hub receipt** (`/hub`) — scan each vial out of the box. Unscanned rows sort
  to the top, and anything still unscanned is recorded as missing on confirm.

A scan of a vial that belongs to a *different* open batch says so by name, since
the usual cause is two consignments on one bench.

Verified end to end against the live database: 3 vials scanned into a manifest,
dispatched, then scanned in at the hub — duplicate scan flagged, off-manifest
barcode rejected, lowercase and hyphen-stripped scans accepted, receipt
confirmed, and the audit trail read
`(new) -> COLLECTED -> DISPATCHED -> RECEIVED_AT_HUB` with the right actor at
each step.
