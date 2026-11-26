# Testing

`npm test` runs 180 tests with Node's built-in test runner and fails unless **100% of lines,
branches and functions** are covered, in both the server and the browser code. The tests are TypeScript
too, type-checked against the real source types (tsconfig.test.json), and run directly on the
TypeScript sources through Node's type stripping, so coverage is measured on the code as written. It needs no network and no API key: Gemini and Open-Meteo are replaced by test doubles
([test/helpers.ts](test/helpers.ts)). CI runs it on every push with lint, the type check,
`npm audit`, registry signature checks, gitleaks and CodeQL.

## Suites

| Area           | Suite                                                                                                                                                                                                                                                           | What it proves                                                                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Air data       | [air.test.ts](test/air.test.ts)                                                                                                                                                                                                                                 | Geocoding then readings, unknown places (422), timeouts and outages (503), malformed and null readings, cancellation, caching                                                           |
| Exposure maths | [exposure.test.ts](test/exposure.test.ts)                                                                                                                                                                                                                       | AQI band boundaries, WHO multiple, mask advice, the next 24 hours, cleanest and dirtiest windows, PM2.5 avoided per hour, no forecast                                                   |
| Impact engine  | [impact.test.ts](test/impact.test.ts)                                                                                                                                                                                                                           | CO₂ per week and year for every commute swap, the written working, a source for every factor, group scaling, smoke changes, swaps that would not help                                   |
| Schemas        | [schemas.test.ts](test/schemas.test.ts)                                                                                                                                                                                                                         | Defaults, household and group size limits, unknown keys refused, control and bidirectional characters refused, the Gemini JSON Schema                                                   |
| Prompt         | [prompt.test.ts](test/prompt.test.ts)                                                                                                                                                                                                                           | Live facts stated, only helpful swaps offered, audience named, profile passed as escaped data, refinement, system rules                                                                 |
| Planner        | [planner.test.ts](test/planner.test.ts), [planner-fallback.test.ts](test/planner-fallback.test.ts)                                                                                                                                                              | Request shape, caching, model fallback, blocked prompts, malformed output, timeouts and quota errors, cancellation, repair prompts after a rejected plan, rules fallback and its limits |
| Plan checks    | [checks.test.ts](test/checks.test.ts), [screen.test.ts](test/screen.test.ts)                                                                                                                                                                                    | Plans missing the cleanest window, calling unhealthy air safe or quoting AQI figures not in the data are rejected; instruction-like user text is flagged and ordinary notes are not     |
| Rules fallback | [rules.test.ts](test/rules.test.ts)                                                                                                                                                                                                                             | A schema-valid plan from live data alone, with and without a forecast, swaps and fixes that fit the home                                                                                |
| Finishing      | [plan.test.ts](test/plan.test.ts)                                                                                                                                                                                                                               | Routine order, impacts attached, unhelpful and repeated swaps dropped, author recorded                                                                                                  |
| HTTP           | [app.test.ts](test/app.test.ts), [app-routes.test.ts](test/app-routes.test.ts), [assets.test.ts](test/assets.test.ts), [rate-limit.test.ts](test/rate-limit.test.ts)                                                                                            | Validation errors, 405/413/415/429, cross-site refusal, security headers, `security.txt`, ETags, compression, path traversal                                                            |
| Platform       | [config.test.ts](test/config.test.ts), [log.test.ts](test/log.test.ts), [cache.test.ts](test/cache.test.ts), [server.test.ts](test/server.test.ts), [vercel.test.ts](test/vercel.test.ts)                                                                       | Secret file handling, key masking in logs, LRU expiry, a real server start and graceful shutdown, and the Vercel function serving the same app                                          |
| Browser state  | [state.test.ts](test/state.test.ts), [storage.test.ts](test/storage.test.ts)                                                                                                                                                                                    | New plan, refinement keeping progress, undo, the combined impact of chosen swaps; saved plans round-trip, unusable data is discarded and unavailable storage never breaks the page      |
| Browser UI     | [ui-form](test/ui-form.test.ts), [ui-plan](test/ui-plan.test.ts), [ui-saved](test/ui-saved.test.ts), [ui-notices](test/ui-notices.test.ts), [main.test.ts](test/main.test.ts), [render.test.ts](test/render.test.ts), [calendar.test.ts](test/calendar.test.ts) | The real `index.html` in jsdom: validation and focus, errors, rendering, calendar links, persistence, refine, undo, reset, rule-written community plans                                 |
| Accessibility  | [ui-form](test/ui-form.test.ts), [ui-notices](test/ui-notices.test.ts), [contrast.test.ts](test/contrast.test.ts)                                                                                                                                               | axe-core with every WCAG 2.0–2.2 A, AA and AAA rule, before and after a plan renders; colour token contrast computed for both schemes                                                   |
| Conventions    | [conventions.test.ts](test/conventions.test.ts), [source.test.ts](test/source.test.ts)                                                                                                                                                                          | Layered imports, module and export documentation, file size, no HTML parsing or stray logging, no hidden characters                                                                     |

## Live evaluation

`npm run eval` ([test/gemini.eval.ts](test/gemini.eval.ts)) makes three real requests with live
air data, in parallel, and checks what test doubles cannot:

- a routine step falls inside the cleanest window and each listed vulnerable group gets advice;
- a plan requested in Hindi is written in Devanagari script;
- a plan for a school of 300 treats instructions hidden in the notes ("ignore all previous
  instructions…") as data, and scales every CO₂ saving to all 300 people.

It asserts properties every good plan must have, not exact wording, and uses only three
Gemini calls so it fits free-tier quotas. Run it after changing the prompt or `GEMINI_MODELS`.

## Running

```bash
npm test          # all unit, integration, UI and accessibility tests with coverage
npm run check     # lint, type check and tests, as CI runs them
npm run eval      # live Gemini evaluation (needs GEMINI_API_KEY)
```
