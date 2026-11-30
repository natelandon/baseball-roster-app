import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.resolve(here, '../../client/dist');

const app = createApp({ config, staticDir });

const server = app.listen(config.port, () => {
  console.log(`Lineup Card API listening on http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
