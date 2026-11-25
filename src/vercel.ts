/**
 * The Vercel function: the same application as src/server.ts, answering Vercel's web-standard
 * handler signature. api/index.js re-exports these handlers from the built dist/vercel.js, and
 * vercel.json rewrites every path there, so pages, assets and the API all get the app's own
 * security headers, compression and caching rather than the CDN's defaults.
 */

import { createAirWise } from './compose.ts';

const { app } = createAirWise();

/** Answers one request with the app. */
const handle = (request: Request): Response | Promise<Response> => app.fetch(request);

/** Every HTTP method goes to the same app, which answers 405 where a method is not allowed. */
export {
  handle as DELETE,
  handle as GET,
  handle as HEAD,
  handle as OPTIONS,
  handle as PATCH,
  handle as POST,
  handle as PUT,
};
