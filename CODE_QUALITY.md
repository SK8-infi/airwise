# Code quality

How AirWise is organised, the rules it is held to, and where each rule is enforced. Everything
here runs in `npm run check` and in CI.

## Measured

| Check                                                        | Result                                                                           |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Biome lint and format (recommended rules, plus limits below) | 0 findings                                                                       |
| TypeScript strict check of all JSDoc-typed JavaScript        | 0 errors                                                                         |
| SonarJS rule set (the rules behind SonarQube)                | 0 issues                                                                         |
| jscpd duplicate detection                                    | 0% duplicated lines                                                              |
| Test coverage                                                | 100% lines, branches and functions, enforced                                     |
| Size                                                         | 33 modules, about 2,000 lines of code without comments; largest module 210 lines |

## Layers

A module may import its own layer or a lower one, never sideways or upwards.
[test/conventions.test.js](test/conventions.test.js) parses every import and fails on a
violation.

| Layer | Folder           | Job                                                                                                              | May import       |
| ----- | ---------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------- |
| 0     | `src/core`       | Config, safe errors, logging, cache                                                                              | core             |
| 1     | `src/air`        | Live air data and exposure maths                                                                                 | core, air        |
| 2     | `src/plan`       | Schemas, impact engine, prompt, planner, Gemini calls, plan checks, input screen, rules fallback and its wording | core, air, plan  |
| 3     | `src/http`       | Routes, security headers, validation, assets, rate limits                                                        | core, plan, http |
| 4     | `src/compose.js` | Composition root: the only place adapters are chosen                                                             | everything       |
| -     | `public/js`      | Browser modules; share server types through JSDoc only                                                           | `public/js` only |

## SOLID, with the files that show it

| Principle             | Where                                                                                                                                                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Single responsibility | Each module states its one job in its opening comment (enforced): fetching air ([client.js](src/air/client.js)), exposure maths ([exposure.js](src/air/exposure.js)), impact ([impact.js](src/plan/impact.js)), prompting, planning, rendering the air card ([render-air.js](public/js/render-air.js)) |
| Open/closed           | Swaps are data: adding one means one entry in `SWAPS`, its impact rule and its text; the schema, prompt, finishing step and UI pick it up unchanged. Actions in [app.js](public/js/app.js) are a lookup table                                                                                          |
| Liskov substitution   | The planner accepts any client with the Gemini SDK's `generateContent` shape and any air client with `report()`; tests substitute doubles for both                                                                                                                                                     |
| Interface segregation | The planner depends on `{ report }` for air and `{ models: { generateContent } }` for AI, not on whole SDKs; the cache is two methods                                                                                                                                                                  |
| Dependency inversion  | [compose.js](src/compose.js) creates the Gemini client, air client, logger, cache and rules fallback and injects them; no module below it constructs its own dependencies                                                                                                                              |

## Limits enforced by tooling

| Rule                               | Limit                                                                                                                                                 | Enforced by                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Cognitive complexity               | Biome default (15)                                                                                                                                    | [biome.json](biome.json)                     |
| Lines per function                 | 30, blank lines excluded (source code)                                                                                                                |
| Parameters per function            | 3; anything more is a named options object                                                                                                            | [biome.json](biome.json)                     |
| Lines per test file and stylesheet | 200 per test file, 300 per stylesheet                                                                                                                 | [conventions test](test/conventions.test.js) | [biome.json](biome.json) |
| Lines per module                   | 250                                                                                                                                                   | [conventions test](test/conventions.test.js) |
| Module purpose comment             | Required on every module                                                                                                                              | [conventions test](test/conventions.test.js) |
| Doc comment on every export        | Required                                                                                                                                              | [conventions test](test/conventions.test.js) |
| `innerHTML` and other HTML parsing | Forbidden in the browser                                                                                                                              | [conventions test](test/conventions.test.js) |
| `console`                          | Only in [log.js](src/core/log.js)                                                                                                                     | [conventions test](test/conventions.test.js) |
| Hidden or bidirectional characters | Forbidden in every source file                                                                                                                        | [source test](test/source.test.js)           |
| TypeScript                         | `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride` | [tsconfig.json](tsconfig.json)               |

## One source of truth

- The Zod plan schema in [schemas.js](src/plan/schemas.js) generates the JSON Schema Gemini must
  follow and validates its answer, so the contract and the check cannot drift apart.
- The lists of commutes, fuels, groups, audiences and swaps are defined once and drive the
  schema, the prompt, the impact engine and the tests (a test checks the form offers exactly
  the options the API accepts).
- The browser imports the server's `FinalPlan` type through JSDoc, so the API response has one
  definition.
- Configuration defaults live only in [config.js](src/core/config.js).

## Browser code

State changes (new plan, refinement, undo, ticking items) are pure functions in
[state.js](public/js/state.js), tested without a DOM. [app.js](public/js/app.js) only wires
events to them; rendering is split into [render.js](public/js/render.js) (the plan and progress), [render-items.js](public/js/render-items.js) (checklist items),
[render-air.js](public/js/render-air.js) (air card and forecast), [calendar.js](public/js/calendar.js)
(reminder links) and [dom.js](public/js/dom.js) (element helpers). Data from the network or
storage passes runtime shape checks in [shape.js](public/js/shape.js) before use.
