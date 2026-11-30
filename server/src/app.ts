import { existsSync } from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { HttpError, UpstreamError } from './errors.js';
import { MlbClient } from './mlb/client.js';

export interface AppDeps {
  config: AppConfig;
  mlb?: MlbClient;
  /** Absolute path to the built client (client/dist). Served only if it exists. */
  staticDir?: string;
  logger?: Pick<Console, 'error' | 'warn'>;
}

/**
 * Route IDs must be plain positive integers. Anything else (`abc`, `1e3`, `-1`, `137;rm`, `{"$gt":0}`)
 * is rejected with 400 before it reaches a URL or a cache key.
 */
const Id = z
  .string()
  .regex(/^[1-9]\d{0,7}$/, 'must be a positive integer')
  .transform(Number);

function parseId(req: Request, name: string): number {
  const parsed = Id.safeParse(req.params[name]);
  if (!parsed.success) throw new HttpError(400, `Invalid ${name}: must be a positive integer.`);
  return parsed.data;
}

/**
 * Let browsers and shared caches (e.g. Vercel's CDN) reuse successful responses. On serverless hosts the
 * in-memory cache is per instance, so the CDN (s-maxage) is what keeps MLB request volume low.
 */
function cacheFor(res: Response, seconds: number): void {
  res.set('Cache-Control', `public, max-age=${seconds}, s-maxage=${seconds}, stale-while-revalidate=${seconds * 4}`);
}

export function createApp({ config, mlb = new MlbClient(), staticDir, logger = console }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('query parser', 'simple'); // no nested objects from ?a[b]=c

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'img-src': ["'self'", 'data:', 'https://img.mlbstatic.com'],
          'font-src': ["'self'"],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'frame-ancestors': ["'none'"],
          'form-action': ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false, // player headshots are cross-origin images
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  const api = express.Router();

  api.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
      methods: ['GET'],
      maxAge: 600,
    }),
  );
  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: config.rateLimitPerMinute,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many requests. Please slow down and try again in a minute.' },
    }),
  );

  api.get('/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  api.get('/teams', async (_req, res) => {
    const teams = await mlb.getTeams();
    cacheFor(res, 3600);
    res.json({ teams });
  });

  api.get('/teams/:teamId/roster', async (req, res) => {
    const roster = await mlb.getRoster(parseId(req, 'teamId'));
    cacheFor(res, 300);
    res.json(roster);
  });

  api.get('/players/:playerId', async (req, res) => {
    const player = await mlb.getPlayer(parseId(req, 'playerId'));
    cacheFor(res, 600);
    res.json({ player });
  });

  api.all('/{*rest}', (_req, _res) => {
    throw new HttpError(404, 'Not found.');
  });

  app.use('/api', api);

  if (staticDir && existsSync(path.join(staticDir, 'index.html'))) {
    app.use(
      express.static(staticDir, {
        index: false,
        setHeaders: (res, filePath) => {
          // Vite fingerprints everything under assets/, so those files can be cached forever.
          const hashed = filePath.includes(`${path.sep}assets${path.sep}`);
          res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
        },
      }),
    );
    app.get('/{*spa}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use((_req, _res, next) => next(new HttpError(404, 'Not found.')));

  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof UpstreamError) {
      logger.warn(`[upstream] ${req.method} ${req.originalUrl}: ${err.detail}`);
    } else if (!(err instanceof HttpError)) {
      logger.error(`[error] ${req.method} ${req.originalUrl}`, err);
    }
    // Never echo stack traces or internal messages; only HttpError messages are written for clients.
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof HttpError ? err.publicMessage : 'Something went wrong.';
    if (res.headersSent) return;
    res.status(status).set('Cache-Control', 'no-store').json({ error: message });
  };
  app.use(errorHandler);

  return app;
}
