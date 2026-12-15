# HumanKit Health

An interactive, fully client-side explorer of how lifestyle factors are
associated with mortality, life expectancy, and wellbeing. Every estimate cites
published research; nothing you enter is stored, sent, or logged.

**Current model:** joint mortality/life-expectancy tables (Li 2018) with
country/age baselines (UN WPP 2024), plus isolated per-input marginal effects for
attribution. The five core factors are graded continuously between Li's
published band anchors; measured VO₂ max and body fat feed the joint model via
documented conversions. The old "multiply every HR and clamp" total is retired
from the headline; it survives only as a legacy attribution layer.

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
```

## Docs

- `MODEL.md` — what went wrong, what we tried, the joint-model decisions, and
  the implementation plan.
- `PLAN.md` — the staged migration plan and the remaining data-blocked work.
- `AUDIT.md` — research audit of the migration and the "soft clamp" analysis.
- `IMPLEMENTATION.md` — the approved step-by-step handoff for the continuous
  model + single-frame UI (implemented on `joint-continuous`).
- `AGENTS.md` — project rules and architecture for contributors/agents.
- `sources.html` — method, limitations, and the full reference list.

## License

MIT
