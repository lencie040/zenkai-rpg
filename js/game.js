// ゲーム全体で共有するもの (各モジュールがここに自分を登録する)
export const G = {
  model: null, // data.js の buildModel
  uni: null, // universe.js の buildUniverse
  scene: null,
  camera: null,
  renderer: null,
  player: null,
  rig: null,
  world: null, // 星の表示 (planets.js)
  mons: null,
  npcs: null,
  combat: null,
  fx: null,
  net: null,
  ui: null,
  input: null,
  audio: null,
  save: null,
  quests: null,
  events: null,
  time: 0, // 経過秒
  uid: Math.random().toString(36).slice(2, 10), // この接続の id
  danId: '䥚',
  planet: null, // 今いる星 (universe の planet)
  paused: false,
  quality: 'mid',
};
