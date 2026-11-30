/** Public response shapes returned by this API (decoupled from MLB StatsAPI's raw format). */

export interface Team {
  id: number;
  name: string;
  abbreviation: string;
  locationName: string;
  clubName: string;
  league: string;
  division: string;
  venue: string;
  firstYearOfPlay: string | null;
}

export interface Position {
  code: string;
  abbreviation: string;
  name: string;
  type: string;
}

export interface RosterPlayer {
  id: number;
  fullName: string;
  jerseyNumber: string | null;
  position: Position;
  status: string;
  bats: string | null;
  throws: string | null;
  age: number | null;
  height: string | null;
  weight: number | null;
}

export interface Roster {
  team: Team;
  players: RosterPlayer[];
}

export interface SeasonLine {
  season: string;
  team: string;
  league: string | null;
  stats: Record<string, string | number>;
}

export interface PlayerDetail {
  id: number;
  fullName: string;
  nickName: string | null;
  jerseyNumber: string | null;
  position: Position | null;
  bats: string | null;
  throws: string | null;
  age: number | null;
  birthDate: string | null;
  birthPlace: string | null;
  height: string | null;
  weight: number | null;
  mlbDebutDate: string | null;
  draftYear: number | null;
  currentTeam: { id: number; name: string } | null;
  hitting: SeasonLine[];
  pitching: SeasonLine[];
}
