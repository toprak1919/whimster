'use strict';

/* ============================================================
   WHIMSTER — an UNDERTALE-style game (original fan homage)
   v3: overworld exploration + encounter → battle + outcomes
   ============================================================ */

const cvs = document.getElementById('game');
const ctx = cvs.getContext('2d');
const W = 640, H = 480;

const FONT     = '15px "Press Start 2P", monospace';
const FONT_SM  = '10px "Press Start 2P", monospace';
const FONT_BIG = '30px "Press Start 2P", monospace';

/* ---------------- audio ---------------- */
let actx = null;
function initAudio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
}
function noteAt(freq, t, dur = 0.1, type = 'square', vol = 0.1) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function beep(freq, dur = 0.06, type = 'square', vol = 0.12, slide = 0) {
  if (!actx) return;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, actx.currentTime);
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), actx.currentTime + dur);
  g.gain.setValueAtTime(vol, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(); o.stop(actx.currentTime + dur);
}
const sfx = {
  blip:    () => beep(520, 0.04, 'square', 0.05),
  move:    () => beep(660, 0.05, 'square', 0.08),
  confirm: () => beep(880, 0.08, 'square', 0.10),
  cancel:  () => beep(440, 0.06, 'square', 0.08),
  slash:   () => beep(320, 0.16, 'sawtooth', 0.14, -200),
  hitEnemy:() => beep(180, 0.20, 'square', 0.14, -80),
  hurt:    () => beep(140, 0.22, 'sawtooth', 0.16, -60),
  heal:    () => { beep(700, 0.09, 'sine', 0.12); setTimeout(() => beep(1050, 0.12, 'sine', 0.12), 90); },
  spare:   () => { beep(600, 0.1, 'sine', 0.12); setTimeout(() => beep(900, 0.14, 'sine', 0.12), 110); },
  crack:   () => beep(220, 0.25, 'sawtooth', 0.2, -120),
  shatter: () => { for (let i = 0; i < 5; i++) setTimeout(() => beep(600 - i * 90, 0.12, 'sawtooth', 0.1, -100), i * 35); },
  alert:   () => { beep(980, 0.09, 'square', 0.16); setTimeout(() => beep(980, 0.09, 'square', 0.16), 120); },
  save:    () => { beep(880, 0.1, 'sine', 0.12); setTimeout(() => beep(1320, 0.18, 'sine', 0.12), 100); },
};
function victoryJingle() {
  if (!actx) return;
  const t = actx.currentTime + 0.05;
  [[72, 0], [76, 0.13], [79, 0.26], [84, 0.42]].forEach(([m, d]) =>
    noteAt(NFREQ(m), t + d, d > 0.3 ? 0.5 : 0.14, 'square', 0.09));
}
function gameOverSting() {
  if (!actx) return;
  const t = actx.currentTime + 0.1;
  [[64, 0], [60, 0.4], [55, 0.8], [48, 1.2]].forEach(([m, d]) =>
    noteAt(NFREQ(m), t + d, 0.45, 'triangle', 0.14));
}

/* -------- music (tiny chiptune sequencer, 2 tracks) -------- */
const NFREQ = m => 440 * Math.pow(2, (m - 69) / 12);
const _ = null;
const BATTLE_MELODY = [
  69,_,72,_, 76,_,74,72, 71,_,72,_, 69,_,_,_,
  65,_,69,_, 72,_,71,69, 67,_,69,_, 65,_,_,_,
  64,_,67,_, 72,_,71,67, 76,_,74,_, 72,_,_,_,
  67,_,71,_, 74,_,72,71, 69,_,67,_, 64,_,62,_,
];
const bassBar = r => [r, r + 12, r, r + 7, r, r + 12, r, r + 7];
const BATTLE_BASS = [...bassBar(45), ...bassBar(41), ...bassBar(48), ...bassBar(43)];
const WORLD_MELODY = [
  69,_,_,_, 72,_,_,_, 74,_,_,_, 76,_,_,_,
  74,_,72,_, 69,_,_,_, _,_,_,_, _,_,_,_,
  67,_,_,_, 69,_,_,_, 72,_,_,_, 69,_,_,_,
  64,_,67,_, 69,_,_,_, _,_,_,_, _,_,_,_,
];
const WORLD_BASS = [45, 45, 41, 41, 48, 48, 43, 43];
const TRACK_BATTLE = { id: 'battle', melody: BATTLE_MELODY, step: 0.115, dur: 0.11 };
const TRACK_WORLD  = { id: 'world',  melody: WORLD_MELODY,  step: 0.16,  dur: 0.15 };

let musicOn = true, musicStarted = false, musicNext = 0, musicStep = 0, lastTrackId = null;

function currentTrack() {
  if (mode === 'battle') {
    if (state === 'dying' || state === 'dust' || enemy.dead) return null;
    return TRACK_BATTLE;
  }
  if (['encounter', 'doorFade', 'theEnd'].includes(worldState)) return null;
  return TRACK_WORLD;
}

function tickMusic() {
  if (!actx || !musicOn) return;
  const tr = currentTrack();
  if (!tr) { musicStarted = false; return; }
  if (tr.id !== lastTrackId) { lastTrackId = tr.id; musicStarted = false; }
  if (!musicStarted) { musicStarted = true; musicNext = actx.currentTime + 0.05; musicStep = 0; }
  while (musicNext < actx.currentTime + 0.15) {
    const m = tr.melody[musicStep];
    if (m != null) noteAt(NFREQ(m), musicNext, tr.dur, 'square', 0.036);
    if (tr.id === 'battle') {
      if (musicStep % 2 === 0) noteAt(NFREQ(BATTLE_BASS[(musicStep / 2) % 32]), musicNext, 0.2, 'triangle', 0.11);
    } else {
      if (musicStep % 8 === 0) noteAt(NFREQ(WORLD_BASS[(musicStep / 8) % 8]), musicNext, 0.9, 'triangle', 0.09);
    }
    musicNext += tr.step;
    musicStep = (musicStep + 1) % 64;
  }
}

/* ---------------- input ---------------- */
const keys = {};
window.addEventListener('keydown', e => {
  initAudio();
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  if (!keys[e.key]) handleKey(e.key);
  keys[e.key] = true;
});
window.addEventListener('keyup', e => { keys[e.key] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const isConfirm = k => k === 'z' || k === 'Z' || k === 'Enter';
const isCancel  = k => k === 'x' || k === 'X' || k === 'Shift';

/* ============================================================
   SHARED STATE
   ============================================================ */
let mode;           // 'world' | 'battle'
let frame = 0;

const player = { name: 'HERO', hp: 20, maxHp: 20, x: 0, y: 0, invuln: 0 };
const enemy  = {
  name: 'WHIMSTER', hp: 60, maxHp: 60,
  x: 320, y: 70, spareable: false, dead: false,
};
let whimState;      // 'hostile' | 'friendly' | 'dead'
let mercyActs, inventory;

/* ============================================================
   OVERWORLD STATE
   ============================================================ */
const FLOOR = { x: 40, y: 60, w: 560, h: 360 };       // walkable area
const DOOR  = { y1: 210, y2: 262 };                    // opening in right wall
const SAVE_POS = { x: 110, y: 140 };
const SIGN_POS = { x: 250, y: 44 };
const PLAYER_SIZE = { w: 24, h: 32 };

let worldState;     // 'walk' | 'dialog' | 'encounter' | 'doorFade' | 'theEnd'
const world = { px: 0, py: 0, dir: 'down', walkT: 0, moving: false, grace: 0, flash: 0, introT: 0, fade: 0 };
const wWhim = { x: 0, y: 0, tx: 0, ty: 0, t: 0 };      // top-left of 56px sprite
let dialogLines, dialogIdx, dialogCb;
let leaves = [];
let decor = { pebbles: [], cracks: [], motes: [] };
const PUDDLES = [
  { x: 470, y: 352, rx: 36, ry: 12 },
  { x: 150, y: 378, rx: 22, ry: 8 },
];
const TORCHES = [130, 480];

function newGame() {
  mode = 'world';
  worldState = 'walk';
  whimState = 'hostile';
  player.hp = player.maxHp;
  enemy.hp = enemy.maxHp; enemy.spareable = false; enemy.dead = false;
  mercyActs = new Set();
  inventory = [
    { name: 'Bandage',    heal: 10 },
    { name: 'Spider Bun', heal: 12 },
    { name: 'Bscotch Pie',heal: 99 },
  ];
  world.px = 70; world.py = 290; world.dir = 'right';
  world.walkT = 0; world.grace = 0; world.flash = 0; world.introT = 0; world.fade = 0;
  wWhim.x = 440; wWhim.y = 220; wWhim.tx = 440; wWhim.ty = 220; wWhim.t = 0;
  dialogLines = null; dialogCb = null;
  // red leaf patch (precomputed so it doesn't flicker)
  leaves = [];
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
    leaves.push({
      x: 330 + Math.cos(a) * r * 78, y: 265 + Math.sin(a) * r * 38,
      c: ['#c0392b', '#96281b', '#d35400'][i % 3],
    });
  }
  // scenery details (precomputed so they don't flicker)
  decor = { pebbles: [], cracks: [], motes: [] };
  for (let i = 0; i < 16; i++) {
    decor.pebbles.push({
      x: FLOOR.x + 15 + Math.random() * (FLOOR.w - 30),
      y: FLOOR.y + 30 + Math.random() * (FLOOR.h - 45),
      s: 2 + Math.random() * 3,
      c: ['#3a2a55', '#453263', '#2e2044'][i % 3],
    });
  }
  for (let i = 0; i < 3; i++) {
    let cx = FLOOR.x + 60 + Math.random() * (FLOOR.w - 120);
    let cy = FLOOR.y + 50 + Math.random() * (FLOOR.h - 100);
    const pts = [[cx, cy]];
    for (let j = 0; j < 4; j++) {
      cx += (Math.random() - 0.5) * 55;
      cy += (Math.random() - 0.5) * 32;
      pts.push([cx, cy]);
    }
    decor.cracks.push(pts);
  }
  for (let i = 0; i < 18; i++) {
    decor.motes.push({
      x: 60 + Math.random() * 520, y: 70 + Math.random() * 330,
      ph: Math.random() * 6.28, amp: 6 + Math.random() * 10,
      spd: 0.004 + Math.random() * 0.008,
    });
  }
  musicStarted = false;
}

function showDialog(lines, cb) {
  worldState = 'dialog';
  dialogLines = lines;
  dialogIdx = 0;
  dialogCb = cb || null;
  tw.text = lines[0]; tw.i = 0; tw.cb = null;
}

/* ---------------- overworld update ---------------- */
function playerCenter() { return { x: world.px + 12, y: world.py + 16 }; }
function whimCenter()   { return { x: wWhim.x + 28, y: wWhim.y + 30 }; }

function updateWorld() {
  if (world.grace > 0) world.grace--;
  if (world.flash > 0) world.flash--;
  wWhim.t++;

  // one-time intro text
  if (world.introT >= 0) {
    world.introT++;
    if (world.introT > 25 && worldState === 'walk') {
      world.introT = -1;
      showDialog(['* (You enter a damp room.)', '* (Something is sniffling\n  nearby.)']);
    }
  }

  if (worldState === 'dialog') { twUpdate(); return; }

  if (worldState === 'encounter') {
    world.encT++;
    if (world.encT === 1) sfx.alert();
    if (world.encT === 34 || world.encT === 48 || world.encT === 62) beep(740, 0.07, 'square', 0.12);
    if (world.encT > 74) enterBattle();
    return;
  }

  if (worldState === 'doorFade') {
    world.fade = Math.min(1, world.fade + 0.025);
    if (world.fade >= 1) worldState = 'theEnd';
    return;
  }

  if (worldState !== 'walk') return;

  // --- player movement ---
  const sp = 2.3;
  let mx = 0, my = 0;
  if (keys['ArrowLeft'])  mx -= 1;
  if (keys['ArrowRight']) mx += 1;
  if (keys['ArrowUp'])    my -= 1;
  if (keys['ArrowDown'])  my += 1;
  world.moving = mx !== 0 || my !== 0;
  if (world.moving) {
    const inv = sp / Math.hypot(mx, my);
    world.px += mx * inv;
    world.py += my * inv;
    world.walkT++;
    if (mx < 0) world.dir = 'left';
    else if (mx > 0) world.dir = 'right';
    else if (my < 0) world.dir = 'up';
    else world.dir = 'down';
  }

  // clamp to room; the door opening lets you pass the right wall
  const feetY = world.py + PLAYER_SIZE.h / 2;
  const inDoorLane = feetY > DOOR.y1 && feetY < DOOR.y2;
  const maxX = inDoorLane ? W - PLAYER_SIZE.w : FLOOR.x + FLOOR.w - PLAYER_SIZE.w;
  world.px = Math.max(FLOOR.x, Math.min(maxX, world.px));
  world.py = Math.max(FLOOR.y, Math.min(FLOOR.y + FLOOR.h - PLAYER_SIZE.h, world.py));

  // door threshold
  if (world.px > FLOOR.x + FLOOR.w - 18) {
    if (whimState === 'hostile') {
      world.px = FLOOR.x + FLOOR.w - 40;
      showDialog(['* (Something soggy is blocking\n  the doorway from the\n  other side.)']);
      return;
    } else {
      worldState = 'doorFade';
      world.fade = 0;
      return;
    }
  }

  // --- WHIMSTER behaviour ---
  if (whimState === 'hostile') {
    const pc = playerCenter(), wc = whimCenter();
    const d = Math.hypot(pc.x - wc.x, pc.y - wc.y);
    if (d < 170) {          // it noticed you — drifts toward you
      wWhim.tx = pc.x - 28; wWhim.ty = pc.y - 30;
    } else if (wWhim.t % 90 === 0) {
      wWhim.tx = 360 + Math.random() * 180;
      wWhim.ty = 130 + Math.random() * 200;
    }
    const spd = d < 170 ? 0.95 : 0.5;
    wWhim.x += Math.sign(wWhim.tx - wWhim.x) * Math.min(spd, Math.abs(wWhim.tx - wWhim.x));
    wWhim.y += Math.sign(wWhim.ty - wWhim.y) * Math.min(spd, Math.abs(wWhim.ty - wWhim.y));
    // contact → encounter!
    if (d < 40 && world.grace <= 0) {
      worldState = 'encounter';
      world.encT = 0;
    }
  } else if (whimState === 'friendly') {
    // hovers politely beside the door
    wWhim.x += (505 - wWhim.x) * 0.03;
    wWhim.y += (130 - wWhim.y) * 0.03;
  }
}

function tryInteract() {
  const pc = playerCenter();
  const near = (x, y, r) => Math.hypot(pc.x - x, pc.y - y) < r;

  if (near(SAVE_POS.x, SAVE_POS.y, 46)) {
    player.hp = player.maxHp;
    sfx.save();
    showDialog(['* (The sound of dripping water\n  fills you with determination.)', '* HP fully restored.']);
    return;
  }
  if (near(SIGN_POS.x, SIGN_POS.y + 20, 50)) {
    showDialog(['* (Beware of the weeping ghost.)', '* (...it just wants attention.)']);
    return;
  }
  const wc = whimCenter();
  if (whimState === 'friendly' && near(wc.x, wc.y, 60)) {
    showDialog(['* WHIMSTER: thanks for being\n  nice to me...', '* WHIMSTER: you can go on\n  ahead now... friend...']);
    return;
  }
  if (whimState === 'dead' && near(wc.x, wc.y, 50)) {
    showDialog(["* (It's a pile of dust.)", '* (...)']);
    return;
  }
}

function worldKey(k) {
  if (worldState === 'dialog') {
    if (isConfirm(k)) {
      if (!twDone()) { tw.i = tw.text.length; return; }
      dialogIdx++;
      if (dialogIdx < dialogLines.length) {
        tw.text = dialogLines[dialogIdx]; tw.i = 0;
      } else {
        worldState = 'walk';
        dialogLines = null;
        if (dialogCb) { const cb = dialogCb; dialogCb = null; cb(); }
      }
    }
    return;
  }
  if (worldState === 'walk' && isConfirm(k)) tryInteract();
}

/* ---------------- encounter transition ---------------- */
function enterBattle() {
  mode = 'battle';
  resetBattle();
}

function exitBattle(outcome) {
  if (outcome === 'spare') { whimState = 'friendly'; victoryJingle(); }
  if (outcome === 'kill')  { whimState = 'dead'; }
  if (outcome === 'flee')  { world.grace = 160; }
  mode = 'world';
  worldState = 'walk';
  world.flash = 26;
  musicStarted = false;
}

/* ============================================================
   BATTLE STATE (mostly v2, wired into the world)
   ============================================================ */
const BOX_WIDE = { x: 33,  y: 250, w: 574, h: 140 };
const BOX_SQ   = { x: 245, y: 245, w: 150, h: 150 };
const box = { ...BOX_WIDE };

function lerpBox(target, t = 0.22) {
  box.x += (target.x - box.x) * t;
  box.y += (target.y - box.y) * t;
  box.w += (target.w - box.w) * t;
  box.h += (target.h - box.h) * t;
  const done = Math.abs(box.w - target.w) < 2 && Math.abs(box.x - target.x) < 2;
  if (done) Object.assign(box, target);
  return done;
}

let state, timer, turnCount, menuIndex, subIndex, subType, subItems;
let dodgeTimer, pattern, bubbleText, shakeX, shakeMag;
let targetCursor, targetDir, attackDmg, attackMiss, playerMoving;
let dmgNums, particles, bullets, shards, trail;

const ACTS = ['Check', 'Compliment', 'Joke', 'Dance'];
const ACT_TEXT = {
  Check:      '* WHIMSTER - ATK 4 DEF 1\n* A weepy jellyghost. It really\n  wants you to notice its hat.',
  Compliment: "* You compliment WHIMSTER's\n  tiny hat.\n* It wobbles, flattered.",
  Joke:       '* You tell a joke about spooky\n  weather.\n* WHIMSTER snorts ectoplasm.',
  Dance:      '* You do a little dance.\n* WHIMSTER sways along,\n  glowing faintly.',
};
const ACT_TEXT_AGAIN = {
  Compliment: '* You compliment the hat again.\n* WHIMSTER is glowing so hard\n  it might evaporate.',
  Joke:       '* You tell ANOTHER weather joke.\n* WHIMSTER wheezes. "stop...\n  i can only take so much..."',
  Dance:      '* You bust out your secret move.\n* WHIMSTER tries to copy it\n  and turns briefly inside out.',
};
const IDLE_LINES = [
  '* WHIMSTER drips quietly.',
  '* The air smells like rain\n  and static.',
  '* WHIMSTER is fussing with\n  its hat.',
  '* A faint humming fills\n  the room.',
  '* WHIMSTER is practicing\n  its next pattern.',
];
const BUBBLES = [
  'oh... a human...',
  'my bullets are kind\nof drippy... sorry...',
  'blue means hold\nstill... probably...',
  'is my hat okay...?',
  'i practiced this\npattern... watch...',
  'you can leave...\nif you want to...',
];
const BUBBLE_SPARE = 'you were nice\nto me...';
const BUBBLE_HURT  = "ow... okay...\nno more nice ghost...";

function resetBattle() {
  state = 'intro';
  timer = 0; turnCount = 0; menuIndex = 0; subIndex = 0;
  player.invuln = 0;
  bullets = []; dmgNums = []; particles = []; shards = []; trail = [];
  shakeX = 0; shakeMag = 0; playerMoving = false;
  Object.assign(box, BOX_WIDE);
  setMenuFlavor(enemy.hp < enemy.maxHp
    ? '* WHIMSTER remembers you.\n  It looks nervous!'
    : '* WHIMSTER drifts into view,\n  dripping softly!');
}

/* typewriter (shared by battle text and world dialog) */
const tw = { text: '', i: 0, cb: null };
function setMenuFlavor(text) { tw.text = text; tw.i = 0; tw.cb = null; }
function startText(text, cb) { state = 'text'; tw.text = text; tw.i = 0; tw.cb = cb; }
function twDone() { return tw.i >= tw.text.length; }
function twUpdate() {
  if (!twDone()) {
    tw.i++;
    const ch = tw.text[tw.i - 1];
    if (frame % 3 === 0 && ch && ch !== ' ' && ch !== '\n') sfx.blip();
  }
}

/* ---------------- key handling ---------------- */
function handleKey(k) {
  if (k === 'r' || k === 'R') { newGame(); return; }
  if (k === 'm' || k === 'M') { musicOn = !musicOn; musicStarted = false; return; }

  if (mode === 'world') { worldKey(k); return; }

  switch (state) {
    case 'menu': {
      if (k === 'ArrowLeft')  { menuIndex = (menuIndex + 3) % 4; sfx.move(); }
      if (k === 'ArrowRight') { menuIndex = (menuIndex + 1) % 4; sfx.move(); }
      if (isConfirm(k)) {
        sfx.confirm();
        if (menuIndex === 0) startTargeting();
        else openSub(['act', 'item', 'mercy'][menuIndex - 1]);
      }
      break;
    }
    case 'sub': {
      if (k === 'ArrowUp')   { subIndex = (subIndex + subItems.length - 1) % subItems.length; sfx.move(); }
      if (k === 'ArrowDown') { subIndex = (subIndex + 1) % subItems.length; sfx.move(); }
      if (isCancel(k)) { state = 'menu'; sfx.cancel(); }
      if (isConfirm(k)) { sfx.confirm(); chooseSub(); }
      break;
    }
    case 'target': {
      if (isConfirm(k)) lockAttack(false);
      break;
    }
    case 'text': {
      if (isConfirm(k)) {
        if (!twDone()) tw.i = tw.text.length;
        else if (tw.cb) { const cb = tw.cb; tw.cb = null; cb(); }
      }
      break;
    }
  }
}

/* ---------------- menus ---------------- */
function openSub(type) {
  subType = type; subIndex = 0; state = 'sub';
  if (type === 'act')   subItems = ACTS.slice();
  if (type === 'mercy') subItems = ['Spare', 'Flee'];
  if (type === 'item') {
    if (inventory.length === 0) {
      startText('* Your pockets are empty.', () => { state = 'menu'; });
      return;
    }
    subItems = inventory.map(i => i.name);
  }
}

function chooseSub() {
  const pick = subItems[subIndex];

  if (subType === 'act') {
    let text;
    if (pick !== 'Check' && mercyActs.has(pick) && ACT_TEXT_AGAIN[pick]) {
      text = ACT_TEXT_AGAIN[pick];
    } else {
      text = ACT_TEXT[pick];
    }
    if (pick !== 'Check') {
      mercyActs.add(pick);
      if (mercyActs.size >= 3 && !enemy.spareable) {
        enemy.spareable = true;
        text += '\n* WHIMSTER is smiling.';
      }
    }
    startText(text, startEnemyTurn);
  }

  if (subType === 'item') {
    const item = inventory.splice(subIndex, 1)[0];
    const before = player.hp;
    player.hp = Math.min(player.maxHp, player.hp + item.heal);
    sfx.heal();
    const gained = player.hp - before;
    dmgNums.push({ x: 350, y: 378, txt: '+' + gained, color: '#0f0', t: 0 });
    for (let i = 0; i < 10; i++) {
      particles.push({ x: 320 + Math.random() * 80, y: 400, vx: (Math.random() - 0.5) * 1.2,
                       vy: -0.8 - Math.random(), t: 60, color: '#0f0' });
    }
    const line = player.hp === player.maxHp
      ? `* You ate the ${item.name}.\n* Your HP was maxed out!`
      : `* You ate the ${item.name}.\n* You recovered ${gained} HP!`;
    startText(line, startEnemyTurn);
  }

  if (subType === 'mercy') {
    if (pick === 'Flee') {
      sfx.spare();
      startText('* You got away safely!\n* ...It is probably still\n  following you.', () => exitBattle('flee'));
    } else if (enemy.spareable) {
      sfx.spare();
      startText('* YOU WON!\n* You earned 0 EXP\n  and 20 gold.', () => exitBattle('spare'));
    } else {
      startText("* You spared WHIMSTER.\n* But it doesn't seem ready\n  to accept it yet...", startEnemyTurn);
    }
  }
}

/* ---------------- FIGHT ---------------- */
function startTargeting() {
  state = 'target';
  targetCursor = box.x + 12;
  targetDir = 1;
  attackMiss = false;
}

function lockAttack(missed) {
  const center = box.x + box.w / 2;
  const half = box.w / 2 - 14;
  const acc = missed ? 0 : Math.max(0, 1 - Math.abs(targetCursor - center) / half);
  attackMiss = missed || acc < 0.08;
  attackDmg = attackMiss ? 0 : Math.max(1, Math.round((9 + Math.random() * 5) * (0.4 + acc * 1.3)));
  state = 'attack';
  timer = 0;
  if (!attackMiss) sfx.slash();
}

/* ---------------- enemy turn ---------------- */
function startEnemyTurn() {
  state = 'preDodge';
  timer = 0;
  bullets = [];
  if (enemy.spareable) bubbleText = BUBBLE_SPARE;
  else if (enemy.hp < enemy.maxHp * 0.4) bubbleText = BUBBLE_HURT;
  else bubbleText = BUBBLES[turnCount % BUBBLES.length];
}

const speedMul  = () => (1 + Math.min(0.5, turnCount * 0.05)) * (enemy.spareable ? 0.75 : 1);
const interval  = f  => Math.round(f * (enemy.spareable ? 1.6 : 1));

function startDodge() {
  state = 'dodge';
  dodgeTimer = 0;
  pattern = turnCount % 6;
  player.x = box.x + box.w / 2;
  player.y = box.y + box.h / 2;
  trail = [];
  if (pattern === 2) {
    const n = enemy.spareable ? 4 : 5 + Math.min(3, Math.floor(turnCount / 6));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2 * speedMul();
      bullets.push({ x: box.x + 20 + Math.random() * (box.w - 40),
                     y: box.y + 20 + Math.random() * (box.h - 40),
                     vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 6, bounce: true });
    }
  }
}

function endDodge() {
  bullets = [];
  state = 'postDodge';
}

function afterDodge() {
  turnCount++;
  const lines = IDLE_LINES.slice();
  if (enemy.spareable) lines.push('* WHIMSTER is smiling at you.\n* It seems ready to be spared.');
  if (enemy.hp < enemy.maxHp * 0.35) lines.push('* WHIMSTER is wobbling.\n  It looks tired.');
  setMenuFlavor(lines[Math.floor(Math.random() * lines.length)]);
  state = 'menu';
  menuIndex = 0;
}

/* ---------------- bullet patterns ---------------- */
function spawnBullets() {
  const t = dodgeTimer, sm = speedMul();

  if (pattern === 0) {
    if (t % interval(10) === 0) {
      bullets.push({ x: box.x + 10 + Math.random() * (box.w - 20), y: box.y + 6,
                     vx: (Math.random() - 0.5) * 0.6, vy: (1.6 + Math.random() * 1.2) * sm, r: 5, drop: true });
    }
  } else if (pattern === 1) {
    if (t % interval(24) === 0) {
      const side = Math.floor(Math.random() * 4);
      let x, y;
      if (side === 0) { x = box.x + Math.random() * box.w; y = box.y + 6; }
      if (side === 1) { x = box.x + Math.random() * box.w; y = box.y + box.h - 6; }
      if (side === 2) { x = box.x + 6; y = box.y + Math.random() * box.h; }
      if (side === 3) { x = box.x + box.w - 6; y = box.y + Math.random() * box.h; }
      const a = Math.atan2(player.y - y, player.x - x);
      bullets.push({ x, y, vx: Math.cos(a) * 2.1 * sm, vy: Math.sin(a) * 2.1 * sm, r: 5 });
    }
  } else if (pattern === 3) {
    if (t % interval(7) === 0) {
      const cx = box.x + box.w / 2, cy = box.y + 14;
      const a = t * 0.19;
      for (const off of [0, Math.PI * 0.66, Math.PI * 1.33]) {
        bullets.push({ x: cx, y: cy, vx: Math.cos(a + off) * 1.7 * sm,
                       vy: (Math.abs(Math.sin(a + off)) * 1.7 + 0.4) * sm, r: 5 });
      }
    }
  } else if (pattern === 4) {
    if (t % interval(55) === 0) {
      const wave = Math.floor(t / interval(55));
      const fromTop = wave % 2 === 0;
      const y = fromTop ? box.y + 8 : box.y + box.h - 8;
      const vy = (fromTop ? 1.4 : -1.4) * sm;
      if (wave % 4 === 3) {
        const gapX = box.x + 25 + Math.random() * (box.w - 50);
        for (let x = box.x + 12; x < box.x + box.w - 6; x += 16) {
          if (Math.abs(x - gapX) < 26) continue;
          bullets.push({ x, y, vx: 0, vy, r: 5 });
        }
      } else {
        for (let x = box.x + 12; x < box.x + box.w - 6; x += 18) {
          bullets.push({ x, y, vx: 0, vy, r: 5, blue: true });
        }
      }
    }
  } else if (pattern === 5) {
    if (t % interval(70) === 10) {
      const fromRight = Math.floor(t / interval(70)) % 2 === 0;
      const x = fromRight ? box.x + box.w + 12 : box.x - 12;
      const vx = (fromRight ? -2.1 : 2.1) * sm;
      const gapY = box.y + 30 + Math.random() * (box.h - 60);
      for (let y = box.y + 10; y < box.y + box.h - 4; y += 14) {
        if (Math.abs(y - gapY) < 26) continue;
        bullets.push({ x, y, vx, vy: 0, r: 5, wall: true });
      }
    }
  }
}

function updateBullets() {
  for (const b of bullets) {
    b.x += b.vx; b.y += b.vy;
    if (b.bounce) {
      if (b.x < box.x + b.r + 4 || b.x > box.x + box.w - b.r - 4) b.vx *= -1;
      if (b.y < box.y + b.r + 4 || b.y > box.y + box.h - b.r - 4) b.vy *= -1;
    }
  }
  bullets = bullets.filter(b =>
    b.bounce || (b.x > box.x - 40 && b.x < box.x + box.w + 40 && b.y > box.y - 40 && b.y < box.y + box.h + 40));

  if (player.invuln <= 0) {
    for (const b of bullets) {
      if (b.blue && !playerMoving) continue;
      const dx = b.x - player.x, dy = b.y - player.y;
      if (dx * dx + dy * dy < (b.r + 6) * (b.r + 6)) {
        player.hp -= 3;
        player.invuln = 55;
        shakeMag = 8;
        sfx.hurt();
        dmgNums.push({ x: player.x, y: player.y - 14, txt: '3', color: '#f00', t: 0 });
        if (player.hp <= 0) { player.hp = 0; die(); }
        break;
      }
    }
  }
}

/* ---------------- death ---------------- */
function die() {
  state = 'dying';
  timer = 0;
  bullets = [];
  musicStarted = false;
}

/* ============================================================
   UPDATE
   ============================================================ */
function update() {
  frame++;
  tickMusic();

  if (mode === 'world') { updateWorld(); return; }

  timer++;
  if (player.invuln > 0) player.invuln--;
  shakeX *= 0.8;
  shakeMag *= 0.86;

  for (const d of dmgNums) { d.t++; d.y -= 0.6; }
  dmgNums = dmgNums.filter(d => d.t < 55);
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vy -= 0.02; p.t++; }
  particles = particles.filter(p => p.t < 130);

  switch (state) {
    case 'intro':
      if (timer > 55) state = 'menu';
      break;

    case 'menu':
    case 'text':
      lerpBox(BOX_WIDE);
      twUpdate();
      break;

    case 'sub':
      lerpBox(BOX_WIDE);
      break;

    case 'target':
      targetCursor += 7 * targetDir;
      if (targetCursor > box.x + box.w - 12) lockAttack(true);
      break;

    case 'attack':
      if (timer === 18 && !attackMiss) {
        enemy.hp -= attackDmg;
        shakeX = 10;
        sfx.hitEnemy();
        dmgNums.push({ x: enemy.x, y: enemy.y - 10, txt: String(attackDmg), color: '#fff', t: 0 });
        if (enemy.hp <= enemy.maxHp * 0.25 && enemy.hp > 0) enemy.spareable = true;
      }
      if (timer === 18 && attackMiss) {
        dmgNums.push({ x: enemy.x, y: enemy.y - 10, txt: 'MISS', color: '#888', t: 0 });
      }
      if (timer > 75) {
        if (enemy.hp <= 0) startDust();
        else startEnemyTurn();
      }
      break;

    case 'dust':
      if (timer > 130) {
        startText('* You won!\n* You earned 33 EXP\n  and 60 gold.', () => exitBattle('kill'));
      }
      break;

    case 'preDodge': {
      const done = lerpBox(BOX_SQ);
      if (done && timer > 95) startDodge();
      break;
    }

    case 'dodge': {
      dodgeTimer++;
      const sp = 2.4;
      let mx = 0, my = 0;
      if (keys['ArrowLeft'])  mx -= 1;
      if (keys['ArrowRight']) mx += 1;
      if (keys['ArrowUp'])    my -= 1;
      if (keys['ArrowDown'])  my += 1;
      playerMoving = mx !== 0 || my !== 0;
      if (playerMoving) {
        const inv = sp / Math.hypot(mx, my);
        player.x += mx * inv;
        player.y += my * inv;
      }
      player.x = Math.max(box.x + 10, Math.min(box.x + box.w - 10, player.x));
      player.y = Math.max(box.y + 10, Math.min(box.y + box.h - 10, player.y));
      trail.push({ x: player.x, y: player.y });
      if (trail.length > 10) trail.shift();
      spawnBullets();
      updateBullets();
      if (dodgeTimer > 440) endDodge();
      break;
    }

    case 'postDodge':
      if (lerpBox(BOX_WIDE)) afterDodge();
      break;

    case 'dying':
      if (timer === 50) sfx.crack();
      if (timer === 100) {
        sfx.shatter();
        gameOverSting();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          shards.push({ x: player.x, y: player.y,
                        vx: Math.cos(a) * (1.8 + Math.random()), vy: Math.sin(a) * 2 - 1.8 });
        }
      }
      if (timer > 100) for (const s of shards) { s.x += s.vx; s.y += s.vy; s.vy += 0.12; }
      break;
  }
}

function startDust() {
  state = 'dust';
  timer = 0;
  enemy.dead = true;
  musicStarted = false;
  const g = spriteGeom();
  for (let r = 0; r < ENEMY_SPRITE.length; r += 2) {
    for (let c = 0; c < ENEMY_SPRITE[r].length; c += 2) {
      if (ENEMY_SPRITE[r][c] !== '.') {
        particles.push({
          x: g.x + c * g.s, y: g.y + r * g.s,
          vx: (Math.random() - 0.5) * 0.8, vy: -0.4 - Math.random() * 0.8, t: 0, color: '#fff',
        });
      }
    }
  }
}

/* ============================================================
   SPRITES
   ============================================================ */

const ENEMY_SPRITE = [
  '.......hhh......',
  '.......hhh......',
  '.....hhhhhhh....',
  '....wwwwwwww....',
  '..wwwwwwwwwwww..',
  '.wwwwwwwwwwwwww.',
  '.wwwwwwwwwwwwww.',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwww',
  'wwppwwwwwwwwppww',
  'wwppwwwwwwwwppww',
  'wwwwwwwwwwwwwwww',
  '.wwwwwwwwwwwwww.',
  '.wwwwwwwwwwwwww.',
  '..ww.www..ww.w..',
];
const PALETTE = { w: '#ffffff', k: '#000000', p: '#f49ac1', h: '#e8c545' };

const EYES = {
  normal: [[0, 0], [0, 1], [1, 0], [1, 1]],
  blink:  [[1, 0], [1, 1]],
  happy:  [[1, 0], [0, 1], [1, 2]],
};
const MOUTH = {
  normal: [[0, 1], [0, 2], [1, 1], [1, 2]],
  smile:  [[0, 0], [1, 1], [1, 2], [0, 3]],
};

/* draws WHIMSTER anywhere (battle + overworld) */
function drawWhimSprite(x, y, s, opts = {}) {
  const flash = opts.flash;
  for (let r = 0; r < ENEMY_SPRITE.length; r++) {
    for (let c = 0; c < ENEMY_SPRITE[r].length; c++) {
      const ch = ENEMY_SPRITE[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = flash && ch === 'w' ? '#ff7676' : PALETTE[ch];
      ctx.fillRect(x + c * s, y + r * s, s, s);
    }
  }
  const blinking = !opts.happy && frame % 170 < 10;
  const eyeShape = opts.happy ? EYES.happy : (blinking ? EYES.blink : EYES.normal);
  const mouthShape = opts.happy ? MOUTH.smile : MOUTH.normal;
  ctx.fillStyle = '#000';
  for (const [r, c] of eyeShape) {
    ctx.fillRect(x + (4 + c) * s, y + (7 + r) * s, s, s);
    ctx.fillRect(x + (10 + c) * s, y + (7 + r) * s, s, s);
  }
  for (const [r, c] of mouthShape) {
    ctx.fillRect(x + (6 + c) * s, y + (11 + r) * s, s, s);
  }
}

/* --- the human --- */
const P_PAL = { h: '#8a4b23', f: '#f0c090', k: '#101010', s: '#3558c8', t: '#c840b0', p: '#282838' };

const P_BODY_DOWN = [
  '...hhhhhh...',
  '..hhhhhhhh..',
  '..hhhhhhhh..',
  '..ffffffff..',
  '..fkffffkf..',
  '..ffffffff..',
  '...ffffff...',
  '..ssssssss..',
  '.fssssssssf.',
  '.fttttttttf.',
  '.fssssssssf.',
  '..ssssssss..',
  '...pppppp...',
];
const P_BODY_UP = [
  '...hhhhhh...',
  '..hhhhhhhh..',
  '..hhhhhhhh..',
  '..hhhhhhhh..',
  '..hhhhhhhh..',
  '..ffffffff..',
  '...ffffff...',
  '..ssssssss..',
  '.fssssssssf.',
  '.fttttttttf.',
  '.fssssssssf.',
  '..ssssssss..',
  '...pppppp...',
];
const P_BODY_SIDE = [
  '...hhhhhh...',
  '..hhhhhhhh..',
  '..hhhhhhhh..',
  '...hffffff..',
  '...hfffkff..',
  '...hffffff..',
  '....fffff...',
  '...ssssss...',
  '...ssssssf..',
  '...ttttttf..',
  '...ssssss...',
  '...ssssss...',
  '....pppp....',
];
const LEGS_DOWN = [
  ['...pp..pp...', '...pp..pp...', '..kk....kk..'],
  ['..pp....pp..', '..pp....pp..', '.kk......kk.'],
];
const LEGS_SIDE = [
  ['....pp.pp...', '....pp.pp...', '...kk...kk..'],
  ['.....ppp....', '.....ppp....', '....kkkk....'],
];

function drawSprite(rows, pal, x, y, s, flip = false) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[flip ? row.length - 1 - c : c];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x + c * s, y + r * s, s, s);
    }
  }
}

function drawPlayerSprite(x, y) {
  const s = 2;
  const legFrame = world.moving ? Math.floor(world.walkT / 9) % 2 : 0;
  let body, legs, flip = false;
  if (world.dir === 'down')  { body = P_BODY_DOWN; legs = LEGS_DOWN[legFrame]; }
  else if (world.dir === 'up') { body = P_BODY_UP; legs = LEGS_DOWN[legFrame]; }
  else { body = P_BODY_SIDE; legs = LEGS_SIDE[legFrame]; flip = world.dir === 'left'; }
  drawSprite([...body, ...legs], P_PAL, x, y, s, flip);
}

/* ============================================================
   DRAWING — OVERWORLD
   ============================================================ */
function drawTorch(x) {
  const y = 26;
  // sconce
  ctx.fillStyle = '#26262e';
  ctx.fillRect(x - 3, y + 10, 6, 16);
  ctx.fillStyle = '#3d3d4a';
  ctx.fillRect(x - 6, y + 24, 12, 4);
  // flickering flame
  const f1 = Math.sin(frame * 0.31 + x) * 1.8;
  const f2 = Math.sin(frame * 0.47 + x * 2) * 1.4;
  ctx.fillStyle = '#e2571e';
  ctx.beginPath(); ctx.arc(x + f2 * 0.4, y + 3, 7 + f1 * 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff9a1f';
  ctx.beginPath(); ctx.arc(x - f2 * 0.3, y, 5 + f2 * 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe08a';
  ctx.beginPath(); ctx.arc(x, y - 1 + f1 * 0.4, 2.6, 0, Math.PI * 2); ctx.fill();
  // rising embers
  for (let i = 0; i < 3; i++) {
    const ph = ((frame + i * 27 + x) % 90) / 90;
    ctx.globalAlpha = (1 - ph) * 0.7;
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(x + Math.sin(ph * 6 + i) * 6, y - ph * 34, 2, 2);
  }
  ctx.globalAlpha = 1;
}

function drawWorld() {
  /* --- floor: checkered stone tiles --- */
  ctx.fillStyle = '#120a20';
  ctx.fillRect(0, 0, W, H);
  for (let ty = FLOOR.y, r = 0; ty < FLOOR.y + FLOOR.h; ty += 40, r++) {
    for (let tx = FLOOR.x, c = 0; tx < FLOOR.x + FLOOR.w; tx += 40, c++) {
      ctx.fillStyle = (r + c) % 2 ? '#1d1334' : '#181028';
      ctx.fillRect(tx, ty, 40, 40);
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  for (let ty = FLOOR.y; ty <= FLOOR.y + FLOOR.h; ty += 40) {
    ctx.beginPath(); ctx.moveTo(FLOOR.x, ty + 0.5); ctx.lineTo(FLOOR.x + FLOOR.w, ty + 0.5); ctx.stroke();
  }
  for (let tx = FLOOR.x; tx <= FLOOR.x + FLOOR.w; tx += 40) {
    ctx.beginPath(); ctx.moveTo(tx + 0.5, FLOOR.y); ctx.lineTo(tx + 0.5, FLOOR.y + FLOOR.h); ctx.stroke();
  }
  // worn path toward the door
  ctx.fillStyle = 'rgba(216,190,255,0.035)';
  ctx.fillRect(FLOOR.x, 262, FLOOR.w, 66);

  // cracks & pebbles
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  for (const pts of decor.cracks) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  for (const p of decor.pebbles) {
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x, p.y, p.s, p.s);
  }

  // puddles with shimmer + ceiling drips
  PUDDLES.forEach((p, i) => {
    ctx.fillStyle = '#101d33';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(140,190,255,${0.10 + 0.06 * Math.sin(frame / 22 + i * 2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, p.rx - 4, p.ry - 3, 0, 0, Math.PI * 2); ctx.stroke();
    const gx = p.x + Math.sin(frame / 40 + i * 3) * (p.rx - 10);
    ctx.fillStyle = 'rgba(190,220,255,0.25)';
    ctx.fillRect(gx, p.y - 1, 6, 2);
    const t = (frame + i * 70) % 140;
    if (t < 50) {          // droplet falls...
      const q = (t / 50) ** 2;
      ctx.fillStyle = '#9adcff';
      ctx.fillRect(p.x - 1, FLOOR.y + (p.y - 8 - FLOOR.y) * q, 2, 5);
    } else if (t < 100) {  // ...then ripples out
      const q = (t - 50) / 50;
      ctx.strokeStyle = `rgba(154,220,255,${(1 - q) * 0.35})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 4 + q * (p.rx - 6), (4 + q * (p.rx - 6)) * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  /* --- walls: brick facade with bevels --- */
  ctx.fillStyle = '#40295f';
  ctx.fillRect(0, 0, W, FLOOR.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let by = 0, row = 0; by < FLOOR.y - 6; by += 15, row++) {
    ctx.fillRect(0, by + 13, W, 2);
    for (let bx = (row % 2) * 32; bx < W; bx += 64) ctx.fillRect(bx, by, 2, 13);
  }
  ctx.fillStyle = '#5e4390';
  ctx.fillRect(0, FLOOR.y - 5, W, 5);
  ctx.fillStyle = '#33224e';
  ctx.fillRect(0, FLOOR.y, FLOOR.x, H - FLOOR.y);
  ctx.fillRect(0, FLOOR.y + FLOOR.h, W, H - FLOOR.y - FLOOR.h);
  ctx.fillRect(FLOOR.x + FLOOR.w, FLOOR.y, W - FLOOR.x - FLOOR.w, DOOR.y1 - 20 - FLOOR.y);
  ctx.fillRect(FLOOR.x + FLOOR.w, DOOR.y2 + 20, W - FLOOR.x - FLOOR.w, H - DOOR.y2 - 20);
  ctx.fillStyle = '#503a78';
  ctx.fillRect(FLOOR.x - 4, FLOOR.y, 4, FLOOR.h);
  ctx.fillRect(FLOOR.x + FLOOR.w, FLOOR.y, 4, DOOR.y1 - 20 - FLOOR.y);
  ctx.fillRect(FLOOR.x + FLOOR.w, DOOR.y2 + 20, 4, FLOOR.y + FLOOR.h - DOOR.y2 - 20);
  ctx.fillStyle = '#46316a';
  ctx.fillRect(FLOOR.x - 4, FLOOR.y + FLOOR.h, FLOOR.w + 8, 4);
  // wall shadow cast onto the floor
  const ws = ctx.createLinearGradient(0, FLOOR.y, 0, FLOOR.y + 22);
  ws.addColorStop(0, 'rgba(0,0,0,0.4)');
  ws.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ws;
  ctx.fillRect(FLOOR.x, FLOOR.y, FLOOR.w, 22);

  /* --- doorway: stone arch, dark passage --- */
  const dg = ctx.createLinearGradient(FLOOR.x + FLOOR.w, 0, W, 0);
  dg.addColorStop(0, '#160d26');
  dg.addColorStop(1, '#000');
  ctx.fillStyle = dg;
  ctx.fillRect(FLOOR.x + FLOOR.w, DOOR.y1 - 20, W - FLOOR.x - FLOOR.w, DOOR.y2 - DOOR.y1 + 40);
  for (let sy = DOOR.y1 - 26, i = 0; sy < DOOR.y2 + 26; sy += 13, i++) {
    ctx.fillStyle = i % 2 ? '#6b4f96' : '#5a4180';
    ctx.fillRect(FLOOR.x + FLOOR.w - 8, sy, 8, 12);
  }
  ctx.fillStyle = '#7a5ba8';
  ctx.fillRect(FLOOR.x + FLOOR.w - 10, DOOR.y1 - 32, 10, 8);
  ctx.fillRect(FLOOR.x + FLOOR.w - 10, DOOR.y2 + 24, 10, 8);

  // torches on the top wall
  for (const tx of TORCHES) drawTorch(tx);

  // red leaf pile
  ctx.fillStyle = '#4f120d';
  ctx.beginPath(); ctx.ellipse(330, 272, 88, 26, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6e1a12';
  ctx.beginPath(); ctx.ellipse(330, 267, 72, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a2318';
  ctx.beginPath(); ctx.ellipse(328, 262, 54, 15, 0, 0, Math.PI * 2); ctx.fill();
  for (const l of leaves) {
    ctx.fillStyle = l.c;
    ctx.fillRect(l.x, l.y, 5, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(l.x, l.y, 5, 1);
  }

  // sign on the top wall
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(SIGN_POS.x - 20, SIGN_POS.y + 16, 44, 4);
  ctx.fillStyle = '#7d5835';
  ctx.fillRect(SIGN_POS.x - 22, SIGN_POS.y - 14, 44, 30);
  ctx.fillStyle = '#8f6840';
  ctx.fillRect(SIGN_POS.x - 22, SIGN_POS.y - 14, 44, 4);
  ctx.strokeStyle = '#3c2a18';
  ctx.lineWidth = 3;
  ctx.strokeRect(SIGN_POS.x - 22, SIGN_POS.y - 14, 44, 30);
  ctx.fillStyle = '#3c2a18';
  ctx.fillRect(SIGN_POS.x - 14, SIGN_POS.y - 6, 28, 3);
  ctx.fillRect(SIGN_POS.x - 14, SIGN_POS.y + 2, 20, 3);
  ctx.fillRect(SIGN_POS.x - 19, SIGN_POS.y - 11, 2, 2);
  ctx.fillRect(SIGN_POS.x + 17, SIGN_POS.y - 11, 2, 2);

  // save point (twinkling star)
  const tw1 = 8 + Math.sin(frame / 12) * 2;
  ctx.save();
  ctx.translate(SAVE_POS.x, SAVE_POS.y);
  ctx.rotate(frame / 40);
  ctx.fillStyle = frame % 30 < 15 ? '#ffe25a' : '#fff7c0';
  for (const rot of [0, Math.PI / 2]) {
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, -tw1); ctx.lineTo(3, 0); ctx.lineTo(0, tw1); ctx.lineTo(-3, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // orbiting sparkles around the save point
  for (let i = 0; i < 4; i++) {
    const a = frame / 30 + i * 1.57;
    const rr = 16 + Math.sin(frame / 17 + i) * 4;
    ctx.globalAlpha = 0.4 + 0.4 * Math.sin(frame / 9 + i * 2);
    ctx.fillStyle = '#fff7c0';
    ctx.fillRect(SAVE_POS.x + Math.cos(a) * rr, SAVE_POS.y + Math.sin(a) * rr * 0.7, 2, 2);
  }
  ctx.globalAlpha = 1;

  // dust pile if WHIMSTER was killed
  if (whimState === 'dead') {
    const wc = whimCenter();
    ctx.fillStyle = '#bbb';
    ctx.beginPath();
    ctx.ellipse(wc.x, wc.y + 22, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#999';
    ctx.beginPath();
    ctx.ellipse(wc.x - 4, wc.y + 18, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // its little hat rests on top
    ctx.fillStyle = PALETTE.h;
    ctx.fillRect(wc.x - 10, wc.y + 6, 20, 5);
    ctx.fillRect(wc.x - 5, wc.y + 0, 10, 7);
  }

  // WHIMSTER and player, painter-sorted by feet (with soft shadows)
  const drawWhim = () => {
    if (whimState === 'dead') return;
    const bob = Math.sin(frame / 26) * 5;
    ctx.fillStyle = `rgba(0,0,0,${0.3 - bob * 0.015})`;
    ctx.beginPath();
    ctx.ellipse(wWhim.x + 28, wWhim.y + 64, 20 - bob * 0.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    drawWhimSprite(wWhim.x, wWhim.y + bob, 3.5, { happy: whimState === 'friendly' });
  };
  const drawP = () => {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(world.px + 12, world.py + 33, 11, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    drawPlayerSprite(world.px, world.py);
  };
  if (whimCenter().y + 26 < world.py + PLAYER_SIZE.h) { drawWhim(); drawP(); }
  else { drawP(); drawWhim(); }

  // atmosphere: torch glow, save glow, dust motes, vignette
  ctx.globalCompositeOperation = 'lighter';
  for (const tx of TORCHES) {
    const flick = 100 + Math.sin(frame * 0.21 + tx) * 8 + Math.sin(frame * 0.53 + tx * 2) * 5;
    const g = ctx.createRadialGradient(tx, 30, 4, tx, 30, flick);
    g.addColorStop(0, 'rgba(255,150,60,0.20)');
    g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(tx - flick, 30 - flick, flick * 2, flick * 2);
  }
  const sg = ctx.createRadialGradient(SAVE_POS.x, SAVE_POS.y, 2, SAVE_POS.x, SAVE_POS.y, 46);
  sg.addColorStop(0, 'rgba(255,226,90,0.16)');
  sg.addColorStop(1, 'rgba(255,226,90,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(SAVE_POS.x - 46, SAVE_POS.y - 46, 92, 92);
  ctx.globalCompositeOperation = 'source-over';

  for (const m of decor.motes) {
    const mx = m.x + Math.sin(frame * m.spd + m.ph) * m.amp;
    const my = m.y + Math.cos(frame * m.spd * 0.8 + m.ph) * m.amp * 0.6;
    ctx.fillStyle = `rgba(255,255,255,${0.04 + 0.04 * Math.sin(frame / 30 + m.ph)})`;
    ctx.fillRect(mx, my, 2, 2);
  }

  const vg = ctx.createRadialGradient(W / 2, H / 2, 170, W / 2, H / 2, 430);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // encounter "!" + heart flicker
  if (worldState === 'encounter') {
    if (world.encT < 30) {
      ctx.fillStyle = '#f00';
      ctx.fillRect(world.px + 8, world.py - 26, 8, 14);
      ctx.fillRect(world.px + 8, world.py - 8, 8, 6);
    } else {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.85, (world.encT - 30) / 40)})`;
      ctx.fillRect(0, 0, W, H);
      if (world.encT % 12 < 7) drawHeart(world.px + 12, world.py + 18, '#f00', 2.6);
    }
  }

  // dialog box
  if (worldState === 'dialog') {
    const D = { x: 33, y: 330, w: 574, h: 122 };
    ctx.fillStyle = '#000';
    ctx.fillRect(D.x, D.y, D.w, D.h);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.strokeRect(D.x + 2.5, D.y + 2.5, D.w - 5, D.h - 5);
    drawText(tw.text.slice(0, tw.i), D.x + 26, D.y + 22);
    if (twDone() && frame % 40 < 25) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(D.x + D.w - 30, D.y + D.h - 26, 10, 10);
    }
  }

  // hint on first steps
  if (world.introT === -1 && worldState === 'walk' && frame % 80 < 50 && whimState === 'hostile' && world.grace <= 0) {
    ctx.font = FONT_SM;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.textBaseline = 'top';
    ctx.fillText('[Z] to check things', 250, 452);
  }

  // white flash returning from battle / fade to door
  if (world.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${world.flash / 26 * 0.9})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (worldState === 'doorFade' || worldState === 'theEnd') {
    ctx.fillStyle = `rgba(0,0,0,${worldState === 'theEnd' ? 1 : world.fade})`;
    ctx.fillRect(0, 0, W, H);
  }

  if (worldState === 'theEnd') {
    drawText('*  THE END  *', W / 2 - 105, 150, '#fff');
    if (whimState === 'friendly') {
      drawHeart(W / 2, 220, '#f00', 3);
      drawText('You made a friend today.', W / 2 - 192, 260, '#ff0');
    } else {
      drawText('The room is quiet now.', W / 2 - 176, 260, '#888');
    }
    if (frame % 60 < 35) drawText('- press R to play again -', W / 2 - 125, 330, '#666', FONT_SM);
  }
}

/* ============================================================
   DRAWING — BATTLE
   ============================================================ */
function spriteGeom() {
  const s = 6;
  const bob = (state === 'dust' || enemy.dead) ? 0 : Math.sin(frame / 28) * 6;
  return {
    s,
    x: enemy.x - (16 * s) / 2 + shakeX * Math.sin(frame),
    y: enemy.y - 40 + bob,
  };
}

function drawEnemy() {
  if (enemy.dead && state !== 'attack') return;
  if (state === 'dust') return;
  const g = spriteGeom();
  drawWhimSprite(g.x, g.y, g.s, {
    flash: state === 'attack' && timer >= 18 && timer < 30 && !attackMiss,
    happy: enemy.spareable,
  });
  if (!enemy.spareable && enemy.hp < enemy.maxHp * 0.4) {
    ctx.fillStyle = '#9adcff';
    const dy = (frame % 90) / 90 * 14;
    ctx.fillRect(g.x + 14 * g.s, g.y + 3 * g.s + dy, 4, 6);
  }
  if (state === 'attack' && timer >= 18) {
    const bw = 100, bx = enemy.x - bw / 2, by = enemy.y + 70;
    ctx.fillStyle = '#404040';
    ctx.fillRect(bx, by, bw, 10);
    ctx.fillStyle = '#0f0';
    ctx.fillRect(bx, by, bw * Math.max(0, enemy.hp) / enemy.maxHp, 10);
  }
}

function drawSlash() {
  if (state !== 'attack' || attackMiss || timer > 22) return;
  const p = Math.min(1, timer / 16);
  const pts = [
    [enemy.x - 55, enemy.y - 75],
    [enemy.x - 8,  enemy.y - 18],
    [enemy.x - 28, enemy.y + 2],
    [enemy.x + 55, enemy.y + 58],
  ];
  const total = 3, seg = Math.min(total, p * total);
  ctx.lineCap = 'round';
  for (const [width, color] of [[7, '#fff'], [3, '#f00']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= Math.ceil(seg); i++) {
      const f = Math.min(1, seg - (i - 1));
      const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f;
      const y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawHeart(x, y, color = '#f00', scale = 2) {
  const m = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
  ctx.fillStyle = color;
  for (let r = 0; r < m.length; r++)
    for (let c = 0; c < m[r].length; c++)
      if (m[r][c] === '1') ctx.fillRect(x + (c - 3.5) * scale, y + (r - 3) * scale, scale, scale);
}

function drawCrackedHeart(x, y, scale = 2.4) {
  drawHeart(x, y, '#f00', scale);
  ctx.fillStyle = '#000';
  ctx.fillRect(x - scale / 2, y - 3 * scale, scale, scale * 2);
  ctx.fillRect(x - scale * 1.5, y - scale, scale, scale * 1.5);
  ctx.fillRect(x - scale / 2, y + scale * 0.5, scale, scale * 2);
}

function drawText(str, x, y, color = '#fff', font = FONT, lineH = 26) {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textBaseline = 'top';
  const lines = str.split('\n');
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], x, y + i * lineH);
}

function drawBox() {
  ctx.fillStyle = '#000';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.strokeRect(box.x + 2.5, box.y + 2.5, box.w - 5, box.h - 5);
}

function drawButtons() {
  const labels = ['FIGHT', 'ACT', 'ITEM', 'MERCY'];
  const xs = [34, 187, 340, 493], y = 428, w = 122, h = 44;
  ctx.font = FONT_SM;
  for (let i = 0; i < 4; i++) {
    const sel = state === 'menu' && menuIndex === i;
    let color = sel ? '#ff0' : '#ff7f27';
    if (i === 3 && enemy.spareable && !sel && frame % 50 < 28) color = '#ffec6e';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(xs[i] + 1.5, y + 1.5, w - 3, h - 3);
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], xs[i] + 40, y + h / 2 + 1);
    if (sel) drawHeart(xs[i] + 22, y + h / 2, '#f00', 2);
  }
  ctx.textBaseline = 'top';
}

function drawPlayerUI() {
  const y = 400;
  ctx.font = FONT_SM;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'top';
  ctx.fillText(`${player.name}   LV 1`, 36, y);
  ctx.fillText('HP', 250, y + 1);
  const bw = player.maxHp * 6, bx = 285;
  ctx.fillStyle = '#b00';
  ctx.fillRect(bx, y - 3, bw, 16);
  ctx.fillStyle = '#ff0';
  ctx.fillRect(bx, y - 3, bw * player.hp / player.maxHp, 16);
  ctx.fillStyle = '#fff';
  ctx.fillText(`${player.hp} / ${player.maxHp}`, bx + bw + 16, y);
}

function drawBubble() {
  const shown = Math.min(bubbleText.length, Math.max(0, Math.floor((timer - 20) / 2)));
  if (shown <= 0) return;
  const txt = bubbleText.slice(0, shown);
  const bx = enemy.x + 78, by = 40, bw = 220, bh = 64;
  ctx.fillStyle = '#fff';
  ctx.fillRect(bx, by, bw, bh);
  ctx.beginPath();
  ctx.moveTo(bx, by + 26); ctx.lineTo(bx - 14, by + 32); ctx.lineTo(bx, by + 38);
  ctx.fill();
  drawText(txt, bx + 10, by + 12, '#000', FONT_SM, 20);
}

function drawSub() {
  let y = box.y + 26;
  for (let i = 0; i < subItems.length; i++) {
    let color = '#fff';
    if (subType === 'mercy' && subItems[i] === 'Spare' && enemy.spareable) color = '#ff0';
    drawText('* ' + subItems[i], box.x + 62, y, color, FONT, 0);
    if (i === subIndex) drawHeart(box.x + 40, y + 9, '#f00', 2);
    y += 32;
  }
}

function drawTargetBar() {
  const ix = box.x + 10, iy = box.y + 10, iw = box.w - 20, ih = box.h - 20;
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(ix, iy, iw, ih);
  for (let x = 0; x < iw; x += 14) {
    const distC = Math.abs((x + 7) - iw / 2) / (iw / 2);
    const g = Math.floor(30 + (1 - distC) * 60);
    ctx.fillStyle = `rgb(${g},${g / 2},${g})`;
    ctx.fillRect(ix + x, iy, 12, ih);
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(box.x + box.w / 2 - 2, iy, 4, ih);
  if (state === 'target' || (state === 'attack' && timer < 30)) {
    ctx.fillStyle = frame % 8 < 4 ? '#fff' : '#0ff';
    ctx.fillRect(targetCursor - 4, iy - 2, 8, ih + 4);
  }
}

function drawBullets() {
  for (const b of bullets) {
    ctx.fillStyle = b.blue ? '#3a9bff' : '#fff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    if (b.drop) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const tx = -b.vx / sp, ty = -b.vy / sp;
      ctx.beginPath();
      ctx.moveTo(b.x + ty * b.r * 0.8, b.y - tx * b.r * 0.8);
      ctx.lineTo(b.x - ty * b.r * 0.8, b.y + tx * b.r * 0.8);
      ctx.lineTo(b.x + tx * (b.r + 7), b.y + ty * (b.r + 7));
      ctx.fill();
    }
  }
}

function drawBattle() {
  ctx.save();
  if (shakeMag > 0.5) ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);

  if (state !== 'dying') {
    drawEnemy();
    drawSlash();
    if (state === 'preDodge') drawBubble();
    drawBox();

    if (state === 'menu' || state === 'text' || state === 'intro') {
      drawText(tw.text.slice(0, tw.i), box.x + 28, box.y + 26);
      if (state === 'text' && twDone() && frame % 40 < 25) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(box.x + box.w - 34, box.y + box.h - 30, 12, 12);
      }
    }
    if (state === 'sub') drawSub();
    if (state === 'target' || state === 'attack') drawTargetBar();
    if (state === 'dodge') {
      for (let i = 0; i < trail.length; i++) {
        ctx.globalAlpha = (i / trail.length) * 0.3;
        drawHeart(trail[i].x, trail[i].y, '#f00', 2.4);
      }
      ctx.globalAlpha = 1;
      drawBullets();
      if (player.invuln <= 0 || frame % 8 < 4) drawHeart(player.x, player.y, '#f00', 2.4);
    }

    drawPlayerUI();
    drawButtons();
  }

  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / 130);
    ctx.fillStyle = p.color || '#fff';
    ctx.fillRect(p.x, p.y, 3, 3);
  }
  ctx.globalAlpha = 1;

  for (const d of dmgNums) {
    ctx.globalAlpha = Math.max(0, 1 - d.t / 55);
    drawText(d.txt, d.x - d.txt.length * 8, d.y, d.color, FONT);
  }
  ctx.globalAlpha = 1;

  if (state === 'dying') {
    drawPlayerUI();
    if (timer < 50) {
      drawHeart(player.x, player.y, '#f00', 2.4);
    } else if (timer < 100) {
      drawCrackedHeart(player.x, player.y);
    } else {
      ctx.fillStyle = '#f00';
      for (const s of shards) ctx.fillRect(s.x, s.y, 5, 5);
    }
    if (timer > 150) {
      drawText('GAME OVER', W / 2 - 135, 150, '#f00', FONT_BIG);
      drawText('You cannot give up just yet...', W / 2 - 232, 230, '#fff');
      drawText('HERO! Stay determined!', W / 2 - 176, 264, '#fff');
      if (frame % 60 < 35) drawText('- press R to retry -', W / 2 - 100, 330, '#888', FONT_SM);
    }
  }

  ctx.restore();

  if (state === 'intro') {
    ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 1 - timer / 40)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/* ============================================================
   MAIN LOOP
   ============================================================ */
function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (mode === 'world') drawWorld();
  else drawBattle();
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

newGame();
draw();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => requestAnimationFrame(loop));
} else {
  requestAnimationFrame(loop);
}
