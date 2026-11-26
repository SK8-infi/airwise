# 🌬️ AirWise: a clean-air assistant for smoggy winters

**Live demo:** <https://airwise-alpha.vercel.app>

![Tests](https://img.shields.io/badge/tests-180%20passing-1a7f37)
![Coverage](https://img.shields.io/badge/coverage-100%25%20lines%2C%20branches%2C%20functions-1a7f37)
![WCAG](https://img.shields.io/badge/WCAG%202.2-AAA-0b4f8a)
![SonarJS](https://img.shields.io/badge/SonarJS-0%20issues-1a7f37)
![Gemini](https://img.shields.io/badge/Google%20Gemini-structured%20output-0b4f8a)

AirWise helps families and communities get through severe winter smog. Describe a household,
or a residents' association, school or workplace. AirWise reads the **live air quality and
24-hour forecast for your city**, and Google Gemini turns it into a plan for today: a
**low-exposure routine**, **indoor air fixes**, **low-emission swaps** and **protection for
vulnerable people**. Every recommendation says why it matters, and every swap shows its
**measured impact, with the working and the source of each figure**.

**Contents:** [Chosen vertical](#chosen-vertical) · [Approach and logic](#approach-and-logic) ·
[How the solution works](#how-the-solution-works) ·
[Challenge alignment](#challenge-alignment) · [Evaluation criteria](#evaluation-criteria) ·
[Assumptions](#assumptions-made) · [Run it locally](#run-it-locally) · [Deploy](#deploy)

## Chosen vertical

**PromptWars: Urban air quality and winter smog.**

> Create a GenAI-powered assistant that helps families and communities navigate severe winter
> smog and urban air pollution. The application should suggest low-emission daily routines,
> indoor air quality hacks, and sustainable alternatives tailored to their location and
> lifestyle, while clearly explaining the direct impact of their choices.

In north Indian winters, PM2.5 often sits at several times the WHO guideline for weeks. The
problem is not knowing that the air is bad; it is knowing **what to do differently today, at
what time, and whether it is worth it**. AirWise answers those three questions for one
household or for a whole community.

## Approach and logic

One rule shapes the design: **the AI explains, the code computes.** A language model is good
at fitting advice to a family's life, and unreliable at arithmetic and facts. So the two jobs
are separated in code, not just in a prompt.

1. **Live facts** ([src/air/](src/air/)): the city is geocoded and its current US AQI, PM2.5,
   PM10 and hourly forecast are fetched from Open-Meteo (Copernicus CAMS data), validated with
   Zod and cached for 30 minutes. Code works out the AQI band, the multiple of the WHO
   guideline, mask advice, the cleanest and dirtiest 3-hour daytime windows, and the PM2.5 an
   adult avoids breathing for each hour moved between them.
2. **Impact engine** ([src/plan/impact.ts](src/plan/impact.ts)): for each of eleven swaps it
   decides whether the swap would help this household at all, then computes the CO₂ saved per
   week and year, or the change in indoor smoke, from the household's own commute distance,
   days and fuels. Every factor is labelled as a published figure or a stated assumption, and
   the arithmetic is written out. For a community group the per-person saving is scaled to the
   whole group.
3. **Grounded generation** ([src/plan/prompt.ts](src/plan/prompt.ts),
   [src/plan/planner.ts](src/plan/planner.ts)): Gemini receives those facts, the list of swaps
   that would help, and the profile as escaped JSON inside data tags. It returns a plan
   constrained by a JSON Schema generated from the same Zod schema that validates it.
4. **Checking** ([src/plan/checks.ts](src/plan/checks.ts)): a schema-valid plan can still be
   wrong, so code checks it against the facts: a routine step must fall in the cleanest window,
   unhealthy air must never be called safe, and any AQI figure quoted must exist in the data.
   A rejected plan goes to the next model with a repair prompt that names each problem. User
   text that reads like instructions to an AI is flagged ([src/plan/screen.ts](src/plan/screen.ts))
   and the page says it was treated as data.
5. **Finishing** ([src/plan/finalize.ts](src/plan/finalize.ts)): code sorts the routine, drops
   any swap that would not help or repeats, and attaches the computed impacts, so every reading and impact
   figure on screen comes from code.
6. **Resilience** ([src/plan/rules.ts](src/plan/rules.ts)): if every Gemini model is busy,
   slow or out of quota, built-in rules write the plan from the same live data, and the page
   says so.

| Decision                                                       | Why                                                                                                              |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| TypeScript throughout, Node.js with Hono, no browser framework | Strict types end to end, four runtime dependencies, a 20 KB first visit, and the API key never leaves the server |
| Open-Meteo for air data                                        | Keyless, global and free, based on CAMS forecasts; one request per place every 30 minutes                        |
| Gemini with a model fallback chain                             | `gemini-3.1-flash-lite` first for speed, then `gemini-3.6-flash`, then `gemini-3.5-flash-lite`; then rules       |
| Plans stored only in the browser                               | Health and household details never need a database                                                               |

## How the solution works

1. **Describe** the household or group: city, who it is for and how many people, anyone who
   needs extra care, the main commute, cooking fuel, heating, whether there is a purifier, any
   notes, and the plan's language.
2. **Read the air:** the plan opens with today's AQI on a colour-and-text scale, PM2.5 against
   the WHO guideline, mask advice, and a 24-hour forecast chart with a data table behind it.
3. **Follow the routine:** timed steps for the next 24 hours, built around the cleanest window.
   Each step can be ticked off or added to Google Calendar as a reminder.
4. **Fix the indoor air:** 3 to 6 fixes, labelled by cost and effort.
5. **Choose swaps:** each shows its impact ("Saves about 15.6 kg of CO₂ a week") and, one click
   away, how it was worked out and where each figure comes from. Ticking swaps adds up their
   combined impact.
6. **Protect people:** advice for each vulnerable group listed.
7. **Refine:** tell AirWise what does not fit ("we can't afford a purifier") and Gemini revises
   the plan, keeping progress on items that remain. Every change can be undone.

```mermaid
flowchart LR
  UI["Browser UI<br/>web/ (TypeScript)"] -- "POST /api/plan" --> HTTP["src/http<br/>validation, security, limits"]
  HTTP --> PL["src/plan/planner.ts"]
  PL --> AIR["src/air<br/>Open-Meteo client, exposure maths"]
  AIR -- "geocode + AQI forecast" --> OM["Open-Meteo (CAMS)"]
  PL -- "grounded prompt, JSON Schema" --> G["Google Gemini"]
  PL -. "every model failed" .-> R["src/plan/rules.ts"]
  PL --> F["src/plan/finalize.ts + impact.ts<br/>computed impacts"]
  F --> UI
```

**Layers** (enforced by [test/conventions.test.ts](test/conventions.test.ts)): `src/core`
(config, errors, log, cache) ← `src/air` ← `src/plan` ← `src/http` ← `src/compose.ts`, the only
module that wires them together. The browser modules in `web/` share only types with the server, never code.

```text
src/
src/                  the server, in TypeScript
  compose.ts          composition root: config, Gemini and air clients, planner, HTTP app
  server.ts           long-running server with slowloris timeouts and graceful shutdown
  vercel.ts           the same app as a Vercel function (api/index.js re-exports the build)
  core/               config.ts, errors.ts, log.ts, cache.ts
  air/                client.ts (Open-Meteo), exposure.ts (AQI bands, WHO, windows, dose)
  plan/               schemas.ts, impact.ts, prompt.ts, planner.ts, gemini.ts, checks.ts,
                      screen.ts, finalize.ts, rules.ts, rules-text.ts
  http/               app.ts (routes, headers, validation), assets.ts, rate-limit.ts
web/                  the browser, in TypeScript: main, app, state, form, api, storage, shape,
                      dom, render, render-items, render-air, calendar
scripts/build.js      strips types with Node's own stripper: src/ → dist/, web/ → public/js/
public/               index.html, favicon.svg, .well-known/security.txt
  css/                tokens, base, form, air, lists, modes (cascade order, each under 300 lines)
test/                 one suite per module, plus UI, accessibility, contrast, conventions, eval
```

## Challenge alignment

Each phrase of the brief, what AirWise does about it, and where to see it. More detail:
[PROBLEM_ALIGNMENT.md](PROBLEM_ALIGNMENT.md).

| Ref | Brief phrase                     | What AirWise does                                                                                                                | In the UI                                | Code                                                                 | Tests                                                                                       |
| --- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| C1  | GenAI-powered assistant          | Gemini writes a schema-constrained plan from computed facts, refines it from feedback, falls back to rules                       | Plan headline, summary, "Refine with AI" | [planner.ts](src/plan/planner.ts), [prompt.ts](src/plan/prompt.ts)   | [planner](test/planner.test.ts), [prompt](test/prompt.test.ts), [eval](test/gemini.eval.ts) |
| C2  | families and communities         | A household (up to 30) or a residents' association, school, workplace or community centre (up to 50,000), with group-wide impact | "Who is this plan for?"                  | [schemas.ts](src/plan/schemas.ts), [impact.ts](src/plan/impact.ts)   | [schemas](test/schemas.test.ts), [impact](test/impact.test.ts)                              |
| C3  | severe winter smog and pollution | Live US AQI, PM2.5 and PM10, WHO multiple, mask advice, 24-hour forecast                                                         | "Air right now" and "Next 24 hours"      | [client.ts](src/air/client.ts), [exposure.ts](src/air/exposure.ts)   | [air](test/air.test.ts), [exposure](test/exposure.test.ts)                                  |
| C4  | low-emission daily routines      | A timed routine around the cleanest 3-hour window, with calendar reminders                                                       | "Your low-exposure routine"              | [exposure.ts](src/air/exposure.ts), [calendar.ts](web/calendar.ts)   | [exposure](test/exposure.test.ts), [calendar](test/calendar.test.ts)                        |
| C5  | indoor air quality hacks         | 3–6 fixes with cost and effort, shaped by fuel, heating and purifier                                                             | "Indoor air fixes"                       | [prompt.ts](src/plan/prompt.ts), [rules.ts](src/plan/rules.ts)       | [rules](test/rules.test.ts), [ui](test/ui-plan.test.ts)                                     |
| C6  | sustainable alternatives         | Eleven swaps (transport, cooking, heating, burning); code drops any that would not help                                          | "Sustainable swaps"                      | [impact.ts](src/plan/impact.ts), [finalize.ts](src/plan/finalize.ts) | [impact](test/impact.test.ts), [plan](test/plan.test.ts)                                    |
| C7  | tailored to their location       | Geocoding plus live readings for those coordinates, in the place's time zone                                                     | Place name and reading time              | [client.ts](src/air/client.ts)                                       | [air](test/air.test.ts)                                                                     |
| C8  | tailored to their lifestyle      | Commute, distance, days, fuels, purifier, vulnerable groups, notes and language all change the plan                              | The form                                 | [prompt.ts](src/plan/prompt.ts), [impact.ts](src/plan/impact.ts)     | [prompt](test/prompt.test.ts), [impact](test/impact.test.ts)                                |
| C9  | clearly explaining the impact    | CO₂ per week and year, indoor smoke before and after, % and µg of PM2.5 avoided; working and sources shown                       | Swap impacts, "How this was worked out"  | [impact.ts](src/plan/impact.ts), [exposure.ts](src/air/exposure.ts)  | [impact](test/impact.test.ts), [ui](test/ui-plan.test.ts)                                   |

Measured live for New Delhi: AQI 172 ("Unhealthy"), PM2.5 4.1× the WHO guideline. The cleanest
window was 13:00–16:00 and the dirtiest 19:00–22:00, a 56% cut. For a 12 km petrol-car commute,
five days a week, switching to the metro saves 15.6 kg of CO₂ a week (811 kg a year);
replacing a kerosene heater takes indoor smoke from high to none.

## Evaluation criteria

| Criterion         | In short                                                                                                                                                 | Details                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Code quality      | Strict TypeScript throughout, layered modules with tested import rules, functions of at most 30 lines and 3 parameters, SonarJS 0 issues, 0% duplication | [CODE_QUALITY.md](CODE_QUALITY.md)           |
| Security          | Key as a mounted secret, strict CSP with Trusted Types, Zod at every boundary, injection-safe prompts, rate and spend limits                             | [SECURITY.md](SECURITY.md)                   |
| Efficiency        | Pre-compressed in-memory assets, immutable caching, 20 KB first visit, cached air and plans, fallback instead of retries                                 | [EFFICIENCY.md](EFFICIENCY.md)               |
| Testing           | 180 tests at 100% line, branch and function coverage, axe AAA, contrast arithmetic, conventions, live Gemini eval                                        | [TESTING.md](TESTING.md)                     |
| Accessibility     | WCAG 2.2 AAA where applicable: 7:1 text contrast in both schemes, keyboard, 44 px targets, reflow at 320 px, no colour-only info                         | [ACCESSIBILITY.md](ACCESSIBILITY.md)         |
| Problem alignment | Every phrase of the brief mapped to a feature, its code and its tests                                                                                    | [PROBLEM_ALIGNMENT.md](PROBLEM_ALIGNMENT.md) |

## Assumptions made

- **Air data:** Open-Meteo's CAMS-based forecast is the source of truth for the place's air. It
  is a model forecast at roughly 10–40 km resolution, so street-level air can differ.
- **Exposure windows** cover waking hours: 3-hour windows starting between 06:00 and 19:00.
- **Breathing rate:** an adult walking breathes about 1 m³ of air an hour (the US EPA Exposure
  Factors Handbook gives roughly 0.7–1.6 m³ an hour for light to moderate activity).
- **Emission factors** (kg CO₂e per person-km): petrol car 0.16, diesel car 0.17 and metro 0.03,
  rounded from UK DEFRA 2024 factors; CNG car 0.13, two-wheeler 0.08, auto-rickshaw 0.07, bus
  0.08 and electric two-wheeler 0.03 are stated assumptions for Indian cities. A commute is
  two trips a day; carpooling shares a car between two people.
- **Indoor smoke** levels follow WHO guidance on household fuels: solid fuels and kerosene are
  high, gas and LPG low, electricity none.
- **Community groups:** the commute describes a typical member, and the group-wide figure
  assumes every member makes the swap.
- AirWise gives general guidance, not medical advice.

## Run it locally

Requires Node.js 22.13 or later and a [Gemini API key](https://aistudio.google.com/apikey). The
air-quality API needs no key.

```bash
npm ci
cp .env.example .env    # then set GEMINI_API_KEY
npm run dev             # http://localhost:8080
```

| Script              | Purpose                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run dev`       | Build the browser code, then run the TypeScript server with auto-reload, loading `.env`                      |
| `npm run build`     | Strip types: `src/` → `dist/` (server), `web/` → `public/js/` (browser)                                      |
| `npm start`         | Start the built server in production mode                                                                    |
| `npm test`          | Build, then run all tests on the TypeScript sources; fails unless every line, branch and function is covered |
| `npm run lint`      | Biome lint and format check (`npm run format` applies fixes)                                                 |
| `npm run typecheck` | Strict TypeScript check of the server, browser and tests                                                     |
| `npm run eval`      | Live evaluation with real Gemini and air data (needs `GEMINI_API_KEY`)                                       |
| `npm run check`     | Lint, type check and tests, as CI runs them                                                                  |

| Variable                       | Default                                                        | Purpose                                                                                                                |
| ------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`               | (required unless the file is set)                              | Gemini API key, for local development                                                                                  |
| `GEMINI_API_KEY_FILE`          | (unset)                                                        | Path to a mounted secret file holding the key; preferred in production                                                 |
| `GEMINI_MODELS`                | `gemini-3.1-flash-lite,gemini-3.6-flash,gemini-3.5-flash-lite` | Models to try, in order (each must support structured output)                                                          |
| `PORT`                         | `8080`                                                         | HTTP port                                                                                                              |
| `RATE_LIMIT_PER_MINUTE`        | `10`                                                           | Plan requests allowed per client per minute                                                                            |
| `GLOBAL_RATE_LIMIT_PER_MINUTE` | `120`                                                          | Plan requests allowed per minute across all clients (caps AI spending)                                                 |
| `TRUSTED_PROXIES`              | `0`                                                            | Proxies that append to `X-Forwarded-For`: `1` on Vercel, Azure Container Apps or Cloud Run, `2` behind a load balancer |

## Deploy

**Vercel** (the live demo). [api/index.js](api/index.js) runs the same app as a Vercel Node.js
function, and [vercel.json](vercel.json) sends every path to it, so pages and assets keep the
app's own security headers and caching.

1. In Vercel, choose **Add New → Project** and import this repository (no build settings needed).
2. Add the environment variables `GEMINI_API_KEY` (marked **Sensitive**) and `TRUSTED_PROXIES=1`
   (Vercel writes the client address into `X-Forwarded-For`).
3. Deploy. Every push to `main` redeploys.

Rate limits and caches are kept per function instance; the global limit still caps Gemini
spending.

**Azure Container Apps.** Azure builds the image from the
[Dockerfile](Dockerfile), so no local Docker is needed.

```bash
az group create -n airwise-rg -l centralindia
az acr create -g airwise-rg -n <registry> --sku Basic
az acr build -r <registry> -t airwise:latest .
az containerapp env create -g airwise-rg -n airwise-env -l centralindia
az containerapp create -g airwise-rg -n airwise --environment airwise-env \
  --image <registry>.azurecr.io/airwise:latest \
  --registry-server <registry>.azurecr.io --registry-identity system \
  --ingress external --target-port 8080 --min-replicas 1 --max-replicas 3 \
  --secrets gemini-api-key="$GEMINI_API_KEY" --secret-volume-mount /mnt/secrets \
  --env-vars GEMINI_API_KEY_FILE=/mnt/secrets/gemini-api-key TRUSTED_PROXIES=1
```

The image is pulled with a managed identity, and the key is a Container Apps secret mounted as
a read-only file, so it never appears in the container's environment.

**Google Cloud Run:**

```bash
printf '%s' "$GEMINI_API_KEY" | gcloud secrets create gemini-api-key --data-file=-
gcloud run deploy airwise --source . --region asia-south1 --allow-unauthenticated \
  --max-instances 3 --set-secrets /secrets/gemini-api-key=gemini-api-key:latest \
  --set-env-vars TRUSTED_PROXIES=1,GEMINI_API_KEY_FILE=/secrets/gemini-api-key
```

## Data and licence

Air-quality data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), based on Copernicus
Atmosphere Monitoring Service (CAMS) forecasts. Code: [MIT](LICENSE).
