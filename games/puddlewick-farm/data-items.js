/*
 * PUDDLEWICK FARM: everything you can hold, grow, catch, craft, buy and build.
 * ✏️ Add content by copying a line and changing it. Ids must be unique, lowercase, no spaces.
 *
 *  ITEM PICTURES: give an emoji with `icon: '🥕'`, or a drawn picture with `draw`:
 *     draw: ['ore', '#c87533']        a rock with coloured specks
 *     draw: ['gem', '#a66bff']        a shiny cut gem
 *     draw: ['fish', body, fin]       a little fish
 *     draw: ['jar', '#e0434f']        a jar of jam / pickles
 *     draw: ['blob', '#6fdc6f']       a squishy blob
 *  Seed packets get their picture automatically from their crop.
 *
 *  CATEGORIES (cat): crop, seed, fish, forage, resource, ore, gem, animal, artisan, food, craft, decor, hat, misc
 *  `kind` on crops: 'veg' | 'fruit' | 'flower' | 'grain' (used by jars, gifts and recipes).
 */
window.PF = window.PF || {};
(function () {
  const ITEMS = PF.ITEMS = {};
  const S = { spring: 0, summer: 1, fall: 2, winter: 3 };
  function item(id, def) { ITEMS[id] = Object.assign({ id, cat: 'misc', price: 0, name: id }, def); return ITEMS[id]; }
  PF.addItem = item;

  // ======================================================================== CROPS
  /*
   * ➕ ADD A CROP: one line. This also creates the seed packet "<id>_seed" sold at Sprout & Spade.
   *   seasons   which seasons it grows in ('spring','summer','fall','winter'), the greenhouse ignores this
   *   days      days of watering until it is ripe
   *   regrow    (optional) after picking, it grows again in this many days
   *   seed      seed price in the shop     sell = what one crop sells for in the shipping bin
   *   yield     (optional) how many you pick at once
   *   shop:false  = seeds are not sold in the shop (found or won instead)
   */
  PF.CROPS = {};
  function crop(id, d) {
    const c = PF.CROPS[id] = Object.assign({ id, regrow: 0, yield: 1, kind: 'veg', leaf: '#4fae4a', shop: true }, d);
    c.seasons = d.seasons.map(s => S[s]);
    item(id, { name: d.name, icon: d.icon, cat: 'crop', kind: c.kind, price: d.sell, energy: d.energy != null ? d.energy : Math.round(d.sell / 6) + 4, desc: d.desc || `A tasty ${d.name.toLowerCase()}.` });
    item(id + '_seed', { name: d.name + ' Seeds', cat: 'seed', crop: id, price: Math.round(d.seed / 2), buy: d.seed,
      desc: `Grows in ${d.seasons.join(' & ')} · ripe in ${d.days} days${c.regrow ? ` · keeps growing back every ${c.regrow} days` : ''}` });
  }
  // Spring
  crop('carrot',     { name: 'Carrot',       icon: '🥕', seasons: ['spring'], days: 4,  seed: 20, sell: 45 });
  crop('lettuce',    { name: 'Lettuce',      icon: '🥬', seasons: ['spring'], days: 5,  seed: 30, sell: 65 });
  crop('potato',     { name: 'Potato',       icon: '🥔', seasons: ['spring'], days: 6,  seed: 40, sell: 90, yield: 2 });
  crop('strawberry', { name: 'Strawberry',   icon: '🍓', seasons: ['spring'], days: 8,  regrow: 3, seed: 80, sell: 60, kind: 'fruit' });
  crop('tulip',      { name: 'Tulip',        icon: '🌷', seasons: ['spring'], days: 6,  seed: 25, sell: 55, kind: 'flower' });
  crop('peas',       { name: 'Pea Pods',     icon: '🫛', seasons: ['spring'], days: 7,  regrow: 3, seed: 50, sell: 40, tall: true });
  // Summer
  crop('tomato',     { name: 'Tomato',       icon: '🍅', seasons: ['summer'], days: 8,  regrow: 3, seed: 50, sell: 55, kind: 'fruit', tall: true });
  crop('corn',       { name: 'Corn',         icon: '🌽', seasons: ['summer', 'fall'], days: 10, regrow: 4, seed: 60, sell: 50, tall: true });
  crop('watermelon', { name: 'Watermelon',   icon: '🍉', seasons: ['summer'], days: 10, seed: 80, sell: 260, kind: 'fruit' });
  crop('blueberry',  { name: 'Blueberries',  icon: '🫐', seasons: ['summer'], days: 9,  regrow: 3, seed: 80, sell: 40, kind: 'fruit', yield: 3 });
  crop('sunflower',  { name: 'Sunflower',    icon: '🌻', seasons: ['summer', 'fall'], days: 8, seed: 50, sell: 90, kind: 'flower', tall: true });
  crop('pepper',     { name: 'Hot Pepper',   icon: '🌶️', seasons: ['summer'], days: 5,  regrow: 3, seed: 40, sell: 35, kind: 'fruit' });
  crop('wheat',      { name: 'Wheat',        icon: '🌾', seasons: ['summer', 'fall'], days: 4, seed: 10, sell: 25, kind: 'grain' });
  // Fall
  crop('pumpkin',    { name: 'Pumpkin',      icon: '🎃', seasons: ['fall'], days: 11, seed: 100, sell: 320 });
  crop('eggplant',   { name: 'Eggplant',     icon: '🍆', seasons: ['fall'], days: 5,  regrow: 4, seed: 30, sell: 50 });
  crop('grapes',     { name: 'Grapes',       icon: '🍇', seasons: ['fall'], days: 8,  regrow: 3, seed: 60, sell: 50, kind: 'fruit', tall: true });
  crop('sweetpotato',{ name: 'Sweet Potato', icon: '🍠', seasons: ['fall'], days: 6,  seed: 50, sell: 110 });
  crop('broccoli',   { name: 'Broccoli',     icon: '🥦', seasons: ['fall'], days: 7,  seed: 45, sell: 100 });
  // Winter (a few hardy crops so kids can still garden)
  crop('garlic',     { name: 'Snow Garlic',  icon: '🧄', seasons: ['winter'], days: 5, seed: 30, sell: 70 });
  crop('onion',      { name: 'Frost Onion',  icon: '🧅', seasons: ['winter'], days: 6, seed: 35, sell: 80 });
  crop('snowdrop',   { name: 'Snowdrop',     icon: '💮', seasons: ['winter'], days: 7, seed: 40, sell: 95, kind: 'flower' });
  // Special: never sold in the shop
  crop('glowmelon',  { name: 'Glowmelon',    icon: '🍈', seasons: ['spring', 'summer', 'fall', 'winter'], days: 12, seed: 400, sell: 800, kind: 'fruit', shop: false, desc: 'It glows softly at night!' });

  // ======================================================================== FISH
  /*
   * ➕ ADD A FISH: where = list of fishing spots ('pond' farm pond, 'river' forest, 'sea' beach, 'cave' mine, 'island')
   *   seasons: list or 'all'.  hours: [from, to] (26 = 2am).  diff: 1 (easy) … 5 (tricky).  rain: true = only when it rains
   */
  PF.FISH = [];
  function fish(id, d) {
    const f = Object.assign({ id, seasons: 'all', hours: [6, 26], diff: 2, weight: 10 }, d);
    if (f.seasons !== 'all') f.seasons = f.seasons.map(s => S[s]);
    PF.FISH.push(f);
    item(id, { name: d.name, icon: d.icon, draw: d.icon ? null : ['fish', d.body, d.fin], cat: d.cat || 'fish', price: d.sell, energy: d.cat === 'misc' ? 0 : 10, desc: d.desc || 'A lovely fish!' });
  }
  fish('minnow',      { name: 'Pebble Minnow',  body: '#9fb8c8', fin: '#6d8aa0', where: ['pond', 'river'], diff: 1, sell: 20, weight: 18 });
  fish('perch',       { name: 'Sunny Perch',    body: '#f2c14e', fin: '#d98b2b', where: ['pond', 'river'], diff: 1, sell: 35, weight: 14 });
  fish('carp',        { name: 'Bubble Carp',    body: '#c9a26b', fin: '#8f6c3d', where: ['pond'], diff: 2, sell: 45 });
  fish('koi',         { name: 'Rainbow Koi',    body: '#ff8d5c', fin: '#ffffff', where: ['pond'], diff: 4, sell: 300, weight: 2, hours: [17, 26] });
  fish('trout',       { name: 'Brook Trout',    body: '#e08fa0', fin: '#7a9e7e', where: ['river'], seasons: ['spring', 'summer', 'fall'], diff: 2, sell: 60 });
  fish('catfish',     { name: 'Moss Catfish',   body: '#6f7f4f', fin: '#4a5634', where: ['river', 'pond'], diff: 3, sell: 120, rain: true, weight: 8 });
  fish('eel',         { name: 'Silver Eel',     body: '#c6d0dc', fin: '#8794a6', where: ['sea', 'river'], hours: [16, 26], diff: 3, sell: 95 });
  fish('pike',        { name: 'Ice Pike',       body: '#a8d8f0', fin: '#5a9ac0', where: ['river', 'pond'], seasons: ['winter'], diff: 3, sell: 110 });
  fish('bream',       { name: 'Sea Bream',      body: '#d4dde6', fin: '#e08b6a', where: ['sea'], diff: 1, sell: 40, weight: 16 });
  fish('snapper',     { name: 'Coral Snapper',  body: '#ff6b6b', fin: '#ffb3a1', where: ['sea'], seasons: ['summer', 'fall'], diff: 2, sell: 70 });
  fish('puffer',      { name: 'Puffy',          icon: '🐡', where: ['sea'], seasons: ['summer'], diff: 3, sell: 150, weight: 5 });
  fish('ray',         { name: 'Starry Ray',     body: '#5a6fb5', fin: '#c4d0ff', where: ['sea', 'island'], hours: [18, 26], diff: 3, sell: 170, weight: 5 });
  fish('crab',        { name: 'Sand Crab',      icon: '🦀', where: ['sea', 'island'], diff: 1, sell: 50, weight: 9 });
  fish('shrimp',      { name: 'Pink Shrimp',    icon: '🦐', where: ['sea'], diff: 1, sell: 30, weight: 9 });
  fish('squid',       { name: 'Moon Squid',     icon: '🦑', where: ['sea'], seasons: ['winter', 'fall'], hours: [18, 26], diff: 3, sell: 120, weight: 6 });
  fish('octopus',     { name: 'Wiggly Octopus', icon: '🐙', where: ['island'], diff: 4, sell: 260, weight: 5 });
  fish('tropical',    { name: 'Sunset Fish',    icon: '🐠', where: ['island'], diff: 2, sell: 140, weight: 12 });
  fish('babyshark',   { name: 'Tiny Shark',     icon: '🦈', where: ['island'], diff: 5, sell: 500, weight: 2 });
  fish('glowfish',    { name: 'Cave Glowfish',  body: '#7df0e3', fin: '#e9fffb', where: ['cave'], diff: 2, sell: 90, weight: 12 });
  fish('ghostfish',   { name: 'Ghost Fish',     body: '#eef3ff', fin: '#b7c3e8', where: ['cave'], diff: 3, sell: 130, weight: 6 });
  fish('boot',        { name: 'Old Boot',       icon: '👢', where: ['pond', 'river', 'sea', 'cave'], diff: 1, sell: 5, weight: 3, cat: 'misc', desc: 'Somebody lost a boot! Silly.' });

  // ======================================================================== FORAGE
  /* ➕ ADD FORAGE: things that pop up on the ground each morning. areas = where it can appear. */
  PF.FORAGE = [];
  function forage(id, d) {
    PF.FORAGE.push({ id, areas: d.areas, seasons: d.seasons === 'all' ? [0, 1, 2, 3] : d.seasons.map(s => S[s]) });
    item(id, { name: d.name, icon: d.icon, draw: d.draw, cat: 'forage', kind: d.kind, price: d.sell, energy: d.energy || 0, desc: d.desc || 'Found it out in nature!' });
  }
  forage('daffodil',  { name: 'Daffodil',     icon: '🌼', areas: ['forest', 'farm', 'town'], seasons: ['spring'], sell: 30, kind: 'flower' });
  forage('morel',     { name: 'Morel',        icon: '🍄', areas: ['forest'], seasons: ['spring', 'fall'], sell: 60, energy: 15 });
  forage('wildleek',  { name: 'Wild Leek',    icon: '🌱', areas: ['forest', 'farm'], seasons: ['spring'], sell: 40, energy: 12 });
  forage('sweetpea',  { name: 'Sweet Pea',    icon: '🌸', areas: ['forest', 'town'], seasons: ['summer'], sell: 50, kind: 'flower' });
  forage('fiddlehead',{ name: 'Fiddlehead',   icon: '🌿', areas: ['forest'], seasons: ['summer'], sell: 45, energy: 12 });
  forage('wildberry', { name: 'Wild Berries', draw: ['berry', '#c2185b'], areas: ['forest', 'farm'], seasons: ['summer', 'fall'], sell: 35, energy: 14, kind: 'fruit' });
  forage('hazelnut',  { name: 'Hazelnut',     icon: '🌰', areas: ['forest', 'farm'], seasons: ['fall'], sell: 55, energy: 10 });
  forage('maple',     { name: 'Maple Leaf',   icon: '🍁', areas: ['forest', 'town', 'farm'], seasons: ['fall'], sell: 25 });
  forage('snowyam',   { name: 'Snow Yam',     icon: '🍠', areas: ['forest', 'farm'], seasons: ['winter'], sell: 70, energy: 18, desc: 'Dug up from the snow.' });
  forage('crystalfruit', { name: 'Ice Crystal', draw: ['gem', '#bfefff'], areas: ['forest', 'town'], seasons: ['winter'], sell: 90 });
  forage('holly',     { name: 'Holly',        icon: '☘️', areas: ['forest', 'town'], seasons: ['winter'], sell: 40 });
  forage('shell',     { name: 'Seashell',     icon: '🐚', areas: ['beach', 'island'], seasons: 'all', sell: 30 });
  forage('coral',     { name: 'Coral',        icon: '🪸', areas: ['beach', 'island'], seasons: 'all', sell: 70 });
  forage('starfish',  { name: 'Starfish',     icon: '⭐', areas: ['beach'], seasons: ['summer', 'fall'], sell: 80 });
  forage('coconut',   { name: 'Coconut',      icon: '🥥', areas: ['island'], seasons: 'all', sell: 100, energy: 20, kind: 'fruit' });
  forage('pearl',     { name: 'Pearl',        draw: ['pearl', '#fff6fb'], areas: ['island'], seasons: 'all', sell: 400 });

  // ======================================================================== RESOURCES, ORES, GEMS
  item('wood',      { name: 'Wood',        icon: '🪵', cat: 'resource', price: 2, desc: 'From trees. Used for building and crafting.' });
  item('hardwood',  { name: 'Hardwood',    draw: ['log', '#7a4a26'], cat: 'resource', price: 15, desc: 'Strong wood from big logs.' });
  item('stone',     { name: 'Stone',       icon: '🪨', cat: 'resource', price: 2, desc: 'From rocks. Used for building and crafting.' });
  item('fiber',     { name: 'Fiber',       draw: ['fiber', '#7cb342'], cat: 'resource', price: 1, desc: 'Cut from weeds. Good for crafting.' });
  item('coal',      { name: 'Coal',        draw: ['ore', '#2c2c34', '#555'], cat: 'ore', price: 15, desc: 'Found in the mine.' });
  item('copper_ore',{ name: 'Copper Ore',  draw: ['ore', '#d9824b'], cat: 'ore', price: 10, desc: 'Upgrade tools at Anvil & Ember.' });
  item('iron_ore',  { name: 'Iron Ore',    draw: ['ore', '#cfd8e3'], cat: 'ore', price: 20, desc: 'Found deeper in the mine.' });
  item('gold_ore',  { name: 'Gold Ore',    draw: ['ore', '#ffcc33'], cat: 'ore', price: 40, desc: 'Found very deep in the mine.' });
  item('amethyst',  { name: 'Amethyst',    draw: ['gem', '#a66bff'], cat: 'gem', price: 100 });
  item('topaz',     { name: 'Topaz',       draw: ['gem', '#ffc531'], cat: 'gem', price: 80 });
  item('emerald',   { name: 'Emerald',     draw: ['gem', '#2ecc71'], cat: 'gem', price: 250 });
  item('ruby',      { name: 'Ruby',        draw: ['gem', '#ff4d6d'], cat: 'gem', price: 250 });
  item('sapphire',  { name: 'Sapphire',    draw: ['gem', '#3f7bff'], cat: 'gem', price: 300 });
  item('diamond',   { name: 'Diamond',     icon: '💎', cat: 'gem', price: 750 });
  item('goo',       { name: 'Slime Jelly', draw: ['blob', '#6fdc6f'], cat: 'resource', price: 5, desc: 'Wobbly! Booped from a friendly slime.' });

  // ======================================================================== ANIMAL PRODUCTS & ARTISAN GOODS
  item('egg',       { name: 'Egg',         icon: '🥚', cat: 'animal', price: 50, energy: 12 });
  item('duck_egg',  { name: 'Duck Egg',    draw: ['egg', '#cfe8d8'], cat: 'animal', price: 90, energy: 15 });
  item('feather',   { name: 'Duck Feather',icon: '🪶', cat: 'animal', price: 120 });
  item('milk',      { name: 'Milk',        icon: '🥛', cat: 'animal', price: 120, energy: 20 });
  item('goat_milk', { name: 'Goat Milk',   draw: ['bottle', '#fff8e8'], cat: 'animal', price: 200, energy: 25 });
  item('wool',      { name: 'Wool',        icon: '🧶', cat: 'animal', price: 300 });
  item('truffle',   { name: 'Truffle',     draw: ['blob', '#6b4a35'], cat: 'animal', price: 500 });
  item('honey',     { name: 'Honey',       icon: '🍯', cat: 'artisan', price: 120, energy: 20 });
  item('jam',       { name: 'Jam',         draw: ['jar', '#e0434f'], cat: 'artisan', price: 0, energy: 25, desc: 'Fruit jam: worth double its fruit, plus a bit.' });
  item('pickles',   { name: 'Pickles',     draw: ['jar', '#7cb342'], cat: 'artisan', price: 0, energy: 20, desc: 'Pickled veggies: worth double, plus a bit.' });
  item('cheese',    { name: 'Cheese',      icon: '🧀', cat: 'artisan', price: 230, energy: 30 });
  item('cloth',     { name: 'Cloth',       icon: '🧵', cat: 'artisan', price: 470 });

  // ======================================================================== FOOD (restores energy)
  item('bread',     { name: 'Bread',       icon: '🍞', cat: 'food', price: 30, buy: 60, energy: 35 });
  item('cookie',    { name: 'Cookie',      icon: '🍪', cat: 'food', price: 40, buy: 50, energy: 25 });
  item('salad',     { name: 'Garden Salad',icon: '🥗', cat: 'food', price: 160, energy: 55 });
  item('soup',      { name: 'Veggie Soup', icon: '🍲', cat: 'food', price: 220, energy: 70 });
  item('pancakes',  { name: 'Pancakes',    icon: '🥞', cat: 'food', price: 260, energy: 80 });
  item('fishstew',  { name: 'Fish Stew',   icon: '🍜', cat: 'food', price: 240, energy: 75 });
  item('pie',       { name: 'Pumpkin Pie', icon: '🥧', cat: 'food', price: 520, energy: 100 });
  item('friedegg',  { name: 'Fried Egg',   icon: '🍳', cat: 'food', price: 80, energy: 40 });
  item('fruitbowl', { name: 'Fruit Bowl',  draw: ['bowl', '#ff8fab'], cat: 'food', price: 200, energy: 60 });
  item('cocoa',     { name: 'Hot Cocoa',   icon: '☕', cat: 'food', price: 90, buy: 120, energy: 45 });

  // ======================================================================== PLACEABLE THINGS
  /*
   * `place` says what happens when you put it on the farm:
   *   sprinkler (r = reach: 1 = the 4 tiles next to it, 2 = 3×3 around it, 3 = 5×5)   scarecrow   fence   path
   *   chest   lamp   machine (see MACHINES below)   decor (just pretty)
   */
  item('sprinkler',  { name: 'Sprinkler',        draw: ['sprinkler', '#d9824b'], cat: 'craft', place: 'sprinkler', r: 1, price: 50, desc: 'Waters the 4 tiles next to it every morning.' });
  item('sprinkler2', { name: 'Big Sprinkler',    draw: ['sprinkler', '#cfd8e3'], cat: 'craft', place: 'sprinkler', r: 2, price: 120, desc: 'Waters all 8 tiles around it every morning.' });
  item('sprinkler3', { name: 'Rainbow Sprinkler',draw: ['sprinkler', '#ffcc33'], cat: 'craft', place: 'sprinkler', r: 3, price: 300, desc: 'Waters a big 5×5 square every morning!' });
  item('scarecrow',  { name: 'Scarecrow',        draw: ['scarecrow'], cat: 'craft', place: 'scarecrow', price: 40, desc: 'Crops near it are happy and sometimes grow extra fast.' });
  item('fence',      { name: 'Fence',            draw: ['fence'], cat: 'craft', place: 'fence', price: 1, desc: 'Wooden fence. Hit it with your tools to pick it back up.' });
  item('stonepath',  { name: 'Stone Path',       draw: ['path', '#b8b4aa'], cat: 'craft', place: 'path', price: 1, desc: 'A pretty path tile.' });
  item('woodpath',   { name: 'Wood Path',        draw: ['path', '#b07a45'], cat: 'craft', place: 'path', price: 1, desc: 'A cozy wooden path tile.' });
  item('chest',      { name: 'Chest',            draw: ['chest'], cat: 'craft', place: 'chest', price: 30, desc: 'Stores 24 things. Everyone can use it.' });
  item('lamp',       { name: 'Lamp Post',        draw: ['lamp'], cat: 'craft', place: 'lamp', price: 40, desc: 'Glows at night.' });
  item('beehouse',   { name: 'Bee House',        draw: ['beehouse'], cat: 'craft', place: 'machine', price: 60, desc: 'Makes honey every 3 days (not in winter).' });
  item('jar',        { name: 'Preserves Jar',    draw: ['jar', '#f7c873'], cat: 'craft', place: 'machine', price: 50, desc: 'Turns fruit into jam and veggies into pickles overnight.' });
  item('press',      { name: 'Cheese Press',     draw: ['press'], cat: 'craft', place: 'machine', price: 80, desc: 'Turns milk into cheese overnight.' });
  item('loom',       { name: 'Loom',             draw: ['loom'], cat: 'craft', place: 'machine', price: 90, desc: 'Turns wool into cloth overnight.' });
  item('fertilizer', { name: 'Grow Powder',      draw: ['bag', '#8bc34a'], cat: 'craft', place: 'fertilizer', price: 5, buy: 20, desc: 'Sprinkle on soil: crops there grow a bit faster.' });
  item('flowerpot',  { name: 'Flower Pot',       icon: '🪴', cat: 'decor', place: 'decor', price: 20 });
  item('bench',      { name: 'Garden Bench',     draw: ['bench'], cat: 'decor', place: 'decor', price: 30 });
  item('gnome',      { name: 'Garden Gnome',     icon: '🧙', cat: 'decor', place: 'decor', price: 50 });
  item('jackolantern',{ name: 'Jack-o-Lantern',  icon: '🎃', cat: 'decor', place: 'lamp', price: 50, desc: 'A spooky-cute light.' });
  item('snowman',    { name: 'Snowman',          icon: '⛄', cat: 'decor', place: 'decor', price: 50 });
  item('birdhouse',  { name: 'Bird House',       icon: '🐦', cat: 'decor', place: 'decor', price: 40 });
  item('statue',     { name: 'Family Statue',    icon: '🗿', cat: 'decor', place: 'decor', price: 100 });
  item('rainbowflag',{ name: 'Rainbow Flag',     icon: '🏳️‍🌈', cat: 'decor', place: 'decor', price: 50 });
  item('trophy',     { name: 'Golden Trophy',    icon: '🏆', cat: 'decor', place: 'decor', price: 200 });

  // ======================================================================== HATS (use one to wear it)
  item('hat_straw',  { name: 'Sun Hat',      icon: '👒', cat: 'hat', price: 20 });
  item('hat_cap',    { name: 'Cap',          icon: '🧢', cat: 'hat', price: 20 });
  item('hat_top',    { name: 'Top Hat',      icon: '🎩', cat: 'hat', price: 40 });
  item('hat_grad',   { name: 'Smarty Cap',   icon: '🎓', cat: 'hat', price: 40 });
  item('hat_crown',  { name: 'Crown',        icon: '👑', cat: 'hat', price: 100 });
  item('hat_bow',    { name: 'Big Bow',      icon: '🎀', cat: 'hat', price: 30 });
  item('hat_flower', { name: 'Flower Crown', icon: '🌸', cat: 'hat', price: 30 });
  item('hat_santa',  { name: 'Cozy Hat',     icon: '🎅', cat: 'hat', price: 30 });

  // ======================================================================== OTHER
  item('sleepyseed', { name: 'Sleepy Seeds', icon: '💤', cat: 'misc', price: 0 }); // internal (season change)

  // ======================================================================== MACHINES
  /*
   * What each machine turns things into overnight.
   *   accepts(item)  which items can go in       makes(item)  -> { id, value }
   */
  PF.MACHINES = {
    jar:   { name: 'Preserves Jar', accepts: it => it.cat === 'crop' && (it.kind === 'fruit' || it.kind === 'veg'),
             makes: it => ({ id: it.kind === 'fruit' ? 'jam' : 'pickles', value: it.price * 2 + 50, label: it.name }) },
    press: { name: 'Cheese Press', accepts: it => it.id === 'milk' || it.id === 'goat_milk', makes: it => ({ id: 'cheese', value: it.id === 'goat_milk' ? 400 : 230 }) },
    loom:  { name: 'Loom', accepts: it => it.id === 'wool', makes: () => ({ id: 'cloth', value: 470 }) },
    beehouse: { name: 'Bee House', auto: { id: 'honey', every: 3, notSeason: 3 } },
  };

  // ======================================================================== TOOLS
  /*
   * Every farmer carries the 🧰 Toolbelt: it picks the right tool by itself!
   *   hoe: dig soil   can: water   axe: trees & logs   pick: rocks   scythe: weeds   rod: fishing   wand: boop slimes
   * Levels: 0 basic, 1 copper, 2 iron, 3 gold. Upgrades are bought at Anvil & Ember (rod at Bait & Bobber).
   */
  PF.TOOLS = {
    hoe:    { name: 'Hoe',          area: [[1, 1], [1, 3], [3, 3], [3, 5]] },  // [width, depth] of soil dug at each level
    can:    { name: 'Watering Can', area: [[1, 1], [1, 3], [3, 3], [3, 5]] },
    axe:    { name: 'Axe',          power: [1, 2, 3, 5] },
    pick:   { name: 'Pickaxe',      power: [1, 2, 3, 5] },
    scythe: { name: 'Scythe',       area: [[1, 1], [3, 1], [3, 3], [3, 3]] },
    rod:    { name: 'Fishing Rod',  zone: [0.30, 0.36, 0.42, 0.5] },            // size of the green catch zone
    wand:   { name: 'Boop Wand',    reach: [1.6, 1.9, 2.2, 2.6] },
  };
  PF.TOOL_LEVELS = [
    { name: 'Basic',  color: '#9aa3b2' },
    { name: 'Copper', color: '#d9824b', price: 600,  ore: 'copper_ore', n: 5 },
    { name: 'Iron',   color: '#dfe7f0', price: 1500, ore: 'iron_ore',   n: 5 },
    { name: 'Gold',   color: '#ffcc33', price: 4000, ore: 'gold_ore',   n: 5 },
  ];

  // ======================================================================== ANIMALS
  /*
   * ➕ ADD AN ANIMAL: home = 'coop' or 'barn'. produce appears every `every` days (needs a pet or a full trough).
   *   bonus: extra item sometimes when the animal loves you (hearts >= 4)
   */
  PF.ANIMALS = {
    chicken: { name: 'Chicken', emoji: '🐔', home: 'coop', price: 400,  produce: 'egg',       every: 1, size: 0.8 },
    duck:    { name: 'Duck',    emoji: '🦆', home: 'coop', price: 700,  produce: 'duck_egg',  every: 2, bonus: 'feather', size: 0.8 },
    cow:     { name: 'Cow',     emoji: '🐄', home: 'barn', price: 1300, produce: 'milk',      every: 1, size: 1.25 },
    goat:    { name: 'Goat',    emoji: '🐐', home: 'barn', price: 1600, produce: 'goat_milk', every: 2, size: 1.05 },
    sheep:   { name: 'Sheep',   emoji: '🐑', home: 'barn', price: 1800, produce: 'wool',      every: 3, size: 1.1 },
    pig:     { name: 'Pig',     emoji: '🐖', home: 'barn', price: 2800, produce: 'truffle',   every: 1, notWinter: true, size: 1.1 },
  };
  PF.ANIMAL_NAMES = ['Biscuit', 'Clover', 'Waffles', 'Pebble', 'Muffin', 'Button', 'Daisy', 'Noodle', 'Peanut', 'Sprout',
    'Puddle', 'Maple', 'Tater', 'Bean', 'Pickle', 'Cocoa', 'Mochi', 'Pudding', 'Fluff', 'Toffee', 'Nugget', 'Pip-Squeak', 'Dumpling', 'Snickerdoodle'];
  PF.PETS = { dog: { name: 'Dog', emoji: '🐕' }, cat: { name: 'Cat', emoji: '🐈' }, bunny: { name: 'Bunny', emoji: '🐇' } };

  // ======================================================================== CRAFTING (from the 🎒 backpack menu)
  /* ➕ ADD A RECIPE: makes = item id, n = how many, needs = { itemId: count } */
  PF.RECIPES = [
    { makes: 'sprinkler',  needs: { copper_ore: 1, stone: 10 } },
    { makes: 'sprinkler2', needs: { iron_ore: 2, copper_ore: 2 } },
    { makes: 'sprinkler3', needs: { gold_ore: 2, iron_ore: 2, amethyst: 1 } },
    { makes: 'scarecrow',  needs: { wood: 20, fiber: 10 } },
    { makes: 'fence',      needs: { wood: 2 }, n: 2 },
    { makes: 'stonepath',  needs: { stone: 1 }, n: 2 },
    { makes: 'woodpath',   needs: { wood: 1 }, n: 2 },
    { makes: 'fertilizer', needs: { fiber: 4 }, n: 2 },
    { makes: 'chest',      needs: { wood: 30 } },
    { makes: 'lamp',       needs: { wood: 10, coal: 1 } },
    { makes: 'jar',        needs: { wood: 20, stone: 10, coal: 1 } },
    { makes: 'beehouse',   needs: { wood: 30, fiber: 10, copper_ore: 1 } },
    { makes: 'press',      needs: { wood: 30, stone: 20, copper_ore: 2 } },
    { makes: 'loom',       needs: { wood: 40, fiber: 20, iron_ore: 1 } },
    { makes: 'flowerpot',  needs: { stone: 5, fiber: 2 } },
    { makes: 'bench',      needs: { wood: 15 } },
    { makes: 'birdhouse',  needs: { wood: 10, hardwood: 1 } },
  ];
  // COOKING (needs the kitchen from the house upgrade). { cat: 'fish' } = any fish, { kind: 'fruit' } = any fruit
  PF.COOKING = [
    { makes: 'friedegg',  needs: [['egg', 1]] },
    { makes: 'salad',     needs: [['lettuce', 1], ['tomato', 1]] },
    { makes: 'soup',      needs: [['carrot', 1], ['potato', 1]] },
    { makes: 'pancakes',  needs: [['egg', 1], ['milk', 1], ['wheat', 2]] },
    { makes: 'fishstew',  needs: [[{ cat: 'fish' }, 2], ['potato', 1]] },
    { makes: 'pie',       needs: [['pumpkin', 1], ['egg', 1], ['wheat', 2]] },
    { makes: 'fruitbowl', needs: [[{ kind: 'fruit' }, 3]] },
    { makes: 'cocoa',     needs: [['milk', 1], ['honey', 1]] },
  ];

  // ======================================================================== BUILDINGS & UPGRADES (from Wren at Timber Top)
  PF.BUILD = {
    coop:       { name: 'Chicken Coop',    icon: '🐔', price: 1500, mats: { wood: 50 },            desc: 'A home for up to 6 chickens and ducks.' },
    barn:       { name: 'Big Red Barn',    icon: '🐄', price: 3000, mats: { wood: 80, stone: 40 }, desc: 'A home for up to 6 cows, goats, sheep and pigs.' },
    greenhouse: { name: 'Greenhouse',      icon: '🪴', price: 5000, mats: { wood: 100, stone: 60, copper_ore: 10 }, desc: 'Fix the old glass house: crops inside grow in every season and never need rain.' },
    house2:     { name: 'House + Kitchen', icon: '🍳', price: 3500, mats: { wood: 100 },           desc: 'A bigger house with a kitchen for cooking. Everyone wakes up with +20 energy.', needs: 'house1' },
    house3:     { name: 'Cozy Cottage',    icon: '🏡', price: 9000, mats: { wood: 150, stone: 80 }, desc: 'The coziest house in Puddlewick! +40 energy each morning and a big family chest.', needs: 'house2' },
  };
  PF.ANIMAL_HOME_SIZE = 6;

  // ======================================================================== SHOPS
  /*
   * ➕ ADD SOMETHING TO A SHOP: put it in `sells`. { id, price } (price defaults to the item's `buy`).
   *   season: only in that season (0 spring … 3 winter)
   * Special sections are built by the game: 'seeds' (crop seeds of this season), 'tools', 'rod', 'build', 'animals', 'festival'.
   */
  PF.SHOPS = {
    seeds:     { name: 'Sprout & Spade', icon: '🌱', owner: 'hazel',   hours: [8, 18], special: ['seeds', 'backpack'],
                 sells: [{ id: 'fertilizer' }, { id: 'bread' }, { id: 'cookie' }, { id: 'hat_straw', price: 300 }, { id: 'cocoa', season: 3 }] },
    forge:     { name: 'Anvil & Ember',  icon: '⚒️', owner: 'bram',    hours: [9, 17], special: ['tools'],
                 sells: [{ id: 'coal', price: 60 }, { id: 'copper_ore', price: 75 }, { id: 'iron_ore', price: 150 }, { id: 'hat_cap', price: 300 }] },
    carpenter: { name: 'Timber Top',     icon: '🔨', owner: 'wren',    hours: [8, 17], special: ['build'],
                 sells: [{ id: 'wood', price: 10 }, { id: 'stone', price: 10 }, { id: 'hardwood', price: 60 }, { id: 'bench', price: 200 }, { id: 'flowerpot', price: 150 }] },
    ranch:     { name: 'Meadow Ranch',   icon: '🐮', owner: 'juniper', hours: [8, 16], special: ['animals'],
                 sells: [{ id: 'gnome', price: 500 }] },
    bait:      { name: 'Bait & Bobber',  icon: '🎣', owner: 'pip',     hours: [7, 19], special: ['rod'],
                 sells: [{ id: 'cookie' }, { id: 'hat_top', price: 800 }] },
  };
  PF.BACKPACK_PRICE = 2000;
  PF.ROD_LEVELS = [null, { price: 500 }, { price: 1500 }, { price: 4000 }];
})();
