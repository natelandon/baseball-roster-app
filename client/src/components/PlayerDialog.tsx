import { useEffect, useRef, useState } from 'react';
import { headshotUrl, usePlayer } from '../api';
import type { PlayerDetail, SeasonLine } from '../types';
import { StatusMessage } from './StatusMessage';

interface Props {
  playerId: number | null;
  onClose: () => void;
}

type Column = { key: string; label: string; title: string };

const HITTING: Column[] = [
  { key: 'gamesPlayed', label: 'G', title: 'Games' },
  { key: 'plateAppearances', label: 'PA', title: 'Plate appearances' },
  { key: 'hits', label: 'H', title: 'Hits' },
  { key: 'homeRuns', label: 'HR', title: 'Home runs' },
  { key: 'rbi', label: 'RBI', title: 'Runs batted in' },
  { key: 'stolenBases', label: 'SB', title: 'Stolen bases' },
  { key: 'avg', label: 'AVG', title: 'Batting average' },
  { key: 'obp', label: 'OBP', title: 'On-base percentage' },
  { key: 'ops', label: 'OPS', title: 'On-base plus slugging' },
];

const PITCHING: Column[] = [
  { key: 'gamesPlayed', label: 'G', title: 'Games' },
  { key: 'gamesStarted', label: 'GS', title: 'Games started' },
  { key: 'wins', label: 'W', title: 'Wins' },
  { key: 'losses', label: 'L', title: 'Losses' },
  { key: 'saves', label: 'SV', title: 'Saves' },
  { key: 'inningsPitched', label: 'IP', title: 'Innings pitched' },
  { key: 'strikeOuts', label: 'SO', title: 'Strikeouts' },
  { key: 'era', label: 'ERA', title: 'Earned run average' },
  { key: 'whip', label: 'WHIP', title: 'Walks plus hits per inning pitched' },
];

export function PlayerDialog({ playerId, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const player = usePlayer(playerId);
  const open = playerId !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // Native <dialog> gives us a focus trap, Esc to close, inert background and focus return for free.
    // Backdrop click is a mouse convenience only; Esc and the Close button are the keyboard paths.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      className="player-dialog"
      aria-labelledby="player-dialog-title"
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // backdrop click
      }}
    >
      {open && (
        <div className="player-dialog__body">
          <button type="button" className="close-button" onClick={onClose} aria-label="Close player card">
            <span aria-hidden="true">×</span>
          </button>
          {player.isPending ? (
            <>
              <h2 id="player-dialog-title" className="visually-hidden">
                Player card
              </h2>
              <StatusMessage kind="loading">Loading player card…</StatusMessage>
            </>
          ) : player.isError ? (
            <>
              <h2 id="player-dialog-title" className="visually-hidden">
                Player card
              </h2>
              <StatusMessage kind="error" onRetry={() => player.refetch()}>
                {player.error.message}
              </StatusMessage>
            </>
          ) : (
            <PlayerCard player={player.data} />
          )}
        </div>
      )}
    </dialog>
  );
}

function PlayerCard({ player }: { player: PlayerDetail }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isPitcher = player.position?.type === 'Pitcher';
  const sections: Array<{ title: string; columns: Column[]; lines: SeasonLine[] }> = [
    { title: 'Pitching', columns: PITCHING, lines: player.pitching },
    { title: 'Hitting', columns: HITTING, lines: player.hitting },
  ];
  if (!isPitcher) sections.reverse();

  const bio: Array<[string, string | number | null]> = [
    ['Bats / Throws', player.bats && player.throws ? `${player.bats} / ${player.throws}` : null],
    ['Height / Weight', player.height && player.weight ? `${player.height}, ${player.weight} lb` : null],
    ['Age', player.age],
    ['Born', [formatDate(player.birthDate), player.birthPlace].filter(Boolean).join(' · ') || null],
    ['MLB debut', formatDate(player.mlbDebutDate)],
    ['Drafted', player.draftYear],
  ];

  return (
    <article className="player-card">
      <header className="player-card__header">
        <div className="player-card__photo">
          {imgFailed ? (
            <span className="player-card__initials" aria-hidden="true">
              {initials(player.fullName)}
            </span>
          ) : (
            <img
              src={headshotUrl(player.id)}
              alt={`Headshot of ${player.fullName}`}
              width={120}
              height={180}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
            />
          )}
        </div>
        <div>
          <p className="eyebrow">
            {player.currentTeam?.name ?? 'Free agent'}
            {player.position && <> · {player.position.name}</>}
          </p>
          <h2 id="player-dialog-title" className="player-card__name">
            {player.jerseyNumber && <span className="jersey jersey--large">{player.jerseyNumber}</span>}
            {player.fullName}
          </h2>
          {player.nickName && <p className="player-card__nick">“{player.nickName}”</p>}
        </div>
      </header>

      <dl className="bio">
        {bio
          .filter(([, v]) => v !== null && v !== '')
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>

      {sections
        .filter((s) => s.lines.length > 0)
        .map((s) => (
          <StatTable key={s.title} title={`${s.title} · year by year`} columns={s.columns} lines={s.lines} />
        ))}
      {player.hitting.length === 0 && player.pitching.length === 0 && (
        <p className="muted">No major league stats yet.</p>
      )}
    </article>
  );
}

function StatTable({ title, columns, lines }: { title: string; columns: Column[]; lines: SeasonLine[] }) {
  return (
    <div className="stat-table">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Team</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className="num">
                <abbr title={c.title}>{c.label}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, i) => (
            <tr key={`${line.season}-${line.team}-${i}`}>
              <th scope="row" className="mono">
                {line.season}
              </th>
              <td>{line.team}</td>
              {columns.map((c) => (
                <td key={c.key} className="num mono">
                  {line.stats[c.key] ?? '–'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('');
}

function formatDate(iso: string | null) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
