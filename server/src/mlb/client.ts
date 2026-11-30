import { z } from 'zod';
import { HttpError, UpstreamError } from '../errors.js';
import { TtlCache } from './cache.js';
import type { PlayerDetail, Position, Roster, RosterPlayer, SeasonLine, Team } from './types.js';

/** Fixed upstream origin. Never built from user input, so the proxy can't be pointed elsewhere (SSRF). */
export const MLB_API_BASE = 'https://statsapi.mlb.com/api/v1';
const MLB_SPORT_ID = 1;

const MINUTE = 60_000;
export const TTL = {
  teams: 12 * 60 * MINUTE,
  roster: 30 * MINUTE,
  player: 60 * MINUTE,
} as const;

export type FetchLike = (input: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<Response>;

// ---- Upstream schemas: validate only what we use; unknown fields are dropped. ----

const Named = z.object({ id: z.number().int(), name: z.string() });

const RawTeam = z.object({
  id: z.number().int(),
  name: z.string(),
  abbreviation: z.string(),
  locationName: z.string().optional(),
  clubName: z.string().optional(),
  teamName: z.string().optional(),
  firstYearOfPlay: z.string().optional(),
  active: z.boolean().optional(),
  league: z.object({ name: z.string().optional() }).optional(),
  division: z.object({ name: z.string().optional() }).optional(),
  venue: z.object({ name: z.string().optional() }).optional(),
  sport: z.object({ id: z.number().int() }).optional(),
});

const RawPosition = z.object({
  code: z.string(),
  name: z.string(),
  type: z.string(),
  abbreviation: z.string(),
});

const Hand = z.object({ code: z.string(), description: z.string() }).optional();

const RawPerson = z.object({
  id: z.number().int(),
  fullName: z.string(),
  nickName: z.string().optional(),
  primaryNumber: z.string().optional(),
  birthDate: z.string().optional(),
  currentAge: z.number().int().optional(),
  birthCity: z.string().optional(),
  birthStateProvince: z.string().optional(),
  birthCountry: z.string().optional(),
  height: z.string().optional(),
  weight: z.number().optional(),
  primaryPosition: RawPosition.optional(),
  batSide: Hand,
  pitchHand: Hand,
  mlbDebutDate: z.string().optional(),
  draftYear: z.number().int().optional(),
  currentTeam: z.object({ id: z.number().int(), name: z.string().optional() }).optional(),
  stats: z
    .array(
      z.object({
        group: z.object({ displayName: z.string() }),
        splits: z.array(
          z.object({
            season: z.string(),
            team: Named.optional(),
            league: z.object({ name: z.string().optional() }).optional(),
            numTeams: z.number().int().optional(),
            stat: z.record(z.string(), z.unknown()),
          }),
        ),
      }),
    )
    .optional(),
});

const TeamsResponse = z.object({ teams: z.array(RawTeam) });
const RosterResponse = z.object({
  roster: z.array(
    z.object({
      person: RawPerson,
      jerseyNumber: z.string().optional(),
      position: RawPosition,
      status: z.object({ description: z.string() }).optional(),
    }),
  ),
});
const PeopleResponse = z.object({ people: z.array(RawPerson) });

const HITTING_STATS = ['gamesPlayed', 'plateAppearances', 'atBats', 'runs', 'hits', 'homeRuns', 'rbi', 'stolenBases', 'baseOnBalls', 'strikeOuts', 'avg', 'obp', 'slg', 'ops'] as const;
const PITCHING_STATS = ['gamesPlayed', 'gamesStarted', 'wins', 'losses', 'saves', 'inningsPitched', 'strikeOuts', 'baseOnBalls', 'era', 'whip'] as const;
const MAX_SEASONS = 6;

// ---- Mappers ----

const orNull = <T>(v: T | undefined): T | null => (v === undefined || v === '' ? null : v);

function toTeam(t: z.infer<typeof RawTeam>): Team {
  return {
    id: t.id,
    name: t.name,
    abbreviation: t.abbreviation,
    locationName: t.locationName ?? '',
    clubName: t.clubName ?? t.teamName ?? t.name,
    league: t.league?.name ?? '',
    division: t.division?.name ?? '',
    venue: t.venue?.name ?? '',
    firstYearOfPlay: orNull(t.firstYearOfPlay),
  };
}

function toPosition(p: z.infer<typeof RawPosition>): Position {
  return { code: p.code, abbreviation: p.abbreviation, name: p.name, type: p.type };
}

function toSeasonLines(
  stats: z.infer<typeof RawPerson>['stats'],
  group: 'hitting' | 'pitching',
  keys: readonly string[],
): SeasonLine[] {
  const block = stats?.find((s) => s.group.displayName === group);
  if (!block) return [];
  return block.splits.flatMap((split) => {
    const picked: Record<string, string | number> = {};
    for (const key of keys) {
      const v = split.stat[key];
      if (typeof v === 'string' || typeof v === 'number') picked[key] = v;
    }
    if (Object.keys(picked).length === 0) return [];
    return [
      {
        season: split.season,
        team: split.team?.name ?? (split.numTeams ? `${split.numTeams} teams` : 'Total'),
        league: orNull(split.league?.name),
        stats: picked,
      },
    ];
  }).slice(-MAX_SEASONS * 2);
}

function birthPlace(p: z.infer<typeof RawPerson>): string | null {
  const parts = [p.birthCity, p.birthStateProvince, p.birthCountry].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

const POSITION_ORDER: Record<string, number> = { Pitcher: 0, 'Two-Way Player': 1, Catcher: 2, Infielder: 3, Outfielder: 4, Hitter: 5 };

// ---- Client ----

export class MlbClient {
  constructor(
    private readonly fetchImpl: FetchLike = fetch,
    private readonly cache = new TtlCache(),
    private readonly timeoutMs = 8_000,
  ) {}

  async getTeams(): Promise<Team[]> {
    return this.cache.getOrLoad('teams', TTL.teams, async () => {
      const data = await this.request(`/teams?sportId=${MLB_SPORT_ID}`, TeamsResponse);
      return data.teams
        .filter((t) => t.active !== false && (t.sport?.id ?? MLB_SPORT_ID) === MLB_SPORT_ID)
        .map(toTeam)
        .sort((a, b) => a.division.localeCompare(b.division) || a.name.localeCompare(b.name));
    });
  }

  async getRoster(teamId: number): Promise<Roster> {
    const team = (await this.getTeams()).find((t) => t.id === teamId);
    if (!team) throw new HttpError(404, 'No MLB team with that ID.');

    return this.cache.getOrLoad(`roster:${teamId}`, TTL.roster, async () => {
      const data = await this.request(`/teams/${teamId}/roster?rosterType=active&hydrate=person`, RosterResponse);
      const players: RosterPlayer[] = data.roster.map((r) => ({
        id: r.person.id,
        fullName: r.person.fullName,
        jerseyNumber: orNull(r.jerseyNumber),
        position: toPosition(r.position),
        status: r.status?.description ?? 'Active',
        bats: orNull(r.person.batSide?.code),
        throws: orNull(r.person.pitchHand?.code),
        age: orNull(r.person.currentAge),
        height: orNull(r.person.height),
        weight: orNull(r.person.weight),
      }));
      players.sort(
        (a, b) =>
          (POSITION_ORDER[a.position.type] ?? 9) - (POSITION_ORDER[b.position.type] ?? 9) ||
          a.fullName.localeCompare(b.fullName),
      );
      return { team, players };
    });
  }

  async getPlayer(playerId: number): Promise<PlayerDetail> {
    return this.cache.getOrLoad(`player:${playerId}`, TTL.player, async () => {
      const data = await this.request(
        `/people/${playerId}?hydrate=currentTeam,stats(group=[hitting,pitching],type=[yearByYear],sportId=${MLB_SPORT_ID})`,
        PeopleResponse,
        { notFoundMessage: 'No player with that ID.' },
      );
      const p = data.people[0];
      if (!p) throw new HttpError(404, 'No player with that ID.');
      return {
        id: p.id,
        fullName: p.fullName,
        nickName: orNull(p.nickName),
        jerseyNumber: orNull(p.primaryNumber),
        position: p.primaryPosition ? toPosition(p.primaryPosition) : null,
        bats: orNull(p.batSide?.description),
        throws: orNull(p.pitchHand?.description),
        age: orNull(p.currentAge),
        birthDate: orNull(p.birthDate),
        birthPlace: birthPlace(p),
        height: orNull(p.height),
        weight: orNull(p.weight),
        mlbDebutDate: orNull(p.mlbDebutDate),
        draftYear: orNull(p.draftYear),
        currentTeam: p.currentTeam ? { id: p.currentTeam.id, name: p.currentTeam.name ?? '' } : null,
        hitting: toSeasonLines(p.stats, 'hitting', HITTING_STATS),
        pitching: toSeasonLines(p.stats, 'pitching', PITCHING_STATS),
      };
    });
  }

  private async request<S extends z.ZodType>(
    path: string,
    schema: S,
    opts: { notFoundMessage?: string } = {},
  ): Promise<z.infer<S>> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${MLB_API_BASE}${path}`, {
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: { accept: 'application/json' },
      });
    } catch (err) {
      throw new UpstreamError(`network error for ${path}`, { cause: err });
    }
    if (res.status === 404 && opts.notFoundMessage) throw new HttpError(404, opts.notFoundMessage);
    if (!res.ok) throw new UpstreamError(`HTTP ${res.status} for ${path}`);

    let body: unknown;
    try {
      body = await res.json();
    } catch (err) {
      throw new UpstreamError(`invalid JSON for ${path}`, { cause: err });
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new UpstreamError(`unexpected response shape for ${path}`, { cause: parsed.error });
    return parsed.data;
  }
}
