// Global game context. Systems attach themselves here so modules can reach each other
// without circular imports.
export const G = {
  // three
  renderer: null, scene: null, camera: null,
  // systems
  input: null, audio: null, music: null, world: null, sky: null, col: null,
  chars: null, vehicles: null, traffic: null, peds: null, police: null, combat: null,
  particles: null, pickups: null, props: null, interiors: null,
  player: null, cam: null, hud: null, menus: null, missions: null, story: null,
  economy: null, activities: null, save: null, cutscene: null,
  // state
  mode: 'boot', // boot | menu | intro | play | paused | cutscene | dead
  paused: false,
  time: 0,        // real seconds elapsed in play
  dt: 0,
  frame: 0,
  quality: null,
  isTouch: false,
  settings: {
    quality: 'auto', master: 0.8, music: 0.6, sfx: 0.9, voice: 1.0, sens: 1.0, invertY: false, shake: true, radio: true,
  },
  debug: {},
};
if (typeof window !== 'undefined') window.__G = G;
