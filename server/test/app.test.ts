import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { MlbClient, MLB_API_BASE, type FetchLike } from '../src/mlb/client.js';
import { TtlCache } from '../src/mlb/cache.js';
import { json, playerPayload, rosterPayload, teamsPayload } from './fixtures.js';

const config = loadConfig({ NODE_ENV: 'test', CORS_ORIGINS: 'http://localhost:5173', RATE_LIMIT_PER_MINUTE: '1000' });
const logger = { error: vi.fn(), warn: vi.fn() };

/** Routes upstream URLs to fixtures; individual tests can override. */
function makeFetch(overrides: Record<string, () => Response | Promise<Response>> = {}) {
  return vi.fn<FetchLike>(async (url) => {
    expect(url.startsWith(MLB_API_BASE)).toBe(true);
    const path = url.slice(MLB_API_BASE.length);
    for (const [prefix, handler] of Object.entries(overrides)) if (path.startsWith(prefix)) return handler();
    if (path.startsWith('/teams?')) return json(teamsPayload);
    if (/^\/teams\/\d+\/roster/.test(path)) return json(rosterPayload);
    if (path.startsWith('/people/1002')) return json(playerPayload);
    if (path.startsWith('/people/')) return json({ messageNumber: 10, message: 'Object not found' }, 404);
    return json({}, 500);
  });
}

function setup(fetchImpl = makeFetch(), cfg = config) {
  const app = createApp({ config: cfg, mlb: new MlbClient(fetchImpl, new TtlCache()), logger });
  return { app, fetchImpl };
}

beforeEach(() => {
  logger.error.mockClear();
  logger.warn.mockClear();
});

describe('GET /api/teams', () => {
  it('returns mapped teams sorted by division, without upstream-only fields', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/teams').expect(200);
    expect(res.body.teams.map((t: { abbreviation: string }) => t.abbreviation)).toEqual(['NYY', 'SF']);
    expect(res.body.teams[1]).toEqual({
      id: 137,
      name: 'San Francisco Giants',
      abbreviation: 'SF',
      locationName: 'San Francisco',
      clubName: 'Giants',
      league: 'National League',
      division: 'National League West',
      venue: 'Oracle Park',
      firstYearOfPlay: '1883',
    });
    expect(JSON.stringify(res.body)).not.toContain('somethingInternal');
    expect(res.headers['cache-control']).toMatch(/max-age=3600/);
  });

  it('caches upstream responses and coalesces concurrent requests', async () => {
    const { app, fetchImpl } = setup();
    await Promise.all([request(app).get('/api/teams'), request(app).get('/api/teams'), request(app).get('/api/teams')]);
    await request(app).get('/api/teams').expect(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/teams/:teamId/roster', () => {
  it('returns the active roster ordered pitchers, catchers, then position players', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/teams/137/roster').expect(200);
    expect(res.body.team.name).toBe('San Francisco Giants');
    expect(res.body.players.map((p: { fullName: string }) => p.fullName)).toEqual([
      'Amy Pitcher',
      'Cal Catcher',
      'Zed Outfielder',
    ]);
    expect(res.body.players[0]).toMatchObject({ id: 1002, bats: 'R', throws: 'R', age: 30, position: { abbreviation: 'P' } });
  });

  it('returns 404 for a well-formed ID that is not an MLB team, without calling the roster endpoint', async () => {
    const { app, fetchImpl } = setup();
    const res = await request(app).get('/api/teams/999/roster').expect(404);
    expect(res.body).toEqual({ error: 'No MLB team with that ID.' });
    expect(fetchImpl.mock.calls.some(([u]) => u.includes('/roster'))).toBe(false);
  });

  it.each([
    'abc',
    '0',
    '-1',
    '1e3',
    '137.5',
    '0137',
    '137abc',
    '137%3Bdrop',
    '%7B%22%24gt%22%3A0%7D', // {"$gt":0}
    '..%2F..%2Fpeople',
    '123456789',
  ])('rejects malformed team ID %s with 400', async (id) => {
    const { app, fetchImpl } = setup();
    const res = await request(app).get(`/api/teams/${id}/roster`).expect(400);
    expect(res.body).toEqual({ error: 'Invalid teamId: must be a positive integer.' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('ignores query-string operator injection attempts', async () => {
    const { app, fetchImpl } = setup();
    await request(app).get('/api/teams/137/roster?teamId[$ne]=1&rosterType=fullRoster').expect(200);
    const rosterCall = fetchImpl.mock.calls.find(([u]) => u.includes('/roster'));
    expect(rosterCall?.[0]).toBe(`${MLB_API_BASE}/teams/137/roster?rosterType=active&hydrate=person`);
  });
});

describe('GET /api/players/:playerId', () => {
  it('returns player bio and an allow-listed set of season stats', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/players/1002').expect(200);
    expect(res.body.player).toMatchObject({
      fullName: 'Amy Pitcher',
      throws: 'Left',
      birthPlace: 'Fresno, CA, USA',
      currentTeam: { id: 137, name: 'San Francisco Giants' },
    });
    expect(res.body.player.pitching[0]).toEqual({
      season: '2026',
      team: 'San Francisco Giants',
      league: 'National League',
      stats: { era: '3.10', wins: 12, losses: 7, inningsPitched: '180.1', strikeOuts: 201 },
    });
    expect(res.body.player.hitting).toEqual([]);
  });

  it('maps an upstream 404 to a clean 404', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/players/424242').expect(404);
    expect(res.body).toEqual({ error: 'No player with that ID.' });
  });

  it('rejects a malformed player ID with 400', async () => {
    const { app } = setup();
    await request(app).get('/api/players/<script>').expect(400);
  });
});

describe('upstream failures', () => {
  const failures: Record<string, () => Response | Promise<Response>> = {
    'HTTP 500': () => json({ stack: 'at secret internals' }, 500),
    'network error': () => Promise.reject(new Error('ECONNREFUSED 10.0.0.1:443')),
    'invalid JSON': () => new Response('<html>oops</html>', { status: 200 }),
    'unexpected shape': () => json({ teams: 'nope' }),
  };

  it.each(Object.entries(failures))('%s becomes a generic 502 that leaks no internals', async (_name, handler) => {
    const { app } = setup(makeFetch({ '/teams?': handler }));
    const res = await request(app).get('/api/teams').expect(502);
    expect(res.body).toEqual({ error: 'MLB data is temporarily unavailable. Please try again shortly.' });
    expect(res.text).not.toMatch(/stack|ECONNREFUSED|internals|zod/i);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('serves stale data when a refresh fails', async () => {
    let now = 0;
    let fail = false;
    const fetchImpl = makeFetch({ '/teams?': () => (fail ? json({}, 503) : json(teamsPayload)) });
    const app = createApp({ config, mlb: new MlbClient(fetchImpl, new TtlCache(500, () => now)), logger });
    await request(app).get('/api/teams').expect(200);
    now += 24 * 60 * 60 * 1000;
    fail = true;
    const res = await request(app).get('/api/teams').expect(200);
    expect(res.body.teams).toHaveLength(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('turns unexpected exceptions into a generic 500', async () => {
    const mlb = new MlbClient(makeFetch());
    vi.spyOn(mlb, 'getTeams').mockRejectedValue(new TypeError('Cannot read properties of undefined (reading "db")'));
    const app = createApp({ config, mlb, logger });
    const res = await request(app).get('/api/teams').expect(500);
    expect(res.body).toEqual({ error: 'Something went wrong.' });
    expect(logger.error).toHaveBeenCalledOnce();
  });
});

describe('HTTP hardening', () => {
  it('sets security headers and hides the framework', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('allows CORS only for configured origins', async () => {
    const { app } = setup();
    const ok = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const bad = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('only allows GET', async () => {
    const { app } = setup();
    await request(app).post('/api/teams').send({ $where: 'sleep(1000)' }).expect(404);
    await request(app).delete('/api/teams/137/roster').expect(404);
  });

  it('returns JSON 404s for unknown API routes', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body).toEqual({ error: 'Not found.' });
  });

  it('rate limits each client', async () => {
    const { app } = setup(makeFetch(), { ...config, rateLimitPerMinute: 3 });
    for (let i = 0; i < 3; i++) await request(app).get('/api/health').expect(200);
    const res = await request(app).get('/api/health').expect(429);
    expect(res.body.error).toMatch(/too many requests/i);
    expect(res.headers['ratelimit-policy']).toBeDefined();
  });
});

describe('config', () => {
  it('rejects malformed CORS origins', () => {
    expect(() => loadConfig({ CORS_ORIGINS: 'http://ok.example/path' })).toThrow(/bare origin/);
    expect(() => loadConfig({ PORT: 'eighty' })).toThrow(/PORT/);
  });
});
