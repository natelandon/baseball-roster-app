import type { Team } from '../types';

interface Props {
  teams: Team[];
  onSelect: (teamId: number) => void;
}

const LEAGUE_ORDER = ['American League', 'National League'];
const DIVISION_ORDER = ['East', 'Central', 'West'];

export function groupByDivision(teams: Team[]) {
  const groups = new Map<string, Team[]>();
  for (const team of teams) {
    const list = groups.get(team.division) ?? [];
    list.push(team);
    groups.set(team.division, list);
  }
  const rank = (division: string) =>
    LEAGUE_ORDER.findIndex((l) => division.startsWith(l)) * 10 + DIVISION_ORDER.findIndex((d) => division.endsWith(d));
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([division, list]) => ({ division, teams: list.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/** Short label for a division board, e.g. "AL East". */
export function shortDivision(division: string) {
  return division.replace('American League', 'AL').replace('National League', 'NL');
}

export function TeamPicker({ teams, onSelect }: Props) {
  const divisions = groupByDivision(teams);
  return (
    <section aria-labelledby="picker-title" className="picker">
      <div className="picker__intro">
        <p className="eyebrow">Today’s card</p>
        <h1 id="picker-title" className="display">
          Pick a club.
        </h1>
        <p className="lede">
          Every MLB active roster, pulled live from the league’s stats feed. Choose a team to see who’s on the card,
          then open any player for their bio and year-by-year line.
        </p>
      </div>

      <div className="scoreboard">
        {divisions.map(({ division, teams: list }) => (
          <section key={division} className="board" aria-labelledby={`div-${slug(division)}`}>
            <h2 id={`div-${slug(division)}`} className="board__title">
              {shortDivision(division)}
            </h2>
            <ul className="board__list">
              {list.map((team) => (
                <li key={team.id}>
                  <button type="button" className="board__team" onClick={() => onSelect(team.id)}>
                    <span className="board__abbr" aria-hidden="true">
                      {team.abbreviation}
                    </span>
                    <span className="board__name">{team.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
