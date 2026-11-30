// Vercel serverless entry point: every /api/* request is rewritten here (see vercel.json).
// The built client is served by Vercel's CDN, so no staticDir is passed.
import { createApp } from '../server/src/app.js';
import { loadConfig } from '../server/src/config.js';

const config = loadConfig({
  NODE_ENV: 'production',
  // Vercel sits one proxy hop in front of the function; trust it so rate limiting keys on the real client IP.
  TRUST_PROXY: '1',
  ...process.env,
});

export default createApp({ config });
