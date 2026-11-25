# Testing

`npm test` runs 180 tests with Node's built-in test runner and fails unless **100% of lines,
branches and functions** are covered, in both the server and the browser code. Tests run directly
on the TypeScript sources through Node's type stripping, so coverage is measured on the code
as written. It needs no network and no API key: Gemini and Open-Meteo are replaced by test doubles
([test/helpers.js](test/helpers.js)). CI runs it on every push with lint, the type check,
`npm audit`, registry signature checks, gitleaks and CodeQL.

## Suites

| Area           | Suite                                                                                                                                                                                                                                                           | What it proves                                                                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Air data       | [air.test.js](test/air.test.js)                                                                                                                                                                                                                                 | Geocoding then readings, unknown places (422), timeouts and outages (503), malformed and null readings, cancellation, caching                                                           |
| Exposure maths | [exposure.test.js](test/exposure.test.js)                                                                                                                                                                                                                       | AQI band boundaries, WHO multiple, mask advice, the next 24 hours, cleanest and dirtiest windows, PM2.5 avoided per hour, no forecast                                                   |
| Impact engine  | [impact.test.js](test/impact.test.js)                                                                                                                                                                                                                           | CO₂ per week and year for every commute swap, the written working, a source for every factor, group scaling, smoke changes, swaps that would not help                                   |
| Schemas        | [schemas.test.js](test/schemas.test.js)                                                                                                                                                                                                                         | Defaults, household and group size limits, unknown keys refused, control and bidirectional characters refused, the Gemini JSON Schema                                                   |
| Prompt         | [prompt.test.js](test/prompt.test.js)                                                                                                                                                                                                                           | Live facts stated, only helpful swaps offered, audience named, profile passed as escaped data, refinement, system rules                                                                 |
| Planner        | [planner.test.js](test/planner.test.js), [planner-fallback.test.js](test/planner-fallback.test.js)                                                                                                                                                              | Request shape, caching, model fallback, blocked prompts, malformed output, timeouts and quota errors, cancellation, repair prompts after a rejected plan, rules fallback and its limits |
| Plan checks    | [checks.test.js](test/checks.test.js), [screen.test.js](test/screen.test.js)                                                                                                                                                                                    | Plans missing the cleanest window, calling unhealthy air safe or quoting AQI figures not in the data are rejected; instruction-like user text is flagged and ordinary notes are not     |
| Rules fallback | [rules.test.js](test/rules.test.js)                                                                                                                                                                                                                             | A schema-valid plan from live data alone, with and without a forecast, swaps and fixes that fit the home                                                                                |
| Finishing      | [plan.test.js](test/plan.test.js)                                                                                                                                                                                                                               | Routine order, impacts attached, unhelpful and repeated swaps dropped, author recorded                                                                                                  |
| HTTP           | [app.test.js](test/app.test.js), [app-routes.test.js](test/app-routes.test.js), [assets.test.js](test/assets.test.js), [rate-limit.test.js](test/rate-limit.test.js)                                                                                            | Validation errors, 405/413/415/429, cross-site refusal, security headers, `security.txt`, ETags, compression, path traversal                                                            |
| Platform       | [config.test.js](test/config.test.js), [log.test.js](test/log.test.js), [cache.test.js](test/cache.test.js), [server.test.js](test/server.test.js), [vercel.test.js](test/vercel.test.js)                                                                       | Secret file handling, key masking in logs, LRU expiry, a real server start and graceful shutdown, and the Vercel function serving the same app                                          |
| Browser state  | [state.test.js](test/state.test.js), [storage.test.js](test/storage.test.js)                                                                                                                                                                                    | New plan, refinement keeping progress, undo, the combined impact of chosen swaps; saved plans round-trip, unusable data is discarded and unavailable storage never breaks the page      |
| Browser UI     | [ui-form](test/ui-form.test.js), [ui-plan](test/ui-plan.test.js), [ui-saved](test/ui-saved.test.js), [ui-notices](test/ui-notices.test.js), [main.test.js](test/main.test.js), [render.test.js](test/render.test.js), [calendar.test.js](test/calendar.test.js) | The real `index.html` in jsdom: validation and focus, errors, rendering, calendar links, persistence, refine, undo, reset, rule-written community plans                                 |
| Accessibility  | [ui-form](test/ui-form.test.js), [ui-notices](test/ui-notices.test.js), [contrast.test.js](test/contrast.test.js)                                                                                                                                               | axe-core with every WCAG 2.0–2.2 A, AA and AAA rule, before and after a plan renders; colour token contrast computed for both schemes                                                   |
| Conventions    | [conventions.test.js](test/conventions.test.js), [source.test.js](test/source.test.js)                                                                                                                                                                          | Layered imports, module and export documentation, file size, no HTML parsing or stray logging, no hidden characters                                                                     |

## Live evaluation

`npm run eval` ([test/gemini.eval.js](test/gemini.eval.js)) makes three real requests with live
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
