import { useCallback, useSyncExternalStore } from 'react';

/** Selected team and player live in the URL (?team=137&player=605288) so views are shareable and Back works. */
export interface ViewState {
  teamId: number | null;
  playerId: number | null;
}

const EVENT = 'lineupcard:navigate';

function parseId(value: string | null): number | null {
  return value && /^[1-9]\d{0,7}$/.test(value) ? Number(value) : null;
}

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

const getSearch = () => window.location.search;

export function useViewState(): [ViewState, (next: Partial<ViewState>) => void] {
  const search = useSyncExternalStore(subscribe, getSearch, () => '');
  const params = new URLSearchParams(search);
  const state: ViewState = { teamId: parseId(params.get('team')), playerId: parseId(params.get('player')) };

  const navigate = useCallback((next: Partial<ViewState>) => {
    const current = new URLSearchParams(window.location.search);
    for (const [key, param] of [
      ['teamId', 'team'],
      ['playerId', 'player'],
    ] as const) {
      if (!(key in next)) continue;
      const value = next[key];
      if (value == null) current.delete(param);
      else current.set(param, String(value));
    }
    const query = current.toString();
    window.history.pushState(null, '', query ? `?${query}` : window.location.pathname);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [state, navigate];
}
