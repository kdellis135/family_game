/*
 * PUDDLEWICK FARM: saving and loading farms.
 *
 *  - 3 farm slots in this browser (localStorage), autosaved every night, plus "Save now" in the pause menu.
 *  - Export: downloads the farm as a .json file. Import: loads such a file into a slot.
 *    That's how a farm moves to another computer, or gets backed up.
 *  - Online: the HOST's farm is the one everybody plays. Joining players don't need a save.
 *
 * 🔧 CHANGING THE SAVE FORMAT LATER
 *   1. Bump SAVE_VERSION below.
 *   2. Add a step to MIGRATIONS that upgrades a save from the previous version, e.g.
 *        2: data => { data.state.newThing = data.state.newThing || 0; return data; },
 *   Adding new items, crops, villagers, quests, bundles or areas usually needs NO migration:
 *   E.normalize() fills in anything missing when a farm loads, and quietly drops items that no longer exist.
 */
window.PF = window.PF || {};
(function () {
  'use strict';
  const SAVE_VERSION = 1;
  const GAME = 'puddlewick-farm';
  const KEY = slot => `puddlewickFarm.save.slot${slot}`;

  // version -> function that upgrades data FROM (version - 1) TO version
  const MIGRATIONS = {
    // 2: data => { /* example: data.state.stars = data.state.stars || 0; */ return data; },
  };

  function wrap(state) {
    return {
      game: GAME, version: SAVE_VERSION, savedAt: Date.now(),
      meta: {
        farmName: state.farmName, day: state.day, season: state.season, year: state.year, money: state.money,
        farmers: state.farmers.map(f => ({ name: f.name, avatar: f.avatar, color: f.color })),
        pet: { kind: state.pet.kind, name: state.pet.name },
      },
      state,
    };
  }

  function migrate(data) {
    if (!data || data.game !== GAME || !data.state) throw new Error('This is not a Puddlewick Farm save file.');
    let v = data.version || 1;
    if (v > SAVE_VERSION) throw new Error('This save is from a newer version of the game. Update the game first!');
    while (v < SAVE_VERSION) {
      v++;
      if (MIGRATIONS[v]) data = MIGRATIONS[v](data);
      data.version = v;
    }
    return data;
  }

  const Save = PF.Save = {
    VERSION: SAVE_VERSION,
    slot: null,           // the slot this farm saves into (host / local only)
    lastSaved: 0,

    list() {
      const out = [];
      for (let i = 1; i <= PF.CONFIG.saveSlots; i++) {
        try {
          const raw = localStorage.getItem(KEY(i));
          if (!raw) { out.push(null); continue; }
          const d = JSON.parse(raw);
          out.push({ slot: i, meta: d.meta, savedAt: d.savedAt, version: d.version });
        } catch (e) { out.push({ slot: i, broken: true }); }
      }
      return out;
    },
    read(slot) {
      const raw = localStorage.getItem(KEY(slot));
      if (!raw) return null;
      return migrate(JSON.parse(raw));
    },
    write(slot, data) {
      localStorage.setItem(KEY(slot), JSON.stringify(data));
    },
    remove(slot) { localStorage.removeItem(KEY(slot)); },

    // save the running farm (host or local only)
    saveNow() {
      if (!PF.E.isAuth() || !Save.slot || !PF.E.S) return false;
      try {
        Save.write(Save.slot, wrap(PF.E.serialize()));
        Save.lastSaved = Date.now();
        return true;
      } catch (e) {
        console.error(e);
        FX.toast('⚠️ Could not save (browser storage is full?). Try Export save.');
        return false;
      }
    },

    // download a slot (or the running farm) as a .json file
    exportFile(slot) {
      let data;
      if (slot == null) data = wrap(PF.E.serialize());
      else data = JSON.parse(localStorage.getItem(KEY(slot)));
      if (!data) return;
      const name = (data.meta.farmName || 'farm').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `puddlewick-${name}-y${data.meta.year}-${PF.SEASONS[data.meta.season].id}-d${data.meta.day}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },

    // read a file the player picked; resolves to the (migrated) save data
    importFile(file) {
      return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => {
          try {
            const data = migrate(JSON.parse(r.result));
            PF.E.load(data.state);            // make sure it really loads before accepting it
            resolve(data);
          } catch (e) { reject(e); }
        };
        r.onerror = () => reject(new Error('Could not read the file'));
        r.readAsText(file);
      });
    },
    wrap, migrate,
  };
})();
