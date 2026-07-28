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
