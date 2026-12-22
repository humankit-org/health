# HumanKit Health

An interactive, fully client-side explorer of how lifestyle factors are
associated with mortality, life expectancy, and wellbeing. Every estimate cites
published research; inputs stay in this browser tab only and are never sent or
logged.

**Current model:** Li 2018 joint tables for the five core factors (graded
continuously between published band anchors; measured VO₂ max and body fat
supersede activity/height-weight via documented conversions), multiplied by
the sourced marginal effects of each other applicable input, then passed
through configurable diminishing-returns rails outside the realistic envelope.
Expected age comes from the combined all-cause hazard. The function choice
(`none`/`smooth`/`logistic`/`bracket`) and optional domain grouping live on
`sources.html`; all parameters live in `js/factors.js`. The old "multiply
every HR and hard clamp" total stays retired. Calculator inputs are kept in
this tab's `sessionStorage` (cleared when the tab closes) so navigating to
About/Sources and back preserves them; the model-function preference lives in
`localStorage` (no health inputs). Nothing is sent or logged.

**Page frame:** inputs with `%` research chips on the left (rebased to the
starting profile; zero-effect chips are hidden, so the default profile has
none; step-band values are kept exactly and eased visually between bands,
never interpolated); all-cause, expected age, cancer, CVD with one “What affects this”
dropdown each on the right (sliders currently affecting the metric, largest
first, with source links, numeric % effects, green-smiley good / red-frowning
bad faces, and an open-only "From biggest to smallest impacting factors" note;
cognition/happiness keep numeric contributions) plus small
cognition/happiness cards and findings). The output pane scrolls without
a visible scrollbar; wheel/trackpad scrolling flows continuously from the pane
into the page at its edges. Method and limitations live on `sources.html`; the
combiner controls and the current outputs preview are always visible there.
Population baseline defaults to the European Union and is sorted
alphabetically.

## Run locally

```bash
python -m http.server 8000
# http://localhost:8000
```

Opening `index.html` directly also works — no build step, no dependencies.

## Test

```bash
node tests/engine.test.js
node tests/score.test.js
node tests/joint.test.js
node tests/combiner.test.js
node tests/state.test.js
```

## Docs

- `MODEL.md` — what went wrong, what we tried, the joint-model decisions, and
  the implementation plan.
- `PLAN.md` — the staged migration plan and the remaining data-blocked work.
- `AUDIT.md` — research audit of the migration and the "soft clamp" analysis.
- `IMPLEMENTATION.md` — the approved step-by-step handoff for the continuous
  model + single-frame UI (implemented on `joint-continuous`).
- `COMBINER.md` — v1.1.0 handoff/results: Li core × marginal extras,
  diminishing-returns rails, optional domain grouping, session input
  persistence, the always-visible sources outputs preview, and Task 6 UI
  refinements.
- `AUDIT-2026-12-22.md` — audit findings, owner decisions, and which fixes
  were implemented vs deferred.
- `AGENTS.md` — project rules and architecture for contributors/agents.
- `sources.html` — method, limitations, and the full reference list.

## License

MIT
