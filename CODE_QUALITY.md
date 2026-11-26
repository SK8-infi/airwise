# Code quality

How AirWise is organised, the rules it is held to, and where each rule is enforced. Everything
here runs in `npm run check` and in CI.

## Measured

| Check                                                             | Result                                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Biome lint and format (recommended rules, plus limits below)      | 0 findings                                                                                  |
| TypeScript strict type check of the server, browser and test code | 0 errors                                                                                    |
| SonarJS rule set (the rules behind SonarQube)                     | 0 issues                                                                                    |
| jscpd duplicate detection                                         | 0% duplicated lines                                                                         |
| Test coverage                                                     | 100% lines, branches and functions, enforced                                                |
| Size                                                              | 34 TypeScript modules, about 2,300 lines of code without comments; largest module 211 lines |

## Layers

A module may import its own layer or a lower one, never sideways or upwards.
[test/conventions.test.ts](test/conventions.test.ts) parses every import and fails on a
violation.

| Layer | Folder           | Job                                                                                                              | May import                    |
| ----- | ---------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 0     | `src/core`       | Config, safe errors, logging, cache                                                                              | core                          |
| 1     | `src/air`        | Live air data and exposure maths                                                                                 | core, air                     |
| 2     | `src/plan`       | Schemas, impact engine, prompt, planner, Gemini calls, plan checks, input screen, rules fallback and its wording | core, air, plan               |
| 3     | `src/http`       | Routes, security headers, validation, assets, rate limits                                                        | core, plan, http              |
| 4     | `src/compose.ts` | Composition root: the only place adapters are chosen                                                             | everything                    |
| -     | `web`            | Browser modules, built to `public/js`; share only types with the server                                          | `web` only (types from `src`) |

## SOLID, with the files that show it

| Principle             | Where                                                                                                                                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Single responsibility | Each module states its one job in its opening comment (enforced): fetching air ([client.ts](src/air/client.ts)), exposure maths ([exposure.ts](src/air/exposure.ts)), impact ([impact.ts](src/plan/impact.ts)), prompting, planning, rendering the air card ([render-air.ts](web/render-air.ts)) |
| Open/closed           | Swaps are data: adding one means one entry in `SWAPS`, its impact rule and its text; the schema, prompt, finishing step and UI pick it up unchanged. Actions in [app.ts](web/app.ts) are a lookup table                                                                                          |
| Liskov substitution   | The planner accepts any client with the Gemini SDK's `generateContent` shape and any air client with `report()`; tests substitute doubles for both                                                                                                                                               |
| Interface segregation | The planner depends on `{ report }` for air and `{ models: { generateContent } }` for AI, not on whole SDKs; the cache is two methods                                                                                                                                                            |
| Dependency inversion  | [compose.ts](src/compose.ts) creates the Gemini client, air client, logger, cache and rules fallback and injects them; no module below it constructs its own dependencies                                                                                                                        |

## Limits enforced by tooling

| Rule                               | Limit                                                                                                                                                                                                                                                                        | Enforced by                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Cognitive complexity               | Biome default (15)                                                                                                                                                                                                                                                           | [biome.json](biome.json)                     |
| Lines per function                 | 30, blank lines excluded (source code)                                                                                                                                                                                                                                       |
| Parameters per function            | 3; anything more is a named options object                                                                                                                                                                                                                                   | [biome.json](biome.json)                     |
| Lines per test file and stylesheet | 200 per test file, 300 per stylesheet                                                                                                                                                                                                                                        | [conventions test](test/conventions.test.ts) | [biome.json](biome.json) |
| Lines per module                   | 250                                                                                                                                                                                                                                                                          | [conventions test](test/conventions.test.ts) |
| Module purpose comment             | Required on every module                                                                                                                                                                                                                                                     | [conventions test](test/conventions.test.ts) |
| Doc comment on every export        | Required                                                                                                                                                                                                                                                                     | [conventions test](test/conventions.test.ts) |
| `innerHTML` and other HTML parsing | Forbidden in the browser                                                                                                                                                                                                                                                     | [conventions test](test/conventions.test.ts) |
| `console`                          | Only in [log.ts](src/core/log.ts)                                                                                                                                                                                                                                            | [conventions test](test/conventions.test.ts) |
| Hidden or bidirectional characters | Forbidden in every source file                                                                                                                                                                                                                                               | [source test](test/source.test.ts)           |
| TypeScript                         | `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, `verbatimModuleSyntax`, `erasableSyntaxOnly` (the code runs on Node's type stripping, with no transpiler-only syntax) | [tsconfig.json](tsconfig.json)               |

## One source of truth

- The Zod plan schema in [schemas.ts](src/plan/schemas.ts) generates the JSON Schema Gemini must
  follow and validates its answer, so the contract and the check cannot drift apart.
- The lists of commutes, fuels, groups, audiences and swaps are defined once and drive the
  schema, the prompt, the impact engine and the tests (a test checks the form offers exactly
  the options the API accepts).
- The browser imports the server's `FinalPlan` type with `import type`, so the API response has one
  definition.
- Configuration defaults live only in [config.ts](src/core/config.ts).

## Browser code

State changes (new plan, refinement, undo, ticking items) are pure functions in
[state.ts](web/state.ts), tested without a DOM. [app.ts](web/app.ts) only wires
events to them; rendering is split into [render.ts](web/render.ts) (the plan and progress), [render-items.ts](web/render-items.ts) (checklist items),
[render-air.ts](web/render-air.ts) (air card and forecast), [calendar.ts](web/calendar.ts)
(reminder links) and [dom.ts](web/dom.ts) (element helpers). Data from the network or
storage passes runtime shape checks in [shape.ts](web/shape.ts) before use.
