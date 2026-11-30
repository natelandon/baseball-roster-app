import { useDeferredValue, useId, useState } from 'react';
import { useRoster } from '../api';
import type { RosterPlayer, Team } from '../types';
import { StatusMessage } from './StatusMessage';
import { groupByDivision, shortDivision } from './TeamPicker';

interface Props {
  team: Team;
  teams: Team[];
  onChangeTeam: (teamId: number) => void;
  onBack: () => void;
  onOpenPlayer: (playerId: number) => void;
}

const GROUP_LABELS: Record<string, string> = {
  Pitcher: 'Pitchers',
  'Two-Way Player': 'Two-way',
  Catcher: 'Catchers',
  Infielder: 'Infielders',
  Outfielder: 'Outfielders',
  Hitter: 'Designated hitters',
};
const GROUP_ORDER = Object.keys(GROUP_LABELS);

export function groupPlayers(players: RosterPlayer[]) {
  const groups = new Map<string, RosterPlayer[]>();
  for (const p of players) {
    const list = groups.get(p.position.type) ?? [];
    list.push(p);
    groups.set(p.position.type, list);
  }
  const order = (t: string) => (GROUP_ORDER.includes(t) ? GROUP_ORDER.indexOf(t) : GROUP_ORDER.length);
  return [...groups.entries()].sort(([a], [b]) => order(a) - order(b)).map(([type, list]) => ({ type, players: list }));
}

const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function RosterView({ team, teams, onChangeTeam, onBack, onOpenPlayer }: Props) {
  const roster = useRoster(team.id);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');
  const deferredQuery = useDeferredValue(query);
  const ids = { search: useId(), club: useId(), heading: useId() };

  const allGroups = roster.data ? groupPlayers(roster.data.players) : [];
  const q = normalize(deferredQuery.trim());
  const visible = allGroups
    .filter((g) => group === 'all' || g.type === group)
    .map((g) => ({
      ...g,
      players: g.players.filter(
        (p) => !q || normalize(p.fullName).includes(q) || p.jerseyNumber === q || normalize(p.position.abbreviation) === q,
      ),
    }))
    .filter((g) => g.players.length > 0);
  const visibleCount = visible.reduce((n, g) => n + g.players.length, 0);

  return (
    <section aria-labelledby={ids.heading} className="roster">
      <nav aria-label="Breadcrumb" className="crumbs">
        <button type="button" className="link-button" onClick={onBack}>
          <span aria-hidden="true">←</span> All clubs
        </button>
      </nav>

      <header className="club-header">
        <div className="club-header__badge" aria-hidden="true">
          {team.abbreviation}
        </div>
        <div>
          <p className="eyebrow">
            {shortDivision(team.division)} · {team.venue}
          </p>
          <h1 id={ids.heading} className="display">
            {team.name}
          </h1>
          <p className="club-header__meta">
            Active roster
            {roster.data && <> · {roster.data.players.length} players</>}
            {team.firstYearOfPlay && <> · Est. {team.firstYearOfPlay}</>}
          </p>
        </div>
        <div className="field club-header__switch">
          <label htmlFor={ids.club}>Switch club</label>
          <select id={ids.club} value={team.id} onChange={(e) => onChangeTeam(Number(e.target.value))}>
            {groupByDivision(teams).map(({ division, teams: list }) => (
              <optgroup key={division} label={shortDivision(division)}>
                {list.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </header>

      {roster.isPending ? (
        <StatusMessage kind="loading">Loading the {team.clubName} roster…</StatusMessage>
      ) : roster.isError ? (
        <StatusMessage kind="error" onRetry={() => roster.refetch()}>
          {roster.error.message}
        </StatusMessage>
      ) : (
        <>
          <div className="toolbar" role="search">
            <div className="field">
              <label htmlFor={ids.search}>Find a player</label>
              <input
                id={ids.search}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, number or pos."
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
              />
            </div>
            <fieldset className="chips">
              <legend>Position group</legend>
              {[{ type: 'all', label: 'All' }, ...allGroups.map((g) => ({ type: g.type, label: GROUP_LABELS[g.type] ?? g.type }))].map(
                ({ type, label }) => (
                  <label key={type} className="chip">
                    <input
                      type="radio"
                      name="position-group"
                      value={type}
                      checked={group === type}
                      onChange={() => setGroup(type)}
                    />
                    <span>{label}</span>
                  </label>
                ),
              )}
            </fieldset>
          </div>

          <p className="visually-hidden" role="status" aria-live="polite">
            {visibleCount} {visibleCount === 1 ? 'player' : 'players'} shown
          </p>

          {visible.length === 0 ? (
            <StatusMessage kind="empty">No players match “{query}”.</StatusMessage>
          ) : (
            <div className="card-sheet">
              <table className="lineup">
                <caption className="visually-hidden">
                  {team.name} active roster{group !== 'all' ? `, ${GROUP_LABELS[group] ?? group}` : ''}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="col-num">
                      <abbr title="Jersey number">No.</abbr>
                    </th>
                    <th scope="col">Player</th>
                    <th scope="col">
                      <abbr title="Position">Pos</abbr>
                    </th>
                    <th scope="col">
                      <abbr title="Bats / Throws">B/T</abbr>
                    </th>
                    <th scope="col" className="col-opt">
                      Age
                    </th>
                    <th scope="col" className="col-opt">
                      <abbr title="Height">Ht</abbr>
                    </th>
                    <th scope="col" className="col-opt">
                      <abbr title="Weight in pounds">Wt</abbr>
                    </th>
                  </tr>
                </thead>
                {visible.map((g) => (
                  <tbody key={g.type}>
                    <tr className="lineup__group">
                      <th scope="colgroup" colSpan={7}>
                        {GROUP_LABELS[g.type] ?? g.type} <span className="lineup__count">{g.players.length}</span>
                      </th>
                    </tr>
                    {g.players.map((p) => (
                      <tr key={p.id}>
                        <td className="col-num">
                          <span className="jersey">{p.jerseyNumber ?? '–'}</span>
                        </td>
                        <th scope="row" className="lineup__name">
                          <button type="button" className="player-link" onClick={() => onOpenPlayer(p.id)}>
                            {p.fullName}
                          </button>
                        </th>
                        <td>
                          <span className="pos" title={p.position.name}>
                            {p.position.abbreviation}
                          </span>
                        </td>
                        <td className="mono">
                          {p.bats ?? '–'}/{p.throws ?? '–'}
                        </td>
                        <td className="mono col-opt">{p.age ?? '–'}</td>
                        <td className="mono col-opt">{p.height ?? '–'}</td>
                        <td className="mono col-opt">{p.weight ?? '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
