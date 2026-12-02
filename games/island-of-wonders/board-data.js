/*
 * ISLAND OF WONDERS — all the content lives here so it's easy to change!
 *
 * Edit prices, names, emojis, add surprise cards, challenges, quiz questions...
 * The board must have exactly 28 spaces (7 per side, corners at 0, 7, 14, 21).
 */
window.BOARD_DATA = {

  settings: {
    startCoins: 1500,
    passStart: 200,          // coins for passing Sunny Harbor
    landOnStartBonus: 100,   // extra if you land exactly on it
    rentBase: 0.10,          // visit fee = price × rentBase × levelMult
    levelMult: [1, 3, 6, 10],// fee multiplier for level 0..3
    setBonus: 1.5,           // fee multiplier when the owner has the whole color set
    upgradeCost: 0.5,        // upgrade costs price × upgradeCost
    wonderMatch: 2,          // the island bank multiplies team donations by this
    wonderGoalPerPlayer: 175,// goal = this × number of players
    wonderReward: 200,       // everyone gets this when a Wonder is finished
    helpingHand: 200,        // fairy gift when someone runs out of coins
    trollToll: 60,
    trollJokeToll: 20,
    picnicGift: 25,
    roundOptions: [{ label: 'Quick', rounds: 8 }, { label: 'Normal', rounds: 12 }, { label: 'Long', rounds: 18 }],
  },

  levels: [
    { icon: '',   name: 'Camp' },
    { icon: '🏠', name: 'Cottage' },
    { icon: '🏡', name: 'Big House' },
    { icon: '🏰', name: 'Castle' },
  ],

  groups: {
    beach:  { name: 'Sunny Beach',   color: '#ffd166' },
    jungle: { name: 'Jungle',        color: '#52c46b' },
    candy:  { name: 'Candy Land',    color: '#ff8fc7' },
    dino:   { name: 'Dino Valley',   color: '#ff8a3d' },
    magic:  { name: 'Magic Woods',   color: '#b07cff' },
    pirate: { name: 'Pirate Bay',    color: '#3fa7ff' },
    sky:    { name: 'Sky Kingdom',   color: '#5fd6e8' },
    royal:  { name: 'Dragon Peaks',  color: '#ff5d73' },
  },

  // type: start | prop | surprise | challenge | wonder | troll | picnic | well | rocket
  spaces: [
    { type: 'start',     name: 'Sunny Harbor',      icon: '⛵' },
    { type: 'prop',      name: 'Seashell Shack',    icon: '🐚', group: 'beach',  price: 60 },
    { type: 'surprise',  name: 'Surprise!',         icon: '🎁' },
    { type: 'prop',      name: 'Sandcastle Fort',   icon: '🏖️', group: 'beach',  price: 80 },
    { type: 'wonder',    name: 'Wonder Workshop',   icon: '🛠️' },
    { type: 'prop',      name: 'Banana Grove',      icon: '🍌', group: 'jungle', price: 100 },
    { type: 'prop',      name: 'Monkey Treehouse',  icon: '🐒', group: 'jungle', price: 120 },

    { type: 'picnic',    name: 'Picnic Meadow',     icon: '🧺' },
    { type: 'prop',      name: 'Cotton Candy Cart', icon: '🍭', group: 'candy',  price: 140 },
    { type: 'challenge', name: 'Family Challenge',  icon: '🎯' },
    { type: 'prop',      name: 'Chocolate River',   icon: '🍫', group: 'candy',  price: 150 },
    { type: 'troll',     name: 'Grumpy Troll Bridge', icon: '🧌' },
    { type: 'prop',      name: 'Dino Nest',         icon: '🦕', group: 'dino',   price: 170 },
    { type: 'prop',      name: 'Volcano Hot Springs', icon: '🌋', group: 'dino', price: 180 },

    { type: 'well',      name: 'Wishing Well',      icon: '⛲' },
    { type: 'prop',      name: 'Fairy Forest',      icon: '🧚', group: 'magic',  price: 200 },
    { type: 'surprise',  name: 'Surprise!',         icon: '🎁' },
    { type: 'prop',      name: 'Unicorn Meadow',    icon: '🦄', group: 'magic',  price: 210 },
    { type: 'wonder',    name: 'Wonder Workshop',   icon: '🛠️' },
    { type: 'prop',      name: 'Pirate Cove',       icon: '🏴‍☠️', group: 'pirate', price: 230 },
    { type: 'prop',      name: 'Treasure Cave',     icon: '💎', group: 'pirate', price: 240 },

    { type: 'rocket',    name: 'Rocket Launch',     icon: '🚀' },
    { type: 'prop',      name: 'Cloud Castle',      icon: '☁️', group: 'sky',    price: 260 },
    { type: 'challenge', name: 'Family Challenge',  icon: '🎯' },
    { type: 'prop',      name: 'Star Observatory',  icon: '🔭', group: 'sky',    price: 270 },
    { type: 'surprise',  name: 'Surprise!',         icon: '🎁' },
    { type: 'prop',      name: 'Dragon Mountain',   icon: '🐉', group: 'royal',  price: 300 },
    { type: 'prop',      name: 'Crystal Palace',    icon: '👑', group: 'royal',  price: 320 },
  ],

  // Team goals. Build them one after another by donating at Wonder Workshops.
  wonders: [
    { name: 'Rainbow Bridge',       icon: '🌈' },
    { name: 'Starlight Lighthouse', icon: '🗼' },
    { name: 'Castle in the Sky',    icon: '🏯' },
    { name: 'Giant Ferris Wheel',   icon: '🎡' },
    { name: 'Dragon Playground',    icon: '🐲' },
  ],

  /*
   * Surprise cards. effect types:
   *   coins {amount}          get (or lose if negative → goes to Wishing Well)
   *   move {steps}            move forward (negative = back)
   *   goto {target}           go to a space index (collects Start bonus if passing)
   *   everyone {amount}       every player gets coins
   *   collectFromEach {amount} every other player gives you coins
   *   wonder {amount}         the bank adds to the team Wonder
   *   shield                  your next visit fee is free
   *   freeUpgrade             one of your places upgrades for free
   *   shareWithLowest {amount} give coins to the player with the fewest coins
   */
  surprises: [
    { icon: '🗺️', text: 'You found an old treasure map! It leads to a chest of gold.', effect: 'coins', amount: 120 },
    { icon: '🐋', text: 'A friendly whale gives you a ride! Swim forward 3 spaces.', effect: 'move', steps: 3 },
    { icon: '🐦', text: 'A cheeky seagull stole your sandwich! Drop 30 coins in the Wishing Well.', effect: 'coins', amount: -30 },
    { icon: '🎉', text: 'Island Parade! Everyone dances and gets 40 coins.', effect: 'everyone', amount: 40 },
    { icon: '🥾', text: 'Rocket boots! Blast off to the Rocket Launch.', effect: 'goto', target: 21 },
    { icon: '🎂', text: "It's your un-birthday! Every player gives you 15 coins.", effect: 'collectFromEach', amount: 15 },
    { icon: '🌈', text: 'A rainbow fairy sprinkles magic on the Wonder! +150 team progress.', effect: 'wonder', amount: 150 },
    { icon: '🍀', text: 'Lucky clover! Your next visit fee is FREE.', effect: 'shield' },
    { icon: '🔨', text: 'Helpful beavers! One of your places gets a free upgrade.', effect: 'freeUpgrade' },
    { icon: '🍪', text: 'Share the snacks! Give 40 coins to the player with the fewest coins.', effect: 'shareWithLowest', amount: 40 },
    { icon: '🤧', text: 'Achoo! A big sneeze blows you back 2 spaces.', effect: 'move', steps: -2 },
    { icon: '⛵', text: 'Smooth sailing! Sail home to Sunny Harbor.', effect: 'goto', target: 0 },
    { icon: '🦀', text: 'A crab pinched your toe! Buy a bandage for 20 coins.', effect: 'coins', amount: -20 },
    { icon: '🐬', text: 'Dolphins found a pearl for you! +80 coins.', effect: 'coins', amount: 80 },
    { icon: '🎈', text: 'Balloon ride! Float forward 5 spaces.', effect: 'move', steps: 5 },
    { icon: '⛲', text: 'You hear the Wishing Well calling... go there now!', effect: 'goto', target: 14 },
    { icon: '🧁', text: 'Bake sale for the Wonder! The bank adds 100 to team progress.', effect: 'wonder', amount: 100 },
    { icon: '🎁', text: 'Mystery present! It was... 60 coins!', effect: 'coins', amount: 60 },
  ],

  /*
   * Family challenges.
   *   action: do it together for real, then press "We did it!" (honor system)
   *           reward: { self, everyone } coins, wonder: team progress, timer: seconds (optional)
   *   quiz:   multiple choice. reward = coins for a correct answer
   */
  challenges: [
    { type: 'action', icon: '🤸', text: 'Everyone stand up and do 5 jumping jacks together!', reward: { everyone: 30 }, wonder: 50 },
    { type: 'action', icon: '😂', text: 'Tell a joke! If anyone laughs (even a tiny giggle), you win.', reward: { self: 80 } },
    { type: 'action', icon: '🙌', text: 'Give the player next to you a high five and say one nice thing about them.', reward: { everyone: 25 }, wonder: 50 },
    { type: 'action', icon: '🐠', text: 'Name 5 animals that live in the ocean before time runs out!', timer: 15, reward: { self: 70 } },
    { type: 'action', icon: '🎵', text: 'Hum a song. Can someone guess it?', timer: 30, reward: { everyone: 30 } },
    { type: 'action', icon: '🦩', text: 'Stand on one foot like a flamingo for 10 seconds!', timer: 10, reward: { self: 60 } },
    { type: 'action', icon: '🎨', text: 'Everyone make their silliest face at the same time! 3... 2... 1...', reward: { everyone: 30 }, wonder: 50 },
    { type: 'action', icon: '🔤', text: 'Spell the word ISLAND backwards out loud.', timer: 10, reward: { self: 60 } },
    { type: 'action', icon: '🍎', text: 'Name 4 fruits that are red or yellow!', timer: 15, reward: { self: 60 } },
    { type: 'action', icon: '🤗', text: 'Group hug! Everyone squeeze in!', reward: { everyone: 40 }, wonder: 60 },
    { type: 'action', icon: '🦁', text: 'Do your best animal sound. Everyone else guesses the animal!', reward: { self: 50, everyone: 10 } },
    { type: 'action', icon: '🧠', text: 'Count backwards from 20 to 1 as fast as you can!', timer: 12, reward: { self: 70 } },

    { type: 'quiz', icon: '🔢', q: 'What is 7 × 8?', choices: ['54', '56', '63', '48'], answer: 1, reward: 80 },
    { type: 'quiz', icon: '🌍', q: 'Which is the largest ocean on Earth?', choices: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], answer: 2, reward: 80 },
    { type: 'quiz', icon: '🕷️', q: 'How many legs does a spider have?', choices: ['6', '8', '10', '12'], answer: 1, reward: 70 },
    { type: 'quiz', icon: '🪐', q: 'Which planet is famous for its rings?', choices: ['Mars', 'Venus', 'Saturn', 'Mercury'], answer: 2, reward: 70 },
    { type: 'quiz', icon: '🦒', q: 'Which animal is the tallest in the world?', choices: ['Elephant', 'Giraffe', 'Horse', 'Camel'], answer: 1, reward: 70 },
    { type: 'quiz', icon: '➗', q: 'What is 144 ÷ 12?', choices: ['11', '12', '14', '13'], answer: 1, reward: 90 },
    { type: 'quiz', icon: '🌋', q: 'What comes out of an erupting volcano?', choices: ['Lava', 'Snow', 'Juice', 'Sand'], answer: 0, reward: 60 },
    { type: 'quiz', icon: '🐧', q: 'Where do most penguins live?', choices: ['North Pole', 'Desert', 'Southern Hemisphere', 'Jungle'], answer: 2, reward: 80 },
    { type: 'quiz', icon: '🌈', q: 'How many colors are in a rainbow?', choices: ['5', '6', '7', '8'], answer: 2, reward: 70 },
    { type: 'quiz', icon: '🦴', q: 'What do we call a scientist who studies dinosaurs?', choices: ['Astronaut', 'Paleontologist', 'Chef', 'Botanist'], answer: 1, reward: 90 },
    { type: 'quiz', icon: '🔢', q: 'What is 25 + 37?', choices: ['52', '62', '61', '72'], answer: 1, reward: 70 },
    { type: 'quiz', icon: '☀️', q: 'What is the closest star to Earth?', choices: ['The Moon', 'The North Star', 'The Sun', 'Mars'], answer: 2, reward: 70 },
    { type: 'quiz', icon: '🐝', q: 'What do bees make?', choices: ['Milk', 'Honey', 'Silk', 'Butter'], answer: 1, reward: 60 },
    { type: 'quiz', icon: '📐', q: 'How many sides does a hexagon have?', choices: ['5', '6', '7', '8'], answer: 1, reward: 80 },
    { type: 'quiz', icon: '🐙', q: 'How many arms does an octopus have?', choices: ['6', '8', '10', '4'], answer: 1, reward: 70 },
    { type: 'quiz', icon: '❄️', q: 'At what temperature does water freeze (Celsius)?', choices: ['0°', '10°', '32°', '100°'], answer: 0, reward: 80 },
    { type: 'quiz', icon: '🔢', q: 'What is 9 × 6?', choices: ['54', '56', '45', '63'], answer: 0, reward: 80 },
    { type: 'quiz', icon: '🌳', q: 'What do plants need from the sun to make food?', choices: ['Sound', 'Light', 'Wind', 'Rocks'], answer: 1, reward: 60 },
  ],
};
