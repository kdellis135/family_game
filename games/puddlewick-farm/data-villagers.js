/*
 * PUDDLEWICK FARM: the villagers of Puddlewick.
 *
 * ➕ HOW TO ADD A VILLAGER
 *   Copy one block below and change it:
 *   id         unique, lowercase
 *   face       emoji used as their head      shirt / pants: clothes colours
 *   birthday   { season: 0-3, day: 1-14 }  (gifts count double on their birthday!)
 *   loves / likes / dislikes   item ids. Anything else is "nice". You can also use 'cat:fish' or 'kind:flower'.
 *   schedule   where they go. Each line is [hour, area, x, y] and they walk there at that hour.
 *              Add 'in' as a 5th value to go inside (they disappear until the next line).
 *              Optional extra schedules: rain, Sat, Sun (weekday names), spring/summer/fall/winter.
 *   lines      things they say. {name} becomes the farmer's name, {farm} the farm name.
 *              low = 0-1 hearts, mid = 2-4 hearts, high = 5+ hearts. Season lines are mixed in too.
 *   gift       what they say for a loved / liked / nice / disliked gift
 *   events     little heart scenes: when hearts reach `hearts`, they play once and give `gift`.
 *
 * ➕ HOW TO ADD DIALOG: just add another string to any list.
 */
window.PF = window.PF || {};

PF.VILLAGERS = [
  {
    id: 'hazel', name: 'Hazel', title: 'Gardener at Sprout & Spade', face: '👩🏽‍🦱', shirt: '#5fbf6a', pants: '#8a6a4a',
    birthday: { season: 0, day: 5 },
    loves: ['tulip', 'sunflower', 'strawberry', 'snowdrop', 'honey'],
    likes: ['kind:flower', 'daffodil', 'sweetpea', 'lettuce', 'carrot', 'salad'],
    dislikes: ['goo', 'boot', 'coal'],
    schedule: {
      default: [[6, 'town', 5.5, 26.6, 'in'], [7.5, 'town', 6.5, 7.7], [18, 'town', 17.5, 13.5], [20, 'town', 5.5, 26.6, 'in']],
      rain:    [[6, 'town', 5.5, 26.6, 'in'], [7.5, 'town', 6.5, 7.7], [17, 'town', 5.5, 26.6, 'in']],
      Sun:     [[6, 'town', 5.5, 26.6, 'in'], [9, 'forest', 9.5, 21.5], [14, 'town', 6.5, 7.7], [19, 'town', 5.5, 26.6, 'in']],
    },
    lines: {
      low: ['Hi there! I\'m Hazel. Seeds are my favorite thing in the whole world! 🌱',
            'Water your crops every day and they\'ll grow big and happy.',
            'Psst! Rainy days water your crops for you. Free help from the sky! 🌧️',
            'Each season has different seeds. Come see what\'s new!'],
      mid: ['Your farm looks lovelier every day, {name}!',
            'I talk to my plants. They are VERY good listeners. 🌷',
            'Did you know sprinklers water crops every morning? So handy!',
            'Flowers make me smile. Do you have a favorite flower?'],
      high: ['{name}! My favorite farmer! 💚',
             'I saved the best seeds for your family. Shh, don\'t tell!',
             'When I was little, I grew one giant carrot. It was as big as my arm!'],
      spring: ['Spring! Everything is waking up! 🌸', 'Strawberries take a while, but they keep growing back!'],
      summer: ['It\'s so warm! The sunflowers are taller than me! 🌻'],
      fall: ['Pumpkin season! 🎃 They take long to grow, but they\'re worth a lot.'],
      winter: ['Even in winter, some tough little plants grow. Try Snow Garlic! ❄️'],
      rain: ['I love the sound of rain on the shop roof.'],
    },
    gift: { love: 'Oh my goodness! I LOVE this! 💖', like: 'How nice! Thank you! 😊', nice: 'Aww, thank you!', dislike: 'Oh... um, thank you anyway! 😅' },
    events: [
      { hearts: 2, lines: ['Hazel is watering a tiny pot of flowers.', 'Hazel: This is my secret garden! It\'s just one pot... 🪴', 'Hazel: Here, take some Grow Powder. It makes crops grow faster!'], gift: [['fertilizer', 10]] },
      { hearts: 4, lines: ['Hazel is dancing between the flower beds!', 'Hazel: Oh! You saw that? 😳 Flowers grow better when you dance. Everybody knows that!', 'Hazel: You know what? You can have my sun hat. It brings good harvests!'], gift: [['hat_straw', 1]] },
      { hearts: 6, lines: ['Hazel hands you a glowing little seed.', 'Hazel: My grandma gave me this. It\'s a Glowmelon seed!', 'Hazel: I want your family to have it. Grow something magical! ✨'], gift: [['glowmelon_seed', 2]] },
    ],
  },
  {
    id: 'bram', name: 'Bram', title: 'Blacksmith at Anvil & Ember', face: '🧔🏻', shirt: '#7b6f8f', pants: '#4a4a5a',
    birthday: { season: 2, day: 9 },
    loves: ['ruby', 'gold_ore', 'pie', 'diamond', 'pancakes'],
    likes: ['cat:gem', 'iron_ore', 'copper_ore', 'coal', 'bread', 'potato'],
    dislikes: ['tulip', 'goo'],
    schedule: {
      default: [[6, 'town', 12.5, 26.6, 'in'], [8, 'town', 14.5, 7.7], [17.5, 'town', 24.5, 18.5], [20, 'town', 12.5, 26.6, 'in']],
      Sun:     [[6, 'town', 12.5, 26.6, 'in'], [10, 'beach', 12.5, 8.5], [16, 'town', 24.5, 18.5], [20, 'town', 12.5, 26.6, 'in']],
      rain:    [[6, 'town', 12.5, 26.6, 'in'], [8, 'town', 14.5, 7.7], [18, 'town', 12.5, 26.6, 'in']],
    },
    lines: {
      low: ['Hmm? Oh, hello. I\'m Bram. I fix tools. ⚒️',
            'Bring me ore from the mine and I can make your tools stronger.',
            'A copper tool can break big boulders and logs.',
            'The mine is in the forest, north of your farm.'],
      mid: ['The fire in my forge is like a big warm hug. 🔥',
            'Deeper in the mine, the rocks get shinier.',
            'Those slimes? Harmless. They just like to bounce.',
            'I make a very good pancake. Ask anyone.'],
      high: ['{name}! Come in, come in. Want to see the sparks? ✨',
             'You\'re the best miner in Puddlewick. Don\'t tell the slimes I said so.',
             'I made you something in my spare time... nah, just kidding. Or am I?'],
      fall: ['Fall is my favorite. Pumpkin pie, warm forge, cozy socks.'],
      winter: ['Cold outside, warm in here. Stay as long as you like.'],
      summer: ['Too hot for the forge today. Phew!'],
    },
    gift: { love: 'Whoa. This is... amazing. Thank you, friend. 🧡', like: 'Nice! I like this.', nice: 'Thanks. Very kind.', dislike: 'Hmm. Not really my thing. But thanks!' },
    events: [
      { hearts: 2, lines: ['Bram is hammering a tiny horseshoe.', 'Bram: It\'s for a mouse. Don\'t laugh. Mice need shoes too. 🐭', 'Bram: Here. Some ore for your next upgrade.'], gift: [['copper_ore', 10]] },
      { hearts: 4, lines: ['Bram shows you an old map of the mine.', 'Bram: There are treasure chests deep down. On floors 10, 20 and 30!', 'Bram: Take this coal and iron. You\'ll need strong tools.'], gift: [['iron_ore', 6], ['coal', 5]] },
      { hearts: 6, lines: ['Bram is quietly polishing a gleaming sprinkler.', 'Bram: I built this for your farm. It waters a big square!', 'Bram: Your family is like family to me now. 🧡'], gift: [['sprinkler2', 3]] },
    ],
  },
  {
    id: 'wren', name: 'Wren', title: 'Carpenter at Timber Top', face: '👩🏼', hat: '⛑️', shirt: '#e6b33c', pants: '#4f6f9f',
    birthday: { season: 1, day: 3 },
    loves: ['hardwood', 'pancakes', 'sweetpotato', 'cloth'],
    likes: ['wood', 'hazelnut', 'maple', 'corn', 'cookie', 'kind:fruit'],
    dislikes: ['boot', 'snowdrop'],
    schedule: {
      default: [[6, 'town', 34.5, 26.6, 'in'], [7.5, 'town', 32.5, 7.7], [17, 'forest', 8.5, 21.5], [20, 'town', 34.5, 26.6, 'in']],
      rain:    [[6, 'town', 34.5, 26.6, 'in'], [7.5, 'town', 32.5, 7.7], [17, 'town', 34.5, 26.6, 'in']],
      Sat:     [[6, 'town', 34.5, 26.6, 'in'], [9, 'farm', 18.5, 8.5], [12, 'town', 32.5, 7.7], [20, 'town', 34.5, 26.6, 'in']],
    },
    lines: {
      low: ['Hey hey! I\'m Wren! I build stuff! 🔨',
            'Want a coop for chickens? Or a barn? I can build it in a snap!',
            'Bring me wood and stone and I\'ll build your dream farm.',
            'Big logs need a copper axe. They give super strong hardwood!'],
      mid: ['I once built a treehouse with seven floors. SEVEN!',
            'Measure twice, cut once. That\'s the carpenter way.',
            'Your farmhouse could use a kitchen. Just saying! 🍳',
            'I love the smell of fresh wood in the morning.'],
      high: ['{name}! My favorite helper! Want to build something together?',
             'Someday I\'ll build a bridge to the moon. You can be my co-builder! 🌙',
             'You\'re a great team. I can tell from how your farm looks!'],
      fall: ['Leaves everywhere! I made a leaf pile. Want to jump in? 🍁'],
      winter: ['Snow on the roof means I built it strong. Hehe!'],
    },
    gift: { love: 'NO WAY! This is the best! 🤩', like: 'Ooh, cool! Thanks!', nice: 'Thanks, buddy!', dislike: 'Uhh... I\'ll find a use for it! 😬' },
    events: [
      { hearts: 2, lines: ['Wren is building a tiny bird house.', 'Wren: Birds need homes too! Want one? You can put it on your farm!'], gift: [['birdhouse', 1], ['wood', 30]] },
      { hearts: 4, lines: ['Wren is sitting on a stack of planks, drawing plans.', 'Wren: I\'m designing a bench for your farm. For resting after hard work!', 'Wren: Ta-da! Plus some hardwood for you.'], gift: [['bench', 1], ['hardwood', 5]] },
      { hearts: 6, lines: ['Wren gives you a big hug!', 'Wren: You know what? You\'re my best friend in Puddlewick.', 'Wren: I carved a statue of your family. It\'s a little lumpy... but it\'s made with love!'], gift: [['statue', 1]] },
    ],
  },
  {
    id: 'juniper', name: 'Juniper', title: 'Rancher at Meadow Ranch', face: '🧑🏾', hat: '🤠', shirt: '#d84f4f', pants: '#3f5a7a',
    birthday: { season: 3, day: 6 },
    loves: ['wool', 'cheese', 'carrot', 'cloth'],
    likes: ['cat:animal', 'lettuce', 'wheat', 'pumpkin', 'cocoa'],
    dislikes: ['goo', 'pepper'],
    schedule: {
      default: [[6, 'town', 40.5, 26.6, 'in'], [7.5, 'town', 39.5, 7.7], [15, 'farm', 30.5, 10.5], [17.5, 'town', 19.5, 18.5], [20, 'town', 40.5, 26.6, 'in']],
      rain:    [[6, 'town', 40.5, 26.6, 'in'], [7.5, 'town', 39.5, 7.7], [17, 'town', 40.5, 26.6, 'in']],
    },
    lines: {
      low: ['Howdy! I\'m Juniper. Animals are my best friends. 🐮',
            'Pet your animals every day. They\'ll love you and make more goodies!',
            'You need a coop for chickens and a barn for cows. Wren builds those.',
            'Chickens lay eggs every day. Cows give milk!'],
      mid: ['Did you name your animals? Names make them feel special.',
            'Sheep give wool every few days. Make it into cloth with a loom!',
            'I sometimes visit your farm to say hi to the animals. 🐑',
            'Happy animals = happy farmers.'],
      high: ['{name}, your animals talk about you. Well... they moo about you. 🐄',
             'You\'re a natural with animals. I\'m so proud!',
             'Want to know a secret? Pigs find truffles. They\'re worth a LOT.'],
      winter: ['Animals are cozy inside in winter. Still pet them though!'],
      spring: ['Baby animal season! Everything is so cute! 🐣'],
    },
    gift: { love: 'Oh wow, how thoughtful! Thank you so much! 💛', like: 'Aw, that\'s sweet!', nice: 'Thank ya kindly!', dislike: 'Oh, hmm. My cows might like it? 😅' },
    events: [
      { hearts: 2, lines: ['Juniper is brushing a fluffy sheep.', 'Juniper: This is Clover. Say hi, Clover!', 'Clover: Baaa! 🐑', 'Juniper: Here are some treats for your animals... I mean, for you!'], gift: [['cookie', 5]] },
      { hearts: 4, lines: ['Juniper is humming a song to the cows.', 'Juniper: Cows love music. Especially slow songs. 🎵', 'Juniper: Take my old hat! It brings luck with animals.'], gift: [['hat_cap', 1], ['cheese', 2]] },
      { hearts: 6, lines: ['Juniper looks at the sunset.', 'Juniper: I\'m glad your family came to Puddlewick.', 'Juniper: Here. A gnome for your farm. He watches over the animals at night. 🧙'], gift: [['gnome', 1], ['wool', 3]] },
    ],
  },
  {
    id: 'pip', name: 'Pip', title: 'Young fisher at Bait & Bobber', face: '👦🏻', hat: '🧢', shirt: '#3fa7ff', pants: '#f0c060',
    birthday: { season: 1, day: 11 },
    loves: ['koi', 'cookie', 'coral', 'babyshark', 'starfish'],
    likes: ['cat:fish', 'shell', 'watermelon', 'strawberry', 'cocoa'],
    dislikes: ['broccoli', 'onion'],
    schedule: {
      default: [[6, 'beach', 25.5, 7.8, 'in'], [7, 'beach', 18.5, 17.5], [12, 'beach', 25.5, 7.8], [15, 'forest', 19.5, 11.5], [18, 'town', 23.5, 18.5], [20, 'beach', 25.5, 7.8, 'in']],
      rain:    [[6, 'beach', 25.5, 7.8, 'in'], [8, 'beach', 18.5, 17.5], [13, 'beach', 25.5, 7.8], [19, 'beach', 25.5, 7.8, 'in']],
    },
    lines: {
      low: ['Hi! I\'m Pip! I\'m gonna be the best fisher EVER! 🎣',
            'When the ! pops up, press fast! Then hit the button when the fish is in the green!',
            'Different fish live in the pond, the river and the sea.',
            'Some fish only come out at night. Spooky!'],
      mid: ['I caught a fish THIS big yesterday! Okay, maybe this big. 🐟',
            'Wanna race to the end of the dock? Ready, go! ...You win.',
            'Rainy days are the best for catfish!',
            'My grandpa says there\'s an island past the broken bridge.'],
      high: ['{name}! Best friend! Let\'s go fishing together!',
             'I made you a friendship bracelet. It\'s made of seaweed. Don\'t eat it.',
             'When I grow up, I want a farm like yours!'],
      summer: ['Summer! Puffy the pufferfish comes out now! 🐡'],
      winter: ['The river is SO cold! Ice Pike love it though.'],
      rain: ['Rain is fish weather! Woo!'],
    },
    gift: { love: 'WHOA! THIS IS AWESOME! You\'re the best! 🤩', like: 'Cool! Thanks!', nice: 'Thanks!', dislike: 'Ew... I mean, thanks! 😝' },
    events: [
      { hearts: 2, lines: ['Pip is trying to catch a fish with his hands.', 'Pip: Almost... got it... SPLASH! 💦', 'Pip: Haha! Okay, the rod is easier. Here, take my lucky snacks!'], gift: [['cookie', 3], ['bread', 2]] },
      { hearts: 4, lines: ['Pip shows you a drawing.', 'Pip: It\'s you and me fishing on the moon! 🌙🎣', 'Pip: Grandpa says you should have this old hat. It\'s fancy!'], gift: [['hat_top', 1]] },
      { hearts: 6, lines: ['Pip is staring at the sea.', 'Pip: Do you think there are giant fish out there?', 'Pip: Let\'s find them together someday. Here, my lucky trophy!'], gift: [['trophy', 1]] },
    ],
  },
  {
    id: 'odette', name: 'Mayor Odette', title: 'Mayor of Puddlewick', face: '👵🏽', shirt: '#a66bff', pants: '#5a3f7a',
    birthday: { season: 2, day: 2 },
    loves: ['honey', 'jam', 'pie', 'pumpkin', 'pearl'],
    likes: ['kind:flower', 'cocoa', 'cheese', 'grapes', 'egg', 'soup'],
    dislikes: ['boot', 'pepper'],
    schedule: {
      default: [[6, 'town', 22.5, 7.8, 'in'], [8, 'town', 19.5, 12.5], [12, 'town', 26.5, 17.5], [15, 'town', 22.5, 9.5], [18, 'town', 22.5, 7.8, 'in']],
      rain:    [[6, 'town', 22.5, 7.8, 'in'], [10, 'town', 22.5, 9.5], [14, 'town', 22.5, 7.8, 'in']],
    },
    lines: {
      low: ['Welcome to Puddlewick, dear! I\'m Mayor Odette. 🏛️',
            'Check the quest board by the fountain. Neighbors need your help!',
            'Our town lanterns went dark long ago. Bring gifts to the Town Hall to light them again!',
            'Every season we have a festival. You won\'t want to miss it!'],
      mid: ['Puddlewick feels brighter since your family arrived.',
            'When all five lanterns shine, something wonderful happens. Oh, I won\'t spoil it!',
            'In my day, we walked to school uphill. Both ways! In the snow!',
            'Have you met everyone in town? Friends make life sweeter. 🍯'],
      high: ['{name}, you\'re a true Puddlewicker now! 💜',
             'I\'m so proud of your family. Truly.',
             'Between you and me, the best tea is honey tea.'],
      spring: ['The Blossom Egg Hunt is on day 10 of spring! 🥚'],
      summer: ['The Firefly Night is on day 10 of summer! ✨'],
      fall: ['The Lantern Leaf Fair is on day 10 of fall! 🍁'],
      winter: ['The Snowflake Social is on day 10 of winter! ❄️'],
    },
    gift: { love: 'Oh, how wonderful! You spoil me, dear! 💜', like: 'Lovely! Thank you, dear.', nice: 'How kind of you.', dislike: 'Oh my. Well, it\'s the thought that counts! 😊' },
    events: [
      { hearts: 2, lines: ['Mayor Odette is feeding the ducks in the canal.', 'Odette: Ducks are the true rulers of Puddlewick, you know. 🦆', 'Odette: Here, a little thank-you for helping the town.'], gift: [['honey', 2], ['cookie', 2]] },
      { hearts: 4, lines: ['Mayor Odette shows you an old photo.', 'Odette: This is the town when the lanterns were lit. So bright!', 'Odette: Thank you for helping bring the light back. Take this flower crown.'], gift: [['hat_flower', 1]] },
      { hearts: 6, lines: ['Mayor Odette pins a shiny badge on you.', 'Odette: By order of the Mayor, your family is Puddlewick\'s Family of the Year! 🏆', 'Odette: And a little money for the farm. Don\'t argue!'], gift: [['rainbowflag', 1]], money: 1000 },
    ],
  },
];

/* What the pet says when you pet it (random). */
PF.PET_LINES = ['wags happily! 💕', 'does a little spin! 🌀', 'gives you a big lick! 😆', 'purrs and wiggles! 💗', 'rolls over for belly rubs!'];
