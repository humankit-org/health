# HumanKit Health

An interactive, fully client-side explorer of how lifestyle factors are
associated with mortality, life expectancy, and wellbeing. Every estimate cites
published research; nothing you enter is stored, sent, or logged.

**Current model:** Li 2018 joint tables for the five core factors (graded
continuously between published band anchors; measured VO₂ max and body fat
supersede activity/height-weight via documented conversions), multiplied by
the sourced marginal effects of each other applicable input, then passed
through configurable diminishing-returns rails outside the realistic envelope.
Expected age comes from the combined all-cause hazard. The function choice
(`none`/`smooth`/`logistic`/`bracket`) and optional domain grouping live on
`sources.html`; all parameters live in `js/factors.js`. The old "multiply
every HR and hard clamp" total stays retired; the only stored browser data is
the model-function preference (never health inputs).

**Page frame:** inputs with `%` research chips on the left; all-cause,
expected age, cancer, CVD with one quantitative “What affects this” dropdown
each on the right (plus small cognition/happiness cards and findings). Method
and limitations live on `sources.html`.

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
```

## Docs

- `MODEL.md` — what went wrong, what we tried, the joint-model decisions, and
  the implementation plan.
- `PLAN.md` — the staged migration plan and the remaining data-blocked work.
- `AUDIT.md` — research audit of the migration and the "soft clamp" analysis.
- `IMPLEMENTATION.md` — the approved step-by-step handoff for the continuous
  model + single-frame UI (implemented on `joint-continuous`).
- `COMBINER.md` — v1.1.0 handoff/results: Li core × marginal extras,
  diminishing-returns rails, and optional domain grouping.
- `AGENTS.md` — project rules and architecture for contributors/agents.
- `sources.html` — method, limitations, and the full reference list.

## License

MIT
