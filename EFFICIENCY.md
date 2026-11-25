# Efficiency

AirWise is fast to load, cheap to run and careful with external quotas.

## In the browser

- **Small first visit:** about 17 KB with Brotli across 20 files (HTML, six small stylesheets,
  an SVG icon and 12 small ES modules), all fetched in parallel. The build strips types and
  comments with Node's own type stripper; there is no bundler. No framework, build step, web fonts or images.
- **Parallel module loading:** every module is preloaded with `modulepreload`, so the browser
  fetches them at once instead of discovering them one import at a time.
- **Cache once, keep for a year:** asset URLs carry a version derived from the file contents,
  so they are served `immutable`. A repeat visit makes one request (the HTML, usually a 304).
  Any change produces new URLs, so caches never go stale.
- **Light rendering:** formatters are created once, events are delegated to one listener per
  list, and ticking an item re-renders only its progress line.

## On the server

- **Static files from memory:** [assets.ts](src/http/assets.ts) reads `public/` once at start-up
  and pre-compresses each file with Brotli (maximum quality) and gzip, so serving a file costs
  no disk access and no compression work.
- **Air data cached:** each place is looked up at most once every 30 minutes (one geocoding and
  one forecast request per miss), in a bounded LRU cache.
- **Plans cached:** identical prompts (same profile and same air readings) reuse the plan for an
  hour, keyed by a SHA-256 hash of the prompt.
- **Fast models first, no wasted retries:** `gemini-3.1-flash-lite` runs at a low thinking
  level; if a model is busy or slow, the planner moves to the next one instead of asking the
  busy one again, and if all fail, rules write the plan without another AI call.
- **Cancellation:** the air lookup and the Gemini call are cancelled when the browser
  disconnects; air lookups time out after 8 seconds and each Gemini attempt after 30.
- **Bounded memory:** the asset map, both caches and the rate limiter all have fixed upper
  sizes, so instances stay small and stateless and scale out on Vercel, Azure Container Apps or Cloud
  Run. API responses are compressed.

## Where the work happens

Deterministic code does everything that does not need language: AQI bands, the WHO
comparison, forecast windows, dose avoided and every impact figure. Gemini is called once per
new plan or refinement, and never for arithmetic.
