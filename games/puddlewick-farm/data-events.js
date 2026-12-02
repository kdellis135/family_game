/*
 * PUDDLEWICK FARM: quests, lantern bundles and festivals.
 *
 * ➕ HOW TO ADD A STORY QUEST (the "What to do next" list, done in order)
 *   { id, icon, text, hint, goal, reward }
 *   goal is one of:
 *     { stat: 'harvested', n: 5 }   counts from when the quest starts. Stats: cleared tilled planted watered harvested
 *                                   shipped fished mined boop crafted cooked gifts requests days boughtSeeds petted
 *     { have: 'egg', n: 1 }         a farmer has this item
 *     { met: 4 }                    talked to this many different villagers
 *     { mine: 5 }                   reached this mine floor
 *     { tool: 1 }                   any tool upgraded to this level
 *     { built: 'coop' }             'coop' 'barn' 'greenhouse' 'house2' 'house3'
 *     { animals: 1 }                own this many animals
 *     { bundles: 1 }                lanterns lit
 *     { hearts: 4 }                 any villager at this many hearts
 *     { visited: 'island' }         someone visited this area
 *     { earned: 10000 }             total money earned
 *   reward: { money: 100, items: [['carrot_seed', 5]] }
 */
window.PF = window.PF || {};

PF.STORY = [
  { id: 'clear',   icon: '🌿', text: 'Clean up 5 weeds, twigs or stones',  hint: 'Walk to a weed and press USE. Your 🧰 toolbelt picks the right tool!', goal: { stat: 'cleared', n: 5 }, reward: { money: 50 } },
  { id: 'till',    icon: '🟫', text: 'Dig 6 squares of soil',              hint: 'Press USE on plain grass to dig soil with the hoe.', goal: { stat: 'tilled', n: 6 }, reward: { items: [['carrot_seed', 4]] } },
  { id: 'plant',   icon: '🌱', text: 'Plant 6 seeds',                      hint: 'Pick the seeds in your hotbar (CYCLE key), then USE on dug soil.', goal: { stat: 'planted', n: 6 }, reward: { money: 40 } },
  { id: 'water',   icon: '💧', text: 'Water 6 seeds',                      hint: 'Pick the 🧰 toolbelt and USE on dry soil. Water every day!', goal: { stat: 'watered', n: 6 }, reward: { money: 40 } },
  { id: 'sleep',   icon: '🛏️', text: 'Go to bed to start a new day',      hint: 'Face your house and press TALK. Everyone has to go to bed.', goal: { stat: 'days', n: 1 }, reward: { items: [['bread', 2]] } },
  { id: 'meet',    icon: '👋', text: 'Say hi to 4 villagers',              hint: 'Puddlewick Town is to the → east of your farm. Press TALK next to people.', goal: { met: 4 }, reward: { money: 100 } },
  { id: 'harvest', icon: '🧺', text: 'Harvest 5 crops',                    hint: 'Water your crops every day. When they show a big picture, press USE to pick!', goal: { stat: 'harvested', n: 5 }, reward: { money: 60 } },
  { id: 'ship',    icon: '📦', text: 'Ship 5 things in the shipping bin',  hint: 'Hold a crop and press TALK at the bin next to your house. Money comes overnight!', goal: { stat: 'shipped', n: 5 }, reward: { money: 100 } },
  { id: 'seeds',   icon: '🛒', text: 'Buy seeds at Sprout & Spade',        hint: 'Hazel\'s shop is in town, top left. Face the shop and press TALK.', goal: { stat: 'boughtSeeds', n: 1 }, reward: { items: [['fertilizer', 5]] } },
  { id: 'fish',    icon: '🎣', text: 'Catch 3 fish',                       hint: 'Face water and press USE. When ! pops up, press USE, then tap USE when the fish is in the green.', goal: { stat: 'fished', n: 3 }, reward: { money: 120 } },
  { id: 'gift',    icon: '🎁', text: 'Give a gift to a villager',          hint: 'Hold something nice and press TALK next to a villager, then pick 🎁.', goal: { stat: 'gifts', n: 1 }, reward: { items: [['cookie', 3]] } },
  { id: 'mine',    icon: '⛏️', text: 'Reach floor 5 of the Glitter Caves', hint: 'The cave is in the forest, north of your farm. Break rocks to find the ladder down!', goal: { mine: 5 }, reward: { items: [['copper_ore', 5]] } },
  { id: 'craft',   icon: '🛠️', text: 'Craft something',                   hint: 'Press TALK where nothing is around to open your backpack, then pick 🛠️ Craft.', goal: { stat: 'crafted', n: 1 }, reward: { money: 100 } },
  { id: 'request', icon: '📋', text: 'Finish a quest board request',       hint: 'The quest board is next to the fountain in town.', goal: { stat: 'requests', n: 1 }, reward: { money: 150 } },
  { id: 'upgrade', icon: '⚒️', text: 'Upgrade a tool',                    hint: 'Bring 5 copper ore and coins to Bram at Anvil & Ember.', goal: { tool: 1 }, reward: { money: 200 } },
  { id: 'coop',    icon: '🐔', text: 'Build a chicken coop',               hint: 'Wren at Timber Top builds it. You need coins and wood.', goal: { built: 'coop' }, reward: { items: [['hat_bow', 1]] } },
  { id: 'animal',  icon: '🐣', text: 'Adopt an animal',                    hint: 'Juniper at Meadow Ranch has chickens and more.', goal: { animals: 1 }, reward: { money: 200 } },
  { id: 'bundle',  icon: '🏮', text: 'Light a town lantern',               hint: 'Bring the items from a bundle to the Town Hall in town.', goal: { bundles: 1 }, reward: { money: 300 } },
  { id: 'friend',  icon: '💖', text: 'Make a good friend (4 hearts)',      hint: 'Talk to villagers every day and bring gifts they like.', goal: { hearts: 4 }, reward: { money: 300 } },
  { id: 'barn',    icon: '🐄', text: 'Build a barn',                       hint: 'Wren can build a barn for cows, goats, sheep and pigs.', goal: { built: 'barn' }, reward: { money: 400 } },
  { id: 'kitchen', icon: '🍳', text: 'Get a kitchen (house upgrade)',      hint: 'Wren can make your house bigger. Then cook in the house!', goal: { built: 'house2' }, reward: { items: [['pancakes', 2]] } },
  { id: 'mine15',  icon: '💎', text: 'Reach floor 15 of the caves',        hint: 'Upgrade your pickaxe to break rocks faster.', goal: { mine: 15 }, reward: { items: [['iron_ore', 8]] } },
  { id: 'green',   icon: '🪴', text: 'Fix the greenhouse',                 hint: 'Wren can fix it. Crops inside grow in every season!', goal: { built: 'greenhouse' }, reward: { items: [['strawberry_seed', 6]] } },
  { id: 'lanterns',icon: '✨', text: 'Light all 5 town lanterns',          hint: 'Finish every bundle at the Town Hall.', goal: { bundles: 5 }, reward: { money: 2000 } },
  { id: 'island',  icon: '🏝️', text: 'Visit Glimmer Island',              hint: 'The bridge on Seashell Beach is fixed! Walk east.', goal: { visited: 'island' }, reward: { items: [['glowmelon_seed', 2]] } },
  { id: 'cottage', icon: '🏡', text: 'Build the Cozy Cottage',             hint: 'The biggest house upgrade, from Wren.', goal: { built: 'house3' }, reward: { money: 1000 } },
  { id: 'deep',    icon: '👑', text: 'Reach the bottom of the caves (floor 30)', hint: 'A treasure waits at the very bottom!', goal: { mine: 30 }, reward: { money: 3000 } },
  { id: 'rich',    icon: '💰', text: 'Earn 100,000 coins in total',        hint: 'Pumpkins, melons, cheese and cloth sell for a lot!', goal: { earned: 100000 }, reward: { items: [['trophy', 1]] } },
];

/*
 * QUEST BOARD requests (in town). New ones appear every morning when there's space.
 * ➕ ADD ONE: { npc, text, pool }   {n} and {item} get filled in.
 *   pool: 'crop' (this season's crops), 'forage' (this season), 'fish', 'ore', 'animal', 'wood', 'cooked'
 *         or a list of item ids.
 */
PF.REQUESTS = [
  { npc: 'hazel',   text: 'I\'m making a big salad! Could you bring {n} {item}?', pool: 'crop' },
  { npc: 'hazel',   text: 'I want to study {item} for my garden book. {n}, please!', pool: 'forage' },
  { npc: 'bram',    text: 'My forge needs {n} {item}. Can you help?', pool: 'ore' },
  { npc: 'bram',    text: 'I\'m hungry! {n} {item} would be perfect.', pool: 'crop' },
  { npc: 'wren',    text: 'I\'m building a treehouse! I need {n} {item}.', pool: 'wood' },
  { npc: 'wren',    text: 'Fancy a challenge? Bring me {n} {item}!', pool: 'forage' },
  { npc: 'juniper', text: 'My animals want a snack. {n} {item}, please!', pool: 'crop' },
  { npc: 'juniper', text: 'I\'m making a cheese platter. Bring {n} {item}?', pool: 'animal' },
  { npc: 'pip',     text: 'I bet you can\'t catch {n} {item}! Hehe!', pool: 'fish' },
  { npc: 'pip',     text: 'I need {n} {item} for my sand castle!', pool: ['shell', 'coral', 'stone'] },
  { npc: 'odette',  text: 'The town festival needs {n} {item}. Thank you, dear!', pool: 'crop' },
  { npc: 'odette',  text: 'A cozy dinner for the elders: {n} {item}, please.', pool: 'fish' },
];

/*
 * LANTERN BUNDLES at the Town Hall. Each finished bundle lights a lantern in town.
 * When all are lit, the old bridge on Seashell Beach gets fixed (Glimmer Island!).
 * ➕ ADD A BUNDLE: { id, name, icon, need (how many of the slots), slots: [[itemId, count], ...], reward }
 *   (Lanterns in the town map are numbered 0-4. Extra bundles beyond 5 still give rewards.)
 */
PF.BUNDLES = [
  { id: 'garden', name: 'Garden Bundle',   icon: '🥕', need: 5,
    slots: [['carrot', 3], ['lettuce', 2], ['potato', 3], ['tomato', 3], ['corn', 3], ['pumpkin', 1], ['eggplant', 2], ['garlic', 2]],
    reward: { items: [['sprinkler', 5]], text: 'Five sprinklers!' } },
  { id: 'forage', name: 'Forager Bundle',  icon: '🍄', need: 6,
    slots: [['daffodil', 1], ['morel', 1], ['sweetpea', 1], ['wildberry', 2], ['hazelnut', 2], ['maple', 1], ['snowyam', 1], ['holly', 1], ['shell', 2], ['coral', 1]],
    reward: { money: 600, items: [['hat_bow', 1]], text: '600 coins and a big bow!' } },
  { id: 'fisher', name: 'Fisher Bundle',   icon: '🐟', need: 5,
    slots: [['minnow', 1], ['perch', 1], ['trout', 1], ['bream', 1], ['crab', 1], ['catfish', 1], ['eel', 1], ['snapper', 1]],
    reward: { money: 1000, text: '1000 coins!' } },
  { id: 'miner',  name: 'Miner Bundle',    icon: '⛏️', need: 5,
    slots: [['copper_ore', 10], ['iron_ore', 5], ['gold_ore', 3], ['coal', 5], ['amethyst', 1], ['topaz', 1]],
    reward: { items: [['sprinkler2', 4]], text: 'Four big sprinklers!' } },
  { id: 'ranch',  name: 'Ranch & Kitchen Bundle', icon: '🧺', need: 4,
    slots: [['egg', 3], ['milk', 2], ['wool', 1], ['honey', 1], ['jam', 1], ['cheese', 1], ['duck_egg', 1]],
    reward: { money: 2000, text: '2000 coins!' } },
];

/*
 * FESTIVALS: on `day` of `season`, Puddlewick Town is decorated from 9:00 to 17:00.
 * Talk to Mayor Odette at the festival to start the team game: grab as many `item`s as you can
 * together in `time` seconds. Golden ones count 3! Team prizes give ⭐ festival stars for the festival shop.
 * ➕ ADD A FESTIVAL: copy one and change the season/day. Add hats and decor to `shop` (prices in ⭐).
 */
PF.FESTIVALS = [
  { season: 0, day: 10, id: 'egghunt', name: 'Blossom Egg Hunt', icon: '🥚', item: '🥚', golden: '🌟', time: 60, count: 26,
    intro: ['Welcome to the Blossom Egg Hunt! 🌸', 'Eggs are hidden all over town. Find as many as you can, together!', 'Golden stars count as 3!'],
    goals: [15, 30, 45], prizes: [5, 10, 20],
    shop: [{ id: 'hat_flower', stars: 8 }, { id: 'flowerpot', stars: 3 }, { id: 'strawberry_seed', stars: 2, n: 5 }, { id: 'glowmelon_seed', stars: 15 }] },
  { season: 1, day: 10, id: 'fireflies', name: 'Firefly Night', icon: '✨', item: '✨', golden: '🌟', time: 60, count: 26,
    intro: ['Welcome to Firefly Night! ✨', 'Catch the fireflies floating around town!', 'Golden stars count as 3!'],
    goals: [15, 30, 45], prizes: [5, 10, 20],
    shop: [{ id: 'hat_cap', stars: 6 }, { id: 'lamp', stars: 3 }, { id: 'sprinkler2', stars: 8 }, { id: 'glowmelon_seed', stars: 15 }] },
  { season: 2, day: 10, id: 'leaffair', name: 'Lantern Leaf Fair', icon: '🍁', item: '🍁', golden: '🌟', time: 60, count: 26,
    intro: ['Welcome to the Lantern Leaf Fair! 🍁', 'Gather the magic leaves blowing through town!', 'Golden stars count as 3!'],
    goals: [15, 30, 45], prizes: [5, 10, 20],
    shop: [{ id: 'jackolantern', stars: 3 }, { id: 'hat_top', stars: 8 }, { id: 'pie', stars: 4 }, { id: 'glowmelon_seed', stars: 15 }] },
  { season: 3, day: 10, id: 'snowflake', name: 'Snowflake Social', icon: '❄️', item: '❄️', golden: '🌟', time: 60, count: 26,
    intro: ['Welcome to the Snowflake Social! ❄️', 'Catch the snowflakes before they melt!', 'Golden stars count as 3!'],
    goals: [15, 30, 45], prizes: [5, 10, 20],
    shop: [{ id: 'snowman', stars: 3 }, { id: 'hat_santa', stars: 6 }, { id: 'cocoa', stars: 2, n: 2 }, { id: 'glowmelon_seed', stars: 15 }] },
];
