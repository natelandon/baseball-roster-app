import { useQuery } from '@tanstack/react-query';
import type { PlayerDetail, Roster, Team } from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { signal, headers: { accept: 'application/json' } });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'Something went wrong loading this data.';
    throw new ApiError(message, res.status);
  }
  return body as T;
}

const HOUR = 60 * 60 * 1000;

export function useTeams() {
  return useQuery({
    queryKey: ['teams'],
    queryFn: ({ signal }) => getJson<{ teams: Team[] }>('/api/teams', signal).then((d) => d.teams),
    staleTime: 12 * HOUR,
  });
}

export function useRoster(teamId: number | null) {
  return useQuery({
    queryKey: ['roster', teamId],
    queryFn: ({ signal }) => getJson<Roster>(`/api/teams/${teamId}/roster`, signal),
    enabled: teamId !== null,
    staleTime: HOUR / 2,
  });
}

export function usePlayer(playerId: number | null) {
  return useQuery({
    queryKey: ['player', playerId],
    queryFn: ({ signal }) =>
      getJson<{ player: PlayerDetail }>(`/api/players/${playerId}`, signal).then((d) => d.player),
    enabled: playerId !== null,
    staleTime: HOUR,
  });
}

/** Headshot URL is built from a validated numeric ID only. */
export function headshotUrl(playerId: number): string {
  if (!Number.isSafeInteger(playerId) || playerId <= 0) throw new Error('Invalid player id');
  return `https://img.mlbstatic.com/mlb-photos/image/upload/d_people:generic:headshot:67:current.png/w_240,q_auto:best/v1/people/${playerId}/headshot/67/current`;
}
