/** Long-running server entry point (containers, Cloud Run, local development). */

import { serve } from '@hono/node-server';
import { createAirWise } from './compose.ts';

const { app, config, log } = createAirWise();

// Bound how long a client may take to send a request, so slow senders cannot hold connections
// open (slowloris). Plan generation happens after the request arrives, so it is unaffected.
const serverOptions = { headersTimeout: 15_000, requestTimeout: 30_000 };

const server = serve({ fetch: app.fetch, port: config.port, serverOptions }, ({ port }) => {
  log({ severity: 'INFO', message: `AirWise is listening on http://localhost:${port}` });
});

// Platforms send SIGTERM before stopping an instance: finish in-flight requests, then exit.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
