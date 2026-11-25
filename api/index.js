/**
 * Vercel entry point: the same application as src/server.js, run as a Vercel Node.js function.
 * vercel.json rewrites every path here, so pages, assets and the API all get the app's own
 * security headers, compression and caching rather than the CDN's defaults.
 */

import { createAirWise } from '../src/compose.js';

const { app } = createAirWise();

/**
 * Answers one request with the app (Vercel's web-standard handler signature).
 * @param {Request} request
 */
const handle = (request) => app.fetch(request);

export {
  handle as DELETE,
  handle as GET,
  handle as HEAD,
  handle as OPTIONS,
  handle as PATCH,
  handle as POST,
  handle as PUT,
};
