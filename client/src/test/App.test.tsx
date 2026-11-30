import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { PlayerDetail, Roster, Team } from '../types';

const giants: Team = {
  id: 137,
  name: 'San Francisco Giants',
  abbreviation: 'SF',
  locationName: 'San Francisco',
  clubName: 'Giants',
  league: 'National League',
  division: 'National League West',
  venue: 'Oracle Park',
  firstYearOfPlay: '1883',
};
const yankees: Team = {
  ...giants,
  id: 147,
  name: 'New York Yankees',
  abbreviation: 'NYY',
  clubName: 'Yankees',
  league: 'American League',
  division: 'American League East',
  venue: 'Yankee Stadium',
};

const pos = {
  P: { code: '1', abbreviation: 'P', name: 'Pitcher', type: 'Pitcher' },
  C: { code: '2', abbreviation: 'C', name: 'Catcher', type: 'Catcher' },
  SS: { code: '6', abbreviation: 'SS', name: 'Shortstop', type: 'Infielder' },
};
const player = (id: number, fullName: string, position: (typeof pos)[keyof typeof pos], jerseyNumber: string) => ({
  id,
  fullName,
  jerseyNumber,
  position,
  status: 'Active',
  bats: 'R',
  throws: 'R',
  age: 28,
  height: `6' 1"`,
  weight: 200,
});

const roster: Roster = {
  team: giants,
  players: [
    player(1, 'Logan Webb', pos.P, '62'),
    player(2, 'Patrick Bailey', pos.C, '14'),
    player(3, 'Willy Adames', pos.SS, '2'),
    player(4, '<img src=x onerror="window.__pwned=1">', pos.SS, '99'),
  ],
};

const webb: PlayerDetail = {
  id: 1,
  fullName: 'Logan Webb',
  nickName: null,
  jerseyNumber: '62',
  position: pos.P,
  bats: 'Right',
  throws: 'Right',
  age: 29,
  birthDate: '1996-11-18',
  birthPlace: 'Rocklin, CA, USA',
  height: `6' 1"`,
  weight: 220,
  mlbDebutDate: '2019-08-17',
  draftYear: 2014,
  currentTeam: { id: 137, name: 'San Francisco Giants' },
  hitting: [],
  pitching: [
    { season: '2026', team: 'San Francisco Giants', league: 'National League', stats: { era: '3.22', wins: 15, losses: 10, inningsPitched: '207.0' } },
  ],
};

type Handler = (url: string) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>;

function mockApi(overrides: Record<string, Handler> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const route = Object.keys(overrides).find((k) => url.startsWith(k));
    const result = route
      ? await overrides[route]!(url)
      : url === '/api/teams'
        ? { body: { teams: [giants, yankees] } }
        : url === '/api/teams/137/roster'
          ? { body: roster }
          : url === '/api/players/1'
            ? { body: { player: webb } }
            : { status: 404, body: { error: 'Not found.' } };
    return new Response(JSON.stringify(result.body), {
      status: result.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderApp(path = '/') {
  window.history.replaceState(null, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('choosing a club', () => {
  it('shows clubs on division boards and opens a roster grouped by position', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp();

    expect(screen.getByRole('status')).toHaveTextContent(/loading clubs/i);
    const alEast = await screen.findByRole('region', { name: 'AL East' });
    expect(within(alEast).getByRole('button', { name: /new york yankees/i })).toBeInTheDocument();
    // AL boards come before NL boards
    const boards = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(boards).toEqual(['AL East', 'NL West']);

    await user.click(screen.getByRole('button', { name: /san francisco giants/i }));

    expect(await screen.findByRole('heading', { level: 1, name: 'San Francisco Giants' })).toBeInTheDocument();
    expect(window.location.search).toBe('?team=137');
    const table = await screen.findByRole('table', { name: /san francisco giants active roster/i });
    const groups = within(table)
      .getAllByRole('columnheader')
      .filter((h) => h.getAttribute('scope') === 'colgroup')
      .map((h) => h.textContent);
    expect(groups).toEqual(['Pitchers 1', 'Catchers 1', 'Infielders 2']);
    expect(within(table).getByRole('rowheader', { name: 'Logan Webb' })).toBeInTheDocument();
    expect(document.title).toMatch(/san francisco giants/i);
  });

  it('switches clubs from the select and returns to all clubs', async () => {
    const fetchMock = mockApi({ '/api/teams/147/roster': () => ({ body: { team: yankees, players: [] } }) });
    const user = userEvent.setup();
    renderApp('/?team=137');

    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText(/switch club/i), '147');
    expect(await screen.findByRole('heading', { level: 1, name: 'New York Yankees' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/teams/147/roster', expect.anything());

    await user.click(screen.getByRole('button', { name: /all clubs/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /pick a club/i })).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('handles a team ID in the URL that is not an MLB club', async () => {
    mockApi();
    renderApp('/?team=999');
    expect(await screen.findByRole('alert')).toHaveTextContent(/isn’t in the current mlb lineup/i);
  });

  it('ignores malformed IDs in the URL', async () => {
    const fetchMock = mockApi();
    renderApp('/?team=137%27%3E%3Cscript%3E&player=abc');
    expect(await screen.findByRole('heading', { level: 1, name: /pick a club/i })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('filtering the roster', () => {
  it('filters by name, number and position group and announces the count', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/?team=137');
    const table = await screen.findByRole('table');

    await user.type(screen.getByRole('searchbox', { name: /find a player/i }), 'adames');
    await waitFor(() => expect(within(table).queryByText('Logan Webb')).not.toBeInTheDocument());
    expect(within(table).getByText('Willy Adames')).toBeInTheDocument();
    expect(screen.getByText('1 player shown')).toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), '62');
    await waitFor(() => expect(screen.getByText('1 player shown')).toBeInTheDocument());
    expect(screen.getByText('Logan Webb')).toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox'));
    await user.click(screen.getByRole('radio', { name: 'Catchers' }));
    expect(screen.getByRole('radio', { name: 'Catchers' })).toBeChecked();
    await waitFor(() => expect(screen.getByText('1 player shown')).toBeInTheDocument());
    expect(screen.getByText('Patrick Bailey')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'All' }));
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(await screen.findByText(/no players match/i)).toBeInTheDocument();
  });
});

describe('player card', () => {
  it('opens from the roster, shows bio and stats, and closes back to the roster', async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp('/?team=137');

    await user.click(await screen.findByRole('button', { name: 'Logan Webb' }));
    const dialog = await screen.findByRole('dialog', { name: /logan webb/i });
    expect(window.location.search).toBe('?team=137&player=1');
    expect(within(dialog).getByText('Rocklin, CA, USA', { exact: false })).toBeInTheDocument();
    const stats = within(dialog).getByRole('table', { name: /pitching · year by year/i });
    expect(within(stats).getByText('3.22')).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: /headshot of logan webb/i })).toHaveAttribute(
      'src',
      expect.stringContaining('/people/1/headshot/'),
    );

    await user.click(within(dialog).getByRole('button', { name: /close player card/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.search).toBe('?team=137');
  });

  it('opens directly from a shared link and supports browser Back', async () => {
    mockApi();
    renderApp('/?team=137&player=1');
    expect(await screen.findByRole('dialog', { name: /logan webb/i })).toBeInTheDocument();

    window.history.replaceState(null, '', '/?team=137');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows the API error message inside the dialog', async () => {
    mockApi();
    renderApp('/?team=137&player=424242');
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Not found.');
  });
});

describe('errors and safety', () => {
  it('shows a friendly error and recovers on retry', async () => {
    let fail = true;
    mockApi({
      '/api/teams': () =>
        fail
          ? { status: 502, body: { error: 'MLB data is temporarily unavailable. Please try again shortly.' } }
          : { body: { teams: [giants] } },
    });
    const user = userEvent.setup();
    renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/temporarily unavailable/i);
    fail = false;
    await user.click(within(alert).getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('button', { name: /san francisco giants/i })).toBeInTheDocument();
  });

  it('shows a network error when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i);
  });

  it('renders API-supplied text as text, never as HTML', async () => {
    mockApi();
    renderApp('/?team=137');
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('button', { name: '<img src=x onerror="window.__pwned=1">' })).toBeInTheDocument();
    expect(table.querySelector('img')).toBeNull();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });
});

describe('accessibility basics', () => {
  it('has a skip link, a single h1 per view and labelled controls', async () => {
    mockApi();
    renderApp('/?team=137');
    await screen.findByRole('table');
    expect(screen.getByRole('link', { name: /skip to content/i })).toHaveAttribute('href', '#main');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('group', { name: /position group/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /switch club/i })).toBeInTheDocument();
  });
});
