/*
 * GAME REGISTRY — add a new game by adding an entry here.
 *
 *   id          unique id
 *   title       name shown on the card
 *   emoji       big icon on the card
 *   path        folder with the game's index.html
 *   description one or two sentences
 *   players     e.g. '2–4'
 *   tags        little labels, e.g. ['Board game', 'Team goals']
 *   color       card accent color
 *   comingSoon  true = shows the card greyed out
 */
window.GAMES = [
  {
    id: 'island-of-wonders',
    title: 'Island of Wonders',
    emoji: '🏝️',
    path: 'games/island-of-wonders/',
    description: 'Explore a magical island, collect dreamy places, take on family challenges and build Wonders together as a team!',
    players: '2–4',
    tags: ['Board game', 'Team goals', '30–60 min'],
    color: '#ffb020',
  },
  {
    id: 'rainbow-rally',
    title: 'Rainbow Rally',
    emoji: '🏎️',
    path: 'games/rainbow-rally/',
    description: 'Race each other around beaches, candy canyons, snowy peaks and outer space! Drift, boost, dodge silly bananas, and everyone gets an award.',
    players: '1–4',
    tags: ['Racing', 'Same keyboard', 'Online', '5 min'],
    color: '#3fa7ff',
  },
  {
    id: 'sky-shooter',
    title: 'Sky Shooter (coming soon)',
    emoji: '✈️',
    path: '#',
    description: 'Fly together, blast enemies and defeat the bosses.',
    players: '1–4',
    tags: ['Co-op', 'Action'],
    color: '#a66bff',
    comingSoon: true,
  },
];
