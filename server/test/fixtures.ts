export const teamsPayload = {
  copyright: 'Copyright MLB Advanced Media, L.P.',
  teams: [
    {
      id: 137,
      name: 'San Francisco Giants',
      abbreviation: 'SF',
      locationName: 'San Francisco',
      clubName: 'Giants',
      firstYearOfPlay: '1883',
      active: true,
      league: { id: 104, name: 'National League' },
      division: { id: 203, name: 'National League West' },
      venue: { id: 2395, name: 'Oracle Park' },
      sport: { id: 1 },
      somethingInternal: 'should not be forwarded',
    },
    {
      id: 147,
      name: 'New York Yankees',
      abbreviation: 'NYY',
      locationName: 'Bronx',
      clubName: 'Yankees',
      active: true,
      league: { name: 'American League' },
      division: { name: 'American League East' },
      venue: { name: 'Yankee Stadium' },
      sport: { id: 1 },
    },
  ],
};

const person = (id: number, fullName: string, pos: { code: string; name: string; type: string; abbreviation: string }) => ({
  person: {
    id,
    fullName,
    currentAge: 30,
    height: `6' 2"`,
    weight: 210,
    batSide: { code: 'R', description: 'Right' },
    pitchHand: { code: 'R', description: 'Right' },
  },
  jerseyNumber: String(id % 100),
  position: pos,
  status: { code: 'A', description: 'Active' },
});

export const rosterPayload = {
  roster: [
    person(1001, 'Zed Outfielder', { code: '8', name: 'Outfielder', type: 'Outfielder', abbreviation: 'CF' }),
    person(1002, 'Amy Pitcher', { code: '1', name: 'Pitcher', type: 'Pitcher', abbreviation: 'P' }),
    person(1003, 'Cal Catcher', { code: '2', name: 'Catcher', type: 'Catcher', abbreviation: 'C' }),
  ],
};

export const playerPayload = {
  people: [
    {
      id: 1002,
      fullName: 'Amy Pitcher',
      nickName: 'Ace',
      primaryNumber: '2',
      birthDate: '1996-04-01',
      currentAge: 30,
      birthCity: 'Fresno',
      birthStateProvince: 'CA',
      birthCountry: 'USA',
      height: `6' 2"`,
      weight: 210,
      primaryPosition: { code: '1', name: 'Pitcher', type: 'Pitcher', abbreviation: 'P' },
      batSide: { code: 'R', description: 'Right' },
      pitchHand: { code: 'L', description: 'Left' },
      mlbDebutDate: '2019-06-01',
      currentTeam: { id: 137, name: 'San Francisco Giants' },
      stats: [
        {
          group: { displayName: 'pitching' },
          splits: [
            {
              season: '2026',
              team: { id: 137, name: 'San Francisco Giants' },
              league: { name: 'National League' },
              stat: { era: '3.10', wins: 12, losses: 7, inningsPitched: '180.1', strikeOuts: 201, secret: 'dropped' },
            },
          ],
        },
      ],
    },
  ],
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
