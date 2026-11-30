import { useEffect, useRef } from 'react';
import { useTeams } from './api';
import { PlayerDialog } from './components/PlayerDialog';
import { RosterView } from './components/RosterView';
import { StatusMessage } from './components/StatusMessage';
import { TeamPicker } from './components/TeamPicker';
import { useViewState } from './urlState';

export function App() {
  const [{ teamId, playerId }, navigate] = useViewState();
  const teams = useTeams();
  const team = teams.data?.find((t) => t.id === teamId) ?? null;
  const mainRef = useRef<HTMLElement>(null);
  const previousTeam = useRef(teamId);

  // Keep the document title meaningful and move focus to the new view for screen reader and keyboard users.
  useEffect(() => {
    document.title = team ? `${team.name} roster · Lineup Card` : 'Lineup Card · Live MLB Rosters';
  }, [team]);
  useEffect(() => {
    if (previousTeam.current !== teamId) {
      previousTeam.current = teamId;
      mainRef.current?.focus();
    }
  }, [teamId]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <div className="masthead__inner">
          <a
            className="wordmark"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate({ teamId: null, playerId: null });
            }}
          >
            <span className="wordmark__ball" aria-hidden="true" />
            <span>
              Lineup <span className="wordmark__accent">Card</span>
            </span>
          </a>
          <p className="masthead__tag">
            <span className="live-dot" aria-hidden="true" /> Live active rosters · all 30 clubs
          </p>
        </div>
      </header>

      <main id="main" ref={mainRef} tabIndex={-1} className="page">
        {teams.isPending ? (
          <StatusMessage kind="loading">Loading clubs…</StatusMessage>
        ) : teams.isError ? (
          <StatusMessage kind="error" onRetry={() => teams.refetch()}>
            {teams.error.message}
          </StatusMessage>
        ) : teamId === null ? (
          <TeamPicker teams={teams.data} onSelect={(id) => navigate({ teamId: id, playerId: null })} />
        ) : team === null ? (
          <StatusMessage kind="error" onRetry={() => navigate({ teamId: null, playerId: null })} retryLabel="Choose a club">
            That club isn’t in the current MLB lineup.
          </StatusMessage>
        ) : (
          <RosterView
            key={team.id}
            team={team}
            teams={teams.data}
            onChangeTeam={(id) => navigate({ teamId: id, playerId: null })}
            onBack={() => navigate({ teamId: null, playerId: null })}
            onOpenPlayer={(id) => navigate({ playerId: id })}
          />
        )}
      </main>

      <PlayerDialog playerId={playerId} onClose={() => navigate({ playerId: null })} />

      <footer className="site-footer">
        <p>
          Roster and stats data from the{' '}
          <a href="https://statsapi.mlb.com" rel="noreferrer">
            MLB Stats API
          </a>
          . Data and player photos © MLB Advanced Media, L.P., used for individual, non-commercial purposes under{' '}
          <a href="http://gdx.mlb.com/components/copyright.txt" rel="noreferrer">
            MLBAM’s terms
          </a>
          . Not affiliated with or endorsed by Major League Baseball.
        </p>
      </footer>
    </>
  );
}
