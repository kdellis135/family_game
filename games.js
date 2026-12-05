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
    description: 'A party adventure! Race along winding island paths to grab the Stars, use magic items, beat team bosses and play a real-time mini-game after every round. Play alone with friendly CPU island buddies, on one computer or online.',
    players: '1–4',
    tags: ['Party board game', '9 mini-games', 'Co-op bosses', 'Online', '20–60 min'],
    color: '#ffb020',
  },
  {
    id: 'rainbow-rally',
    title: 'Rainbow Rally',
    emoji: '🏎️',
    path: 'games/rainbow-rally/',
    description: 'Race 3D karts around beaches, candy canyons, snowy peaks and outer space! Split screen for up to 4, drift, boost, dodge silly bananas, and everyone gets an award.',
    players: '1–4',
    tags: ['3D racing', 'Split screen', 'Online', '5 min'],
    color: '#3fa7ff',
  },
  {
    id: 'sky-shooter',
    title: 'Sky Squad',
    emoji: '✈️',
    path: 'games/sky-shooter/',
    description: 'Fly together through sunny skies, thunderstorms, a robot fleet, candy clouds and space! Pop silly robots, rescue your teammates and beat 5 big bosses as a team.',
    players: '1–4',
    tags: ['Co-op shooter', 'Same keyboard', 'Online', '5 stages'],
    color: '#a66bff',
  },
  {
    id: 'puddlewick-farm',
    title: 'Puddlewick Farm',
    emoji: '🌻',
    path: 'games/puddlewick-farm/',
    description: 'A cozy farm you grow together, day after day! Plant crops, raise animals, fish, explore the Glitter Caves, make friends in town and light the lanterns. Your farm is saved.',
    players: '1–4',
    tags: ['Co-op farming', 'Same keyboard', 'Online', 'Saves', 'Weeks of play'],
    color: '#5fbf4f',
  },
];
