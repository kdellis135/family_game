/*
 * ISLAND OF WONDERS v2 — ALL THE FUN CONTENT
 * ===========================================
 * Everything here is plain data, so it's easy to change or add more.
 * Each section explains how to add your own. (The maps are in the maps/ folder,
 * the mini-games are in the minigames/ folder.)
 */
window.CONTENT = {

  // ------------------------------------------------------------------ numbers & rules
  settings: {
    startCoins: 10,
    starCost: 20,                 // price of a ⭐ (round events can change it)
    dieMax: 10,                   // the Island Dice Block rolls 1 to this number
    coinSpace: 3,                 // blue space
    oopsSpace: 3,                 // red space (coins go to the Wishing Well)
    fairyGift: 5,                 // the Island Fairy helps anyone with 0 coins
    underdogGift: 4,              // coins for whoever is in last place at the start of a round
    bagSize: 3,                   // items you can carry
    mgPrizes: [6, 4, 2, 1],       // mini-game coins by place (everybody gets something!)
    coopWin: 4, coopLose: 1,      // co-op mini-game coins for each player
    duelWin: 5, duelLose: 1,      // friendly duel coins (paid by the island, nobody loses coins)
    boss: { winCoins: 6, loseCoins: 2, winWonder: 15 },
    wonderGoalPerPlayer: 12,      // team Wonder goal = this × players
    wonderReward: 5,              // coins for everyone when a Wonder is built (+ a free item)
    challengeReward: 6, challengeTry: 2,
    roundOptions: [
      { id: 'quick',  label: 'Quick',  rounds: 6,  bossEvery: 3, mins: '20–25' },
      { id: 'normal', label: 'Normal', rounds: 10, bossEvery: 4, mins: '35–45' },
      { id: 'long',   label: 'Long',   rounds: 14, bossEvery: 5, mins: '50–60' },
    ],
  },

  /*
   * ------------------------------------------------------------------ SPACE TYPES
   * The look and info text of each kind of space. The behaviour is in game.js
   * (search for SPACE_HANDLERS). label = small text on hover/info.
   */
  spaceTypes: {
    start:     { icon: '⛵', color: '#3fc6ff', name: 'Sunny Harbor',   info: 'Home sweet harbor! Land here for +3 coins.' },
    coin:      { icon: '🪙', color: '#3fa7ff', name: 'Coin Space',     info: 'Land here for +3 coins.' },
    oops:      { icon: '💥', color: '#ff5d73', name: 'Oops Space',     info: 'Oh no! Lose 3 coins (they drop into the Wishing Well).' },
    event:     { icon: '❓', color: '#2ecc71', name: 'Island Card',    info: 'Draw an Island Card. Anything can happen!' },
    shop:      { icon: '🛒', color: '#ffb020', name: 'Item Shop',      info: 'Buy a magic item.' },
    challenge: { icon: '🎯', color: '#15c3c3', name: 'Family Challenge', info: 'A real-life challenge or a quiz. Everyone can help!' },
    duel:      { icon: '⚔️', color: '#ff8a3d', name: 'Duel Space',     info: 'Pick a friend for a quick friendly duel!' },
    lucky:     { icon: '🍀', color: '#7bd44f', name: 'Lucky Space',    info: 'Spin the Lucky Wheel. Always good!' },
    whirl:     { icon: '🌀', color: '#7a6cff', name: 'Whirlpool',      info: 'Spin the Whirlpool Wheel. Hmm... a bit risky.' },
    item:      { icon: '🎁', color: '#ff7ad9', name: 'Treasure Chest', info: 'A free item!' },
    warp:      { icon: '🕳️', color: '#a0703c', name: 'Mole Tunnel',    info: 'Zoom through a secret tunnel to the other side of the island!' },
    rocket:    { icon: '🚀', color: '#ff6fa8', name: 'Rocket Launch',  info: 'Blast off! Pick one of 3 places to fly to.' },
    well:      { icon: '⛲', color: '#8f7bff', name: 'Wishing Well',   info: 'Collect every coin in the Wishing Well!' },
    wonder:    { icon: '🛠️', color: '#ffd166', name: 'Wonder Workshop', info: 'Donate coins to the family Wonder. The island doubles it!' },
  },

  /*
   * ------------------------------------------------------------------ ITEMS
   * Carry up to 3. Use ONE before rolling. Add a new item by copying a line and giving it
   * one of these `use` kinds (the code is in game.js → useItem):
   *   dice      roll `dice` dice                     custom   choose your roll 1–10
   *   carpet    fly straight to the Star             swap     swap places with another player
   *   magnet    +`perStep` coins for every step      compass  the Star moves close to you
   *   clover    (passive) protects you once from an Oops space, Whirlpool or bad card
   * price = shop price. weight = how often it shows up in shops and treasure chests.
   */
  items: [
    { id: 'double',  icon: '🎲', name: 'Double Dice',     use: 'dice', dice: 2, price: 6,  weight: 5, desc: 'Roll 2 dice this turn!' },
    { id: 'triple',  icon: '🍍', name: 'Golden Pineapple', use: 'dice', dice: 3, price: 12, weight: 2, desc: 'Roll 3 dice this turn!' },
    { id: 'custom',  icon: '🎯', name: 'Custom Die',      use: 'custom', price: 5,  weight: 4, desc: 'Pick any number from 1 to 10.' },
    { id: 'carpet',  icon: '🧞', name: 'Magic Carpet',    use: 'carpet', price: 15, weight: 1, desc: 'Fly straight to the Star!' },
    { id: 'clover',  icon: '🍀', name: 'Lucky Clover',    use: 'clover', price: 4,  weight: 4, desc: 'Keeps you safe from one Oops, Whirlpool or bad card.' },
    { id: 'swap',    icon: '🐚', name: 'Swap Shell',      use: 'swap', price: 8,  weight: 3, desc: 'Swap places with another player.' },
    { id: 'magnet',  icon: '🧲', name: 'Treasure Magnet', use: 'magnet', perStep: 2, price: 5, weight: 3, desc: '+2 coins for every step you walk this turn.' },
    { id: 'compass', icon: '🧭', name: 'Star Compass',    use: 'compass', price: 10, weight: 2, desc: 'The Star flies somewhere close to you!' },
  ],

  /*
   * ------------------------------------------------------------------ ROUND EVENTS
   * One is picked at the start of every round and changes the rules for that round.
   * mods you can use (mix and match):
   *   coinMult: 2        blue/red spaces worth ×2         mgMult: 2      mini-game prizes ×2
   *   oopsToCoin: true   red spaces act like blue ones    eventBonus: 5  extra coins on ❓ spaces
   *   fog: true          spaces are hidden                open: ['secret']  opens the map's secret path
   *   shopMult: 0.5      shop prices ×0.5                 extraSteps: 2  walk 2 extra steps
   *   starCost: 10       price of a star                  dice: 2        everyone rolls 2 dice
   *   dieMax: 3          dice only go up to 3             stepCoins: 1   coins for every step
   *   giftAll: true      everyone gets a free item        extraMinigame: true  two mini-games this round
   * finale: true = used for the very last round instead of a random one.
   */
  events: [
    { id: 'rainbow', icon: '🌈', name: 'Rainbow Day',   color: '#ff7ad9', text: 'Blue spaces and mini-game prizes are DOUBLED!', mods: { coinMult: 2, mgMult: 2 } },
    { id: 'pirates', icon: '🏴‍☠️', name: 'Pirate Ship',  color: '#3f6fd8', text: 'Pirates hid treasure on every ❓ space: +6 coins!', mods: { eventBonus: 6 } },
    { id: 'fog',     icon: '🌫️', name: 'Foggy Day',     color: '#8c97b0', text: 'Thick fog! You can\'t see what the spaces are...', mods: { fog: true } },
    // the secret-path event: each map gives it its own name, icon and text (maps/*.js `secret`), e.g. Low Tide or Big Freeze
    { id: 'lowtide', icon: '🌊', name: 'Low Tide',      color: '#15c3c3', text: 'The sea went out! A secret path is open.', mods: { open: ['secret'] } },
    { id: 'market',  icon: '🛍️', name: 'Market Day',    color: '#ffb020', text: 'Everything in the shops is half price!', mods: { shopMult: 0.5 } },
    { id: 'wind',    icon: '🌬️', name: 'Tailwind',      color: '#6cc0ff', text: 'A big breeze pushes everyone: +2 steps on every roll!', mods: { extraSteps: 2 } },
    { id: 'shooting',icon: '🌠', name: 'Shooting Star', color: '#a66bff', text: 'Stars cost only 10 coins this round!', mods: { starCost: 10 } },
    { id: 'gifts',   icon: '🎁', name: 'Gift Day',      color: '#ff5d73', text: 'The island gives everyone a free item!', mods: { giftAll: true } },
    { id: 'lucky',   icon: '🍀', name: 'Lucky Day',     color: '#2ecc71', text: 'Red spaces turn into blue spaces today!', mods: { oopsToCoin: true } },
    { id: 'turtle',  icon: '🐢', name: 'Turtle Parade', color: '#52c46b', text: 'Slow and steady: dice only go to 3, but every step gives 1 coin.', mods: { dieMax: 3, stepCoins: 1 } },
    { id: 'dice',    icon: '🎲', name: 'Dice Party',    color: '#ff8a3d', text: 'Everyone rolls TWO dice this round!', mods: { dice: 2 } },
    { id: 'mania',   icon: '🎪', name: 'Mini-Game Mania', color: '#a66bff', text: 'TWO mini-games after this round!', mods: { extraMinigame: true } },
    { id: 'finale',  icon: '🎆', name: 'Grand Finale',  color: '#ff5d73', text: 'Last round! Blue spaces and mini-game prizes are doubled!', mods: { coinMult: 2, mgMult: 2 }, finale: true },
  ],

  /*
   * ------------------------------------------------------------------ BOSSES
   * Every few rounds (see roundOptions.bossEvery) a boss shows up and the whole family plays
   * a co-op mini-game together. `game` is a mini-game id from the minigames/ folder.
   */
  bosses: [
    { id: 'kraken', icon: '🐙', name: 'Grumpy Kraken',  color: '#7a4fd6', game: 'kraken-tickle',
      intro: 'The Grumpy Kraken rose from the sea and is blocking the harbor! Tickle its tentacles to cheer it up!',
      win: 'The Kraken giggled so hard it turned pink! It gives everyone treasure.', lose: 'The Kraken is still a bit grumpy, but it waves goodbye.' },
    { id: 'dragon', icon: '🐉', name: 'Volcano Dragon', color: '#e2532f', game: 'dragon-lullaby',
      intro: 'A Volcano Dragon woke up and is VERY cranky! Sing it a lullaby together to put it back to sleep.',
      win: 'Zzzz... The dragon is snoring happily. It leaves you a pile of treasure!', lose: 'The dragon yawns and flies home for a nap anyway.' },
    { id: 'storm',  icon: '⛈️', name: 'Storm Cloud',    color: '#5b6888', game: 'raft-rally',
      intro: 'A grumpy Storm Cloud is coming! Row the family raft to safety. Row at the same time for a boost!',
      win: 'You made it! The Storm Cloud turns into a rainbow!', lose: 'Splash! Everyone is soaked, but laughing.' },
  ],

  // ------------------------------------------------------------------ TEAM WONDERS (built together)
  wonders: [
    { name: 'Rainbow Bridge',       icon: '🌈' },
    { name: 'Starlight Lighthouse', icon: '🗼' },
    { name: 'Castle in the Sky',    icon: '🏯' },
    { name: 'Giant Ferris Wheel',   icon: '🎡' },
    { name: 'Dragon Playground',    icon: '🐲' },
  ],

  /*
   * ------------------------------------------------------------------ LUCKY & WHIRLPOOL WHEELS
   * Each slice: { icon, text, effect, ... } using the same effects as Island Cards below.
   */
  luckyWheel: [
    { icon: '🪙', text: '+6 coins!',                 effect: 'coins', amount: 6 },
    { icon: '💰', text: '+10 coins!',                effect: 'coins', amount: 10 },
    { icon: '🎁', text: 'A free item!',              effect: 'item' },
    { icon: '🎉', text: 'Party! Everyone +3 coins', effect: 'everyone', amount: 3 },
    { icon: '👟', text: 'Run 3 more steps!',         effect: 'move', steps: 3 },
    { icon: '🛠️', text: '+8 to the family Wonder',  effect: 'wonder', amount: 8 },
  ],
  whirlWheel: [
    { icon: '💸', text: 'Lose 4 coins',              effect: 'coins', amount: -4 },
    { icon: '↩️', text: 'Back to the last fork',     effect: 'move', steps: -3 },
    { icon: '😅', text: 'Phew! Nothing happens',     effect: 'none' },
    { icon: '🌪️', text: 'Whoosh! Fly somewhere',     effect: 'teleport' },
    { icon: '🍌', text: 'Slip! Lose 2 coins',        effect: 'coins', amount: -2 },
    { icon: '🎁', text: 'Lucky! A free item',        effect: 'item' },
  ],

  /*
   * ------------------------------------------------------------------ ISLAND CARDS (❓ spaces)
   * effects:
   *   coins {amount}       get coins (negative = lose, they go to the Wishing Well; a 🍀 blocks it)
   *   move {steps}         walk forward (negative = back)
   *   item {item?}         get an item (random if no item id given)
   *   everyone {amount}    every player gets coins
   *   giftLowest {amount}  give coins to whoever has the fewest (the island adds the same again!)
   *   wonder {amount}      add to the family Wonder
   *   starMove             the Star flies to a new place
   *   teleport             fly to a random space
   *   duel                 a surprise friendly duel with a random player
   *   well                 collect the Wishing Well
   */
  cards: [
    { icon: '🗺️', text: 'You found an old treasure map! It leads to a chest of gold.', effect: 'coins', amount: 8 },
    { icon: '🐋', text: 'A friendly whale gives you a ride! Swim forward 3 spaces.', effect: 'move', steps: 3 },
    { icon: '🐦', text: 'A cheeky seagull stole your sandwich money! Lose 3 coins.', effect: 'coins', amount: -3 },
    { icon: '🎉', text: 'Island Parade! Everyone dances and gets 3 coins.', effect: 'everyone', amount: 3 },
    { icon: '🍪', text: 'Share your snacks! Give 3 coins to whoever has the fewest. The island adds 3 more!', effect: 'giftLowest', amount: 3 },
    { icon: '🌈', text: 'A rainbow fairy sprinkles magic on the family Wonder!', effect: 'wonder', amount: 10 },
    { icon: '🍀', text: 'You found a four-leaf clover!', effect: 'item', item: 'clover' },
    { icon: '🤧', text: 'Achoo! A giant sneeze blows you back 2 spaces.', effect: 'move', steps: -2 },
    { icon: '🐬', text: 'Dolphins found a pearl for you! +6 coins.', effect: 'coins', amount: 6 },
    { icon: '🎈', text: 'Balloon ride! Float forward 4 spaces.', effect: 'move', steps: 4 },
    { icon: '💫', text: 'Whoa! The Star got bored and flew to a new place!', effect: 'starMove' },
    { icon: '🦅', text: 'A giant eagle picks you up and drops you somewhere!', effect: 'teleport' },
    { icon: '🦀', text: 'A crab pinched your toe! Buy a bandage: lose 2 coins.', effect: 'coins', amount: -2 },
    { icon: '🎁', text: 'Mystery present! It\'s... a magic item!', effect: 'item' },
    { icon: '⚔️', text: 'A pirate dares you to a friendly duel!', effect: 'duel' },
    { icon: '⛲', text: 'You hear the Wishing Well calling... it gives you all its coins!', effect: 'well' },
    { icon: '🎲', text: 'A clever monkey gives you Double Dice!', effect: 'item', item: 'double' },
    { icon: '🧁', text: 'Bake sale for the family Wonder!', effect: 'wonder', amount: 8 },
  ],

  // little reasons for red spaces (picked at random, just for giggles)
  oopsReasons: [
    '🦀 A crab pinched your toe!', '🍌 You slipped on a banana!', '🐒 A monkey grabbed your coins!',
    '🌋 Hot lava! Your shoes melted a bit!', '🐦 A seagull swooped in!', '🌊 A wave splashed your pockets!',
  ],

  /*
   * ------------------------------------------------------------------ FAMILY CHALLENGES & QUIZZES
   *   action: do it together for real, then press "We did it!" (honor system)
   *           reward: { self, everyone } coins, wonder: team progress, timer: seconds (optional)
   *   quiz:   multiple choice, answer = index of the right choice (0 = first)
   *           reward: coins for a correct answer (a good try still gets a little)
   */
  challenges: [
    { type: 'action', icon: '🤸', text: 'Everyone stand up and do 5 jumping jacks together!', reward: { everyone: 3 }, wonder: 6 },
    { type: 'action', icon: '😂', text: 'Tell a joke! If anyone laughs (even a tiny giggle), you win.', reward: { self: 6 } },
    { type: 'action', icon: '🙌', text: 'High five the player next to you (or wave at the screen) and say one nice thing about them.', reward: { everyone: 2 }, wonder: 6 },
    { type: 'action', icon: '🐠', text: 'Name 5 animals that live in the ocean before time runs out!', timer: 15, reward: { self: 6 } },
    { type: 'action', icon: '🎵', text: 'Hum a song. Can someone guess it?', timer: 30, reward: { everyone: 3 } },
    { type: 'action', icon: '🦩', text: 'Stand on one foot like a flamingo for 10 seconds!', timer: 10, reward: { self: 5 } },
    { type: 'action', icon: '🤪', text: 'Everyone make their silliest face at the same time! 3... 2... 1...', reward: { everyone: 3 }, wonder: 6 },
    { type: 'action', icon: '🔤', text: 'Spell the word ISLAND backwards out loud.', timer: 10, reward: { self: 5 } },
    { type: 'action', icon: '🍎', text: 'Name 4 fruits that are red or yellow!', timer: 15, reward: { self: 5 } },
    { type: 'action', icon: '🤗', text: 'Group hug! (Online? Everyone hug yourselves!)', reward: { everyone: 3 }, wonder: 8 },
    { type: 'action', icon: '🦁', text: 'Do your best animal sound. Everyone else guesses the animal!', reward: { self: 4, everyone: 1 } },
    { type: 'action', icon: '🧠', text: 'Count backwards from 20 to 1 as fast as you can!', timer: 12, reward: { self: 6 } },
    { type: 'action', icon: '🏴‍☠️', text: 'Talk like a pirate until your next turn! Arrr!', reward: { self: 5 } },
    { type: 'action', icon: '🎤', text: 'Sing "Happy Birthday" to the island in your silliest voice!', reward: { everyone: 2 }, wonder: 6 },
    { type: 'action', icon: '🪞', text: 'Copy cat! Everyone copies the moves of the player whose turn it is for 10 seconds.', timer: 10, reward: { everyone: 3 } },
    { type: 'action', icon: '🌈', text: 'Name something for every color of the rainbow!', timer: 25, reward: { self: 7 } },

    { type: 'quiz', icon: '🔢', q: 'What is 7 × 8?', choices: ['54', '56', '63', '48'], answer: 1, reward: 6 },
    { type: 'quiz', icon: '🌍', q: 'Which is the largest ocean on Earth?', choices: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], answer: 2, reward: 6 },
    { type: 'quiz', icon: '🕷️', q: 'How many legs does a spider have?', choices: ['6', '8', '10', '12'], answer: 1, reward: 5 },
    { type: 'quiz', icon: '🪐', q: 'Which planet is famous for its rings?', choices: ['Mars', 'Venus', 'Saturn', 'Mercury'], answer: 2, reward: 5 },
    { type: 'quiz', icon: '🦒', q: 'Which animal is the tallest in the world?', choices: ['Elephant', 'Giraffe', 'Horse', 'Camel'], answer: 1, reward: 5 },
    { type: 'quiz', icon: '➗', q: 'What is 144 ÷ 12?', choices: ['11', '12', '14', '13'], answer: 1, reward: 7 },
    { type: 'quiz', icon: '🌋', q: 'What comes out of an erupting volcano?', choices: ['Lava', 'Snow', 'Juice', 'Sand'], answer: 0, reward: 4 },
    { type: 'quiz', icon: '🐧', q: 'Where do most penguins live?', choices: ['North Pole', 'Desert', 'Southern Hemisphere', 'Jungle'], answer: 2, reward: 6 },
    { type: 'quiz', icon: '🌈', q: 'How many colors are in a rainbow?', choices: ['5', '6', '7', '8'], answer: 2, reward: 5 },
    { type: 'quiz', icon: '🦴', q: 'What do we call a scientist who studies dinosaurs?', choices: ['Astronaut', 'Paleontologist', 'Chef', 'Botanist'], answer: 1, reward: 7 },
    { type: 'quiz', icon: '🔢', q: 'What is 25 + 37?', choices: ['52', '62', '61', '72'], answer: 1, reward: 5 },
    { type: 'quiz', icon: '☀️', q: 'What is the closest star to Earth?', choices: ['The Moon', 'The North Star', 'The Sun', 'Mars'], answer: 2, reward: 5 },
    { type: 'quiz', icon: '🐝', q: 'What do bees make?', choices: ['Milk', 'Honey', 'Silk', 'Butter'], answer: 1, reward: 4 },
    { type: 'quiz', icon: '📐', q: 'How many sides does a hexagon have?', choices: ['5', '6', '7', '8'], answer: 1, reward: 6 },
    { type: 'quiz', icon: '🐙', q: 'How many arms does an octopus have?', choices: ['6', '8', '10', '4'], answer: 1, reward: 5 },
    { type: 'quiz', icon: '❄️', q: 'At what temperature does water freeze (Celsius)?', choices: ['0°', '10°', '32°', '100°'], answer: 0, reward: 6 },
    { type: 'quiz', icon: '🔢', q: 'What is 9 × 6?', choices: ['54', '56', '45', '63'], answer: 0, reward: 6 },
    { type: 'quiz', icon: '🌳', q: 'What do plants need from the sun to make food?', choices: ['Sound', 'Light', 'Wind', 'Rocks'], answer: 1, reward: 4 },
    { type: 'quiz', icon: '🦈', q: 'Is a shark a fish or a mammal?', choices: ['Fish', 'Mammal', 'Reptile', 'Bird'], answer: 0, reward: 5 },
    { type: 'quiz', icon: '🗓️', q: 'How many days are in a leap year?', choices: ['364', '365', '366', '360'], answer: 2, reward: 6 },
    { type: 'quiz', icon: '🔢', q: 'What is half of 90?', choices: ['40', '45', '50', '35'], answer: 1, reward: 5 },
    { type: 'quiz', icon: '🌙', q: 'Who was the first person to walk on the Moon?', choices: ['Neil Armstrong', 'Buzz Lightyear', 'Albert Einstein', 'Isaac Newton'], answer: 0, reward: 6 },
    { type: 'quiz', icon: '🐫', q: 'What does a camel store in its hump?', choices: ['Water', 'Fat', 'Sand', 'Milk'], answer: 1, reward: 7 },
    { type: 'quiz', icon: '🎹', q: 'How many keys does a normal piano have?', choices: ['52', '66', '88', '100'], answer: 2, reward: 7 },
  ],

  /*
   * ------------------------------------------------------------------ BONUS STARS
   * At the end, 2 of these are picked at random and given to whoever has the most of `stat`.
   * stats you can use: mgCoins mgWins steps kindness itemsUsed itemsBought duelWins lucky challenges
   */
  bonusStars: [
    { id: 'minigame', icon: '🎮', name: 'Mini-Game Star', desc: 'Won the most mini-game coins', stat: 'mgCoins' },
    { id: 'explorer', icon: '👣', name: 'Explorer Star',  desc: 'Walked the most steps',       stat: 'steps' },
    { id: 'kind',     icon: '💖', name: 'Kind Heart Star', desc: 'Shared and donated the most', stat: 'kindness' },
    { id: 'items',    icon: '🎒', name: 'Gadget Star',    desc: 'Used the most items',         stat: 'itemsUsed' },
    { id: 'brain',    icon: '🧠', name: 'Brainy Star',    desc: 'Did the most challenges',     stat: 'challenges' },
  ],

  // ------------------------------------------------------------------ AWARDS (results screen, everybody gets one)
  awards: [
    { icon: '🎮', title: 'Mini-Game Master', desc: 'Won the most mini-games',       stat: 'mgWins' },
    { icon: '💖', title: 'Kindest Heart',    desc: 'Gave the most to friends & team', stat: 'kindness' },
    { icon: '⚔️', title: 'Duel Hero',        desc: 'Won the most friendly duels',    stat: 'duelWins' },
    { icon: '🛍️', title: 'Super Shopper',    desc: 'Bought the most items',          stat: 'itemsBought' },
    { icon: '🧠', title: 'Challenge Champ',  desc: 'Did the most family challenges', stat: 'challenges' },
    { icon: '🍀', title: 'Lucky Duck',       desc: 'Landed on the most lucky spaces', stat: 'lucky' },
    { icon: '👣', title: 'Island Explorer',  desc: 'Walked the most steps',          stat: 'steps' },
    { icon: '🪙', title: 'Coin Collector',   desc: 'Ended with the most coins',      stat: 'coins' },
  ],

  /*
   * ------------------------------------------------------------------ ISLAND PASSPORT (saved forever per name)
   * Stamps are earned once and kept. `check(g, life)`:
   *   g    = this game's stats for the player: { stars, coins, mgWins, mgCoins, duelWins, steps, kindness,
   *          itemsUsed, itemsBought, lucky, challenges, quizRight, areas (number visited), champion (bool),
   *          bosses: ['kraken', ...], wonders (built together), minigames: ['parrot-panic', ...] }
   *   life = lifetime totals after this game: { games, wins, stars, mgWins, quizRight, coins, minigamesPlayed: {id: n} }
   */
  stamps: [
    { id: 'welcome',  icon: '⛵', name: 'Welcome Aboard',   desc: 'Play your first game',         check: (g, l) => l.games >= 1 },
    { id: 'star',     icon: '⭐', name: 'Star Catcher',     desc: 'Get a Star',                   check: g => g.stars >= 1 },
    { id: 'stars3',   icon: '🌟', name: 'Star Shower',      desc: 'Get 3 Stars in one game',      check: g => g.stars >= 3 },
    { id: 'champ',    icon: '🏆', name: 'Treasure Champion', desc: 'Win a game',                  check: g => g.champion },
    { id: 'mgwin',    icon: '🎮', name: 'Game On!',         desc: 'Win a mini-game',              check: g => g.mgWins >= 1 },
    { id: 'mg10',     icon: '🕹️', name: 'Mini-Game Legend', desc: 'Win 10 mini-games (all time)', check: (g, l) => l.mgWins >= 10 },
    { id: 'kraken',   icon: '🐙', name: 'Kraken Tickler',   desc: 'Cheer up the Grumpy Kraken',   check: g => g.bosses.includes('kraken') },
    { id: 'dragon',   icon: '🐉', name: 'Dragon Whisperer', desc: 'Sing the Dragon to sleep',     check: g => g.bosses.includes('dragon') },
    { id: 'storm',    icon: '🌈', name: 'Storm Chaser',     desc: 'Escape the Storm Cloud',       check: g => g.bosses.includes('storm') },
    { id: 'duel',     icon: '⚔️', name: 'Friendly Fencer',  desc: 'Win a duel',                   check: g => g.duelWins >= 1 },
    { id: 'shopper',  icon: '🛍️', name: 'Shopaholic',       desc: 'Buy 3 items in one game',      check: g => g.itemsBought >= 3 },
    { id: 'explorer', icon: '🗺️', name: 'Island Explorer',  desc: 'Visit 5 areas in one game',    check: g => g.areas >= 5 },
    { id: 'lagoon',   icon: '🧜', name: 'Secret Finder',    desc: 'Walk a secret path (Low Tide, Big Freeze…)', check: g => g.lagoon },
    { id: 'quiz5',    icon: '🎓', name: 'Quiz Whiz',        desc: 'Answer 5 quizzes right (all time)', check: (g, l) => l.quizRight >= 5 },
    { id: 'wonder',   icon: '🏯', name: 'Wonder Builder',   desc: 'Build a family Wonder together', check: g => g.wonders >= 1 },
    { id: 'kind',     icon: '💖', name: 'Big Heart',        desc: 'Share or donate 10 coins in one game', check: g => g.kindness >= 10 },
    { id: 'rich',     icon: '💰', name: 'Treasure Hoard',   desc: 'Finish with 40+ coins',        check: g => g.coins >= 40 },
    { id: 'games5',   icon: '📅', name: 'Island Regular',   desc: 'Play 5 games',                 check: (g, l) => l.games >= 5 },
    { id: 'games10',  icon: '🏝️', name: 'Island Legend',    desc: 'Play 10 games',                check: (g, l) => l.games >= 10 },
    { id: 'allgames', icon: '🎪', name: 'Tried Them All',   desc: 'Play every mini-game at least once', check: (g, l) => window.MiniGames && MiniGames.list.every(m => l.minigamesPlayed[m.id]) },
    // one stamp per island (g.map = the island of the finished game), and one for visiting them all
    { id: 'map-wonder', icon: '🏝️', name: 'Wonder Island',   desc: 'Finish a game on Wonder Island',   check: g => g.map === 'wonder' },
    { id: 'map-frost',  icon: '❄️', name: 'Frostfall Isles', desc: 'Finish a game on Frostfall Isles', check: g => g.map === 'frost' },
    { id: 'map-candy',  icon: '🍭', name: 'Sugarloaf Reef',  desc: 'Finish a game on Sugarloaf Reef',  check: g => g.map === 'candy' },
    { id: 'map-cove',   icon: '🏮', name: 'Lantern Cove',    desc: 'Finish a game on Lantern Cove',    check: g => g.map === 'cove' },
    { id: 'traveller',  icon: '🧭', name: 'World Traveller', desc: 'Play on every island',             check: (g, l) => window.IslandMaps && IslandMaps.list.every(m => (l.mapsPlayed || {})[m.id]) },
  ],

  /*
   * ------------------------------------------------------------------ ISLAND BUDDIES (computer players)
   * Friendly CPU players that fill empty seats (pick how many on the start screen).
   * They only live on the host computer, never get Passport stamps, and always show a 🤖 badge.
   * `says` = little lines they show while thinking. Add a buddy by copying a line.
   */
  buddies: [
    { name: 'Shelly', avatar: '🐢', hat: '🌺', says: ['Slow and steady!', 'Hmm, let me think…', 'Shell yeah!'] },
    { name: 'Coco',   avatar: '🦜', hat: '🎀', says: ['Squawk! My turn!', 'Ooh, shiny!', 'Polly wants a Star!'] },
    { name: 'Mango',  avatar: '🐒', hat: '🧢', says: ['Banana power!', 'Ooh ooh, ah ah!', 'Wheee!'] },
    { name: 'Bubbles', avatar: '🐬', hat: '⭐', says: ['Splash!', 'Eee-eee! Let\'s go!', 'Swimming along…'] },
    { name: 'Sandy',  avatar: '🦀', hat: '👒', says: ['Pinch pinch!', 'Sideways is the best way!', 'Clickety-clack!'] },
  ],

  // Token hats you unlock with stamps (null = everybody has it). Pick one in the 📔 Passport.
  hats: [
    { icon: '',   name: 'No hat',       stamp: null },
    { icon: '🧢', name: 'Cap',          stamp: null },
    { icon: '👒', name: 'Sun Hat',      stamp: 'welcome' },
    { icon: '⭐', name: 'Star Clip',    stamp: 'star' },
    { icon: '🎀', name: 'Bow',          stamp: 'mgwin' },
    { icon: '🎩', name: 'Top Hat',      stamp: 'shopper' },
    { icon: '🌸', name: 'Flower',       stamp: 'kind' },
    { icon: '🦜', name: 'Parrot Pal',   stamp: 'explorer' },
    { icon: '🐙', name: 'Kraken Hat',   stamp: 'kraken' },
    { icon: '🔥', name: 'Dragon Flame', stamp: 'dragon' },
    { icon: '🌈', name: 'Rainbow',      stamp: 'storm' },
    { icon: '🎓', name: 'Grad Cap',     stamp: 'quiz5' },
    { icon: '👑', name: 'Crown',        stamp: 'champ' },
    { icon: '🪐', name: 'Space Ring',   stamp: 'stars3' },
    { icon: '❄️', name: 'Snowflake',    stamp: 'map-frost' },
    { icon: '🍭', name: 'Lollipop',     stamp: 'map-candy' },
    { icon: '🏴‍☠️', name: 'Pirate Flag',  stamp: 'map-cove' },
    { icon: '🧭', name: 'Explorer Compass', stamp: 'traveller' },
  ],
};
