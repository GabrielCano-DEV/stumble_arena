const express = require('express');
const http = require('http');
const os = require('os');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname + '/public'));

const rooms = {};
const MAX_ROOM_PLAYERS = 33;
const DT = 1 / 60;
const GRAVITY = -28;
const MOVE_SPEED = 9.4;
const JUMP_FORCE = 12.4;
const PLAYER_RADIUS = 0.44;
const PLAYER_HEIGHT = 1.45;

// 9 PERSONAGENS COM 18 HABILIDADES 100% DISTINTAS
const SKIN_POWERS = {
  cap: {
    p1: { id: 'turbo', name: 'Turbo Sprint', cd: 6.0, dur: 3.2 },
    p2: { id: 'superjump', name: 'Super Salto Mola', cd: 6.5, dur: 0.4 },
  },
  cat: {
    p1: { id: 'sonic', name: 'Onda Sonora', cd: 6.5, dur: 0.4 },
    p2: { id: 'feather', name: 'Planador Felino', cd: 7.5, dur: 3.5 },
  },
  king: {
    p1: { id: 'shield', name: 'Escudo Real', cd: 8.5, dur: 3.8 },
    p2: { id: 'slam', name: 'Terremoto Real', cd: 7.5, dur: 0.4 },
  },
  pirate: {
    p1: { id: 'hook', name: 'Gancho Corsário', cd: 6.5, dur: 0.4 },
    p2: { id: 'bomb', name: 'Bomba de Fumaça', cd: 7.5, dur: 3.2 },
  },
  ninja: {
    p1: { id: 'blink', name: 'Teleporte Ninja', cd: 6.5, dur: 0.25 },
    p2: { id: 'ghost', name: 'Passo Fantasma', cd: 8.5, dur: 3.2 },
  },
  robot: {
    p1: { id: 'jetpack', name: 'Propulsor Jetpack', cd: 7.5, dur: 2.2 },
    p2: { id: 'emp', name: 'Pulso PEM Atordoante', cd: 8.0, dur: 2.2 },
  },
  mage: {
    p1: { id: 'icefloor', name: 'Piso Congelante', cd: 7.5, dur: 4.5 },
    p2: { id: 'meteor', name: 'Chuva de Meteoros', cd: 8.0, dur: 0.5 },
  },
  alien: {
    p1: { id: 'antigrav', name: 'Campo Antigravidade', cd: 8.5, dur: 3.5 },
    p2: { id: 'portal', name: 'Fenda Espacial', cd: 8.0, dur: 0.3 },
  },
  dino: {
    p1: { id: 'roar', name: 'Rugido Sísmico', cd: 7.0, dur: 2.5 },
    p2: { id: 'stampede', name: 'Investida T-Rex', cd: 7.5, dur: 2.6 },
  },
};

// 9 MAPAS (INCLUINDO 2 NOVOS MAPAS PARA SUPORTAR TORNEIOS DE ATÉ 5 FASES!)
const ALL_MAPS = ['blockdash', 'laser', 'honey', 'superslide', 'cyberjump', 'jungle', 'spin', 'floorflip', 'lava'];

const MAP_WEIGHTS = {
  blockdash: 4,
  laser: 4,
  honey: 4,
  superslide: 3,
  cyberjump: 3,
  jungle: 2,
  spin: 1,
  floorflip: 1,
  lava: 1,
};

const MAP_INFO = {
  blockdash: { name: 'Block Dash Neon', mode: 'survival' },
  laser: { name: 'Laser Tracer Arena', mode: 'survival' },
  honey: { name: 'Colmeia Maluca (Honey Drop)', mode: 'survival' },
  superslide: { name: 'Super Slide Aquático', mode: 'race' },
  cyberjump: { name: 'Cyber Jump Tower', mode: 'race' },
  jungle: { name: 'Jungle Roll', mode: 'race' },
  spin: { name: 'Spin Go Round', mode: 'race' },
  floorflip: { name: 'Floor Flip', mode: 'race' },
  lava: { name: 'Vulcão Extremo', mode: 'race' },
};

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms[code]);
  return code;
}

function buildHexLayer(y, radiusRings, hexRadius, colorName) {
  const tiles = [];
  const dx = hexRadius * 1.78;
  const dz = hexRadius * 1.54;
  let idCounter = 0;
  for (let q = -radiusRings; q <= radiusRings; q++) {
    for (let r = -radiusRings; r <= radiusRings; r++) {
      if (Math.abs(q + r) <= radiusRings) {
        const x = (q + r * 0.5) * dx;
        const z = r * dz;
        tiles.push({
          id: `${y}_${idCounter++}`,
          x: +x.toFixed(2),
          y,
          z: +z.toFixed(2),
          r: hexRadius,
          hp: 1.0,
          touched: false,
          gone: false,
          color: colorName,
        });
      }
    }
  }
  return tiles;
}

function getMapData(mapName) {
  if (mapName === 'blockdash') {
    return {
      key: 'blockdash',
      title: MAP_INFO.blockdash.name,
      mode: 'survival',
      finishZ: -999,
      checkpoints: [{ x: 0, y: 1.5, z: 0 }],
      // Arena ampliada (w: 24, d: 28) para comportar até 33 jogadores com conforto!
      platforms: [{ x: 0, y: 0, z: 0, w: 24, d: 28, color: 'cyber' }],
      hexTiles: [],
      spinners: [],
      bumpers: [],
      jumpPads: [],
      rollers: [],
      tilts: [],
    };
  }

  if (mapName === 'laser') {
    return {
      key: 'laser',
      title: MAP_INFO.laser.name,
      mode: 'survival',
      arenaRadius: 19.5,
      finishZ: -999,
      checkpoints: [{ x: 0, y: 1.5, z: 0 }],
      platforms: [{ x: 0, y: 0, z: 0, w: 39, d: 39, color: 'cyber', round: true, radius: 19.5 }],
      hexTiles: [],
      spinners: [],
      bumpers: [{ x: 0, y: 0, z: 0, r: 1.5 }],
      jumpPads: [],
      rollers: [],
      tilts: [],
    };
  }

  if (mapName === 'honey') {
    return {
      key: 'honey',
      title: MAP_INFO.honey.name,
      mode: 'survival',
      finishZ: -999,
      checkpoints: [{ x: 0, y: 14, z: 0 }],
      platforms: [],
      // Colmeia ampliada (raios 6, 6 e 7) para suportar 33 jogadores!
      hexTiles: [
        ...buildHexLayer(12, 6, 1.38, 'gold'),
        ...buildHexLayer(6, 6, 1.38, 'orange'),
        ...buildHexLayer(0, 7, 1.38, 'cyan'),
      ],
      spinners: [],
      bumpers: [],
      jumpPads: [],
      rollers: [],
      tilts: [],
    };
  }

  if (mapName === 'superslide') {
    return {
      key: 'superslide',
      title: MAP_INFO.superslide.name,
      mode: 'race',
      finishZ: -195,
      checkpoints: [
        { x: 0, y: 1.5, z: 4 },
        { x: 0, y: 1.5, z: -70 },
        { x: 0, y: 1.5, z: -135 },
      ],
      platforms: [
        { x: 0, y: 0, z: 2, w: 22, d: 22, color: 'cyan' },
        { x: 0, y: 0, z: -34, w: 14, d: 52, color: 'cyan', iceSpeed: 1.45 },
        { x: 0, y: 0.2, z: -70, w: 20, d: 16, color: 'yellow', checkpoint: 1 },
        { x: -5.2, y: 0.2, z: -102, w: 6.5, d: 48, color: 'pink', iceSpeed: 1.5 },
        { x: 5.2, y: 0.2, z: -102, w: 6.5, d: 48, color: 'pink', iceSpeed: 1.5 },
        { x: 0, y: 0.4, z: -135, w: 20, d: 16, color: 'yellow', checkpoint: 2 },
        { x: 0, y: 0.4, z: -165, w: 13, d: 44, color: 'cyan', iceSpeed: 1.55 },
        { x: 0, y: 0.6, z: -192, w: 22, d: 18, color: 'green' },
      ],
      hexTiles: [],
      spinners: [
        { x: 0, y: 0.55, z: -70, len: 18.5, speed: 2.5 },
        { x: 0, y: 0.75, z: -135, len: 18.5, speed: -2.8 },
      ],
      bumpers: [
        { x: -2.5, y: 0, z: -30, r: 1.1 },
        { x: 2.5, y: 0, z: -42, r: 1.1 },
        { x: 0, y: 0.4, z: -162, r: 1.2 },
      ],
      jumpPads: [],
      rollers: [],
      tilts: [],
    };
  }

  if (mapName === 'cyberjump') {
    return {
      key: 'cyberjump',
      title: MAP_INFO.cyberjump.name,
      mode: 'race',
      finishZ: -185,
      checkpoints: [
        { x: 0, y: 1.5, z: 4 },
        { x: 0, y: 3.5, z: -65 },
        { x: 0, y: 5.5, z: -128 },
      ],
      platforms: [
        { x: 0, y: 0, z: 2, w: 22, d: 22, color: 'cyber' },
        { x: 0, y: 1.0, z: -20, w: 14, d: 14, color: 'pink' },
        { x: 0, y: 2.0, z: -42, w: 14, d: 14, color: 'cyan', moveX: 5.5, speed: 1.8 },
        { x: 0, y: 3.0, z: -65, w: 20, d: 16, color: 'yellow', checkpoint: 1 },
        { x: -5.5, y: 3.8, z: -88, w: 7, d: 26, color: 'cyber' },
        { x: 5.5, y: 3.8, z: -88, w: 7, d: 26, color: 'cyber' },
        { x: 0, y: 4.5, z: -110, w: 12, d: 12, color: 'pink', moveX: 6.0, speed: 2.2 },
        { x: 0, y: 5.0, z: -128, w: 20, d: 16, color: 'yellow', checkpoint: 2 },
        { x: 0, y: 5.8, z: -154, w: 14, d: 30, color: 'cyber' },
        { x: 0, y: 6.5, z: -180, w: 22, d: 20, color: 'green' },
      ],
      hexTiles: [],
      spinners: [
        { x: 0, y: 1.35, z: -20, len: 13.5, speed: 2.4 },
        { x: 0, y: 3.35, z: -65, len: 18.5, speed: -2.7 },
        { x: 0, y: 6.15, z: -154, len: 13.5, speed: 3.1 },
      ],
      bumpers: [
        { x: -3.0, y: 5.0, z: -128, r: 1.0 },
        { x: 3.0, y: 5.0, z: -128, r: 1.0 },
      ],
      jumpPads: [],
      rollers: [],
      tilts: [],
    };
  }

  if (mapName === 'jungle') {
    return {
      key: 'jungle',
      title: MAP_INFO.jungle.name,
      mode: 'race',
      theme: 'jungle',
      finishZ: -178,
      checkpoints: [
        { x: 0, y: 1.5, z: 4 },
        { x: 0, y: 1.6, z: -62 },
        { x: 0, y: 2.2, z: -120 },
      ],
      platforms: [
        { x: 0, y: 0, z: 2, w: 22, d: 22, color: 'grass' },
        { x: 0, y: 0.1, z: -14, w: 14, d: 10, color: 'wood' },
        { x: 0, y: 0.1, z: -48, w: 14, d: 12, color: 'wood' },
        { x: 0, y: 0.2, z: -62, w: 19, d: 14, color: 'grass', checkpoint: 1 },
        { x: -4.8, y: 0.3, z: -80, w: 5.5, d: 20, color: 'wood' },
        { x: 4.8, y: 0.3, z: -80, w: 5.5, d: 20, color: 'wood' },
        { x: 0, y: 0.4, z: -94, w: 14, d: 8, color: 'grass' },
        { x: 0, y: 0.6, z: -120, w: 19, d: 14, color: 'grass', checkpoint: 2 },
        { x: 0, y: 0.8, z: -158, w: 14, d: 10, color: 'wood' },
        { x: 0, y: 1.0, z: -172, w: 22, d: 18, color: 'green' },
      ],
      rollers: [
        { x: 0, y: -2.15, z: -31, r: 2.25, len: 24, spinSpeed: 1.75 },
        { x: 0, y: -1.75, z: -106, r: 2.25, len: 16, spinSpeed: -2.1 },
        { x: 0, y: -1.45, z: -140, r: 2.25, len: 26, spinSpeed: 2.3 },
      ],
      hexTiles: [],
      spinners: [{ x: 0, y: 0.55, z: -62, len: 17.0, speed: 2.3 }],
      bumpers: [
        { x: -2.8, y: 0.6, z: -120, r: 0.95 },
        { x: 2.8, y: 0.6, z: -120, r: 0.95 },
      ],
      jumpPads: [],
      tilts: [],
    };
  }

  if (mapName === 'spin') {
    return {
      key: 'spin',
      title: MAP_INFO.spin.name,
      mode: 'race',
      finishZ: -175,
      checkpoints: [
        { x: 0, y: 1.5, z: 4 },
        { x: 0, y: 1.8, z: -62 },
        { x: 0, y: 2.5, z: -122 },
      ],
      platforms: [
        { x: 0, y: 0, z: 2, w: 22, d: 22, color: 'cyan' },
        { x: 0, y: 0.2, z: -24, w: 22, d: 22, color: 'yellow', round: true, radius: 11.5 },
        { x: 0, y: 0.4, z: -46, w: 20, d: 20, color: 'pink', round: true, radius: 10.5 },
        { x: 0, y: 0.6, z: -64, w: 18, d: 14, color: 'cyan', checkpoint: 1 },
        { x: -5.0, y: 0.8, z: -84, w: 12, d: 12, color: 'yellow', round: true, radius: 6.2 },
        { x: 5.0, y: 0.8, z: -84, w: 12, d: 12, color: 'yellow', round: true, radius: 6.2 },
        { x: 0, y: 1.0, z: -104, w: 20, d: 20, color: 'pink', round: true, radius: 10.5 },
        { x: 0, y: 1.2, z: -122, w: 18, d: 14, color: 'cyan', checkpoint: 2 },
        { x: 0, y: 1.5, z: -146, w: 22, d: 22, color: 'yellow', round: true, radius: 11.5 },
        { x: 0, y: 1.8, z: -169, w: 22, d: 18, color: 'green' },
      ],
      hexTiles: [],
      spinners: [
        { x: 0, y: 0.55, z: -24, len: 21.5, speed: 2.3 },
        { x: 0, y: 0.75, z: -46, len: 19.5, speed: -2.9 },
        { x: -5.0, y: 1.15, z: -84, len: 11.5, speed: 3.3 },
        { x: 5.0, y: 1.15, z: -84, len: 11.5, speed: -3.3 },
        { x: 0, y: 1.35, z: -104, len: 19.5, speed: 3.1 },
        { x: 0, y: 1.85, z: -146, len: 21.5, speed: -3.5 },
      ],
      bumpers: [
        { x: -3.4, y: 0.6, z: -64, r: 0.95 },
        { x: 3.4, y: 0.6, z: -64, r: 0.95 },
      ],
      jumpPads: [],
      rollers: [],
      tilts: [],
    };
  }

  if (mapName === 'floorflip') {
    return {
      key: 'floorflip',
      title: MAP_INFO.floorflip.name,
      mode: 'race',
      finishZ: -176,
      checkpoints: [
        { x: 0, y: 1.5, z: 4 },
        { x: 0, y: 1.8, z: -64 },
        { x: 0, y: 2.4, z: -122 },
      ],
      platforms: [
        { x: 0, y: 0, z: 2, w: 22, d: 22, color: 'cyan' },
        { x: 0, y: 0.4, z: -64, w: 18, d: 14, color: 'pink', checkpoint: 1 },
        { x: 0, y: 0.8, z: -122, w: 18, d: 14, color: 'pink', checkpoint: 2 },
        { x: 0, y: 1.2, z: -170, w: 22, d: 18, color: 'green' },
      ],
      tilts: [
        { x: 0, y: 0.1, z: -22, w: 14, d: 16, angle: 0, vel: 0 },
        { x: 0, y: 0.2, z: -43, w: 14, d: 16, angle: 0, vel: 0 },
        { x: -4.2, y: 0.5, z: -84, w: 7.5, d: 16, angle: 0, vel: 0 },
        { x: 4.2, y: 0.5, z: -84, w: 7.5, d: 16, angle: 0, vel: 0 },
        { x: 0, y: 0.6, z: -104, w: 13, d: 14, angle: 0, vel: 0 },
        { x: 0, y: 1.0, z: -145, w: 14, d: 22, angle: 0, vel: 0 },
      ],
      hexTiles: [],
      spinners: [
        { x: 0, y: 0.75, z: -64, len: 16.0, speed: -2.5 },
        { x: 0, y: 1.15, z: -122, len: 16.0, speed: 3.0 },
      ],
      bumpers: [],
      jumpPads: [],
      rollers: [],
    };
  }

  return {
    key: 'lava',
    title: MAP_INFO.lava.name,
    mode: 'race',
    theme: 'lava',
    finishZ: -176,
    checkpoints: [
      { x: 0, y: 1.5, z: 4 },
      { x: 0, y: 2.0, z: -58 },
      { x: 0, y: 3.0, z: -118 },
    ],
    platforms: [
      { x: 0, y: 0, z: 2, w: 22, d: 22, color: 'pink' },
      { x: -3.5, y: 0.4, z: -16, w: 5.5, d: 10, color: 'yellow' },
      { x: 3.5, y: 0.8, z: -28, w: 5.5, d: 10, color: 'cyan' },
      { x: 0, y: 1.0, z: -42, w: 9, d: 11, moveX: 5.0, speed: 1.9, color: 'yellow' },
      { x: 0, y: 1.2, z: -58, w: 18, d: 14, color: 'pink', checkpoint: 1 },
      { x: -4.0, y: 1.6, z: -74, w: 4.5, d: 12, color: 'cyan' },
      { x: 4.0, y: 1.6, z: -74, w: 4.5, d: 12, color: 'cyan' },
      { x: 0, y: 2.0, z: -90, w: 8.5, d: 14, color: 'yellow' },
      { x: 0, y: 2.2, z: -105, w: 8, d: 10, moveX: 5.5, speed: 2.2, color: 'pink' },
      { x: 0, y: 2.4, z: -118, w: 18, d: 14, color: 'cyan', checkpoint: 2 },
      { x: 0, y: 2.6, z: -136, w: 7.5, d: 16, color: 'yellow' },
      { x: 0, y: 3.0, z: -153, w: 9, d: 12, moveX: 4.8, speed: 2.4, color: 'pink' },
      { x: 0, y: 3.2, z: -170, w: 22, d: 18, color: 'green' },
    ],
    hexTiles: [],
    spinners: [
      { x: 0, y: 1.5, z: -58, len: 16.0, speed: 2.5 },
      { x: 0, y: 2.3, z: -90, len: 9.0, speed: -3.1 },
      { x: 0, y: 2.9, z: -136, len: 8.5, speed: 3.4 },
    ],
    bumpers: [
      { x: -2.6, y: 1.2, z: -55, r: 0.9 },
      { x: 2.6, y: 1.2, z: -61, r: 0.9 },
      { x: 0, y: 2.4, z: -115, r: 1.0 },
    ],
    jumpPads: [],
    rollers: [],
    tilts: [],
  };
}

function newRoom(code, hostId) {
  return {
    code,
    hostId,
    state: 'lobby',
    mapSelectionMode: 'random',
    chosenMapSequence: ['blockdash', 'superslide', 'laser', 'cyberjump', 'honey'],
    round: 1,
    maxRounds: 5,
    usedMaps: [],
    qualifyTarget: 1,
    qualifiedThisRound: [],
    eliminatedOrder: [],
    map: 'blockdash',
    time: 0,
    players: {},
    lasers: [],
    laserPrepTimer: 0,
    laserSpawnTimer: 0,
    blocks: [],
    blockSpawnTimer: 0,
    blockWaveId: 0,
    iceZones: [],
    mapData: getMapData('blockdash'),
  };
}

function emitLobby(r) {
  const list = Object.values(r.players).map((p) => ({
    id: p.id,
    name: p.name,
    skin: p.skin,
    isHost: p.id === r.hostId,
  }));
  io.to(r.code).emit('lobbyUpdate', {
    code: r.code,
    hostId: r.hostId,
    maxPlayers: MAX_ROOM_PLAYERS,
    mapSelectionMode: r.mapSelectionMode,
    chosenMapSequence: r.chosenMapSequence,
    players: list,
  });
}

function pickWeightedMap(r) {
  let pool = ALL_MAPS.filter((m) => !r.usedMaps.includes(m));
  if (pool.length === 0) {
    r.usedMaps = [];
    pool = [...ALL_MAPS];
  }
  const weightedBag = [];
  pool.forEach((m) => {
    const w = MAP_WEIGHTS[m] || 1;
    for (let i = 0; i < w; i++) weightedBag.push(m);
  });
  const chosen = weightedBag[Math.floor(Math.random() * weightedBag.length)];
  r.usedMaps.push(chosen);
  return chosen;
}

// CALCULA QUANTAS FASES O TORNEIO TERÁ BASEADO NO NÚMERO DE ALUNOS (ATÉ 33 JOGADORES = 5 FASES!)
function computeMaxRounds(totalPlayers) {
  if (totalPlayers <= 2) return 1;
  if (totalPlayers <= 5) return 2;
  if (totalPlayers <= 10) return 3;
  if (totalPlayers <= 18) return 4;
  return 5; // 19 a 33 jogadores -> Torneio épico de 5 fases!
}

function computeRoundTarget(activeCount, round, maxRounds) {
  if (round >= maxRounds || activeCount <= 2) return 1;
  const remainingRounds = maxRounds - round;
  // Reduz gradualmente até sobrar 1 campeão na última fase
  const target = Math.max(2, Math.ceil(activeCount * Math.pow(1 / activeCount, 1 / (remainingRounds + 1)) * 1.18));
  return Math.min(activeCount - 1, target);
}

// DISTRIBUIÇÃO EM GRADE AMPLA PARA ATÉ 33 JOGADORES NÃO NASCEREM EMPILHADOS
function spawnRoundPlayers(r) {
  const active = Object.values(r.players).filter((p) => !p.tourneyOut);
  const md = r.mapData;
  active.forEach((p, idx) => {
    if (md.key === 'laser') {
      const ring = idx < 18 ? 11.5 : 6.2;
      const ringCount = idx < 18 ? Math.min(18, active.length) : Math.max(1, active.length - 18);
      const ringIdx = idx < 18 ? idx : idx - 18;
      const ang = (ringIdx / ringCount) * Math.PI * 2;
      p.x = Math.cos(ang) * ring;
      p.y = 2.0;
      p.z = Math.sin(ang) * ring;
      p.facing = ang + Math.PI;
    } else if (md.key === 'honey') {
      const ring = idx < 16 ? 5.8 : (idx < 28 ? 3.2 : 1.2);
      const ang = idx * 1.15;
      p.x = Math.cos(ang) * ring;
      p.y = 14.5;
      p.z = Math.sin(ang) * ring;
      p.facing = ang + Math.PI;
    } else if (md.key === 'blockdash') {
      const cols = 7;
      const col = (idx % cols) - 3;
      const row = Math.floor(idx / cols);
      p.x = col * 2.8;
      p.y = 1.5;
      p.z = -1 + row * 2.5;
      p.facing = Math.PI;
    } else {
      const cols = 7;
      const col = (idx % cols) - 3;
      const row = Math.floor(idx / cols);
      p.x = col * 2.6;
      p.y = 2.0;
      p.z = 8 - row * 2.4;
      p.facing = Math.PI;
    }
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.checkpoint = 0;
    p.grounded = false;
    p.dived = false;
    p.diveTimer = 0;
    p.p1Timer = 0;
    p.p1Cd = 0;
    p.p2Timer = 0;
    p.p2Cd = 0;
    p.stunTimer = 0;
    p.floatTimer = 0;
    p.invertTimer = 0;
    p.activePowerId = null;
    p.finished = false;
    p.eliminated = false;
  });
}

function startTournament(r) {
  const total = Object.keys(r.players).length;
  if (total < 2) return;
  r.round = 1;
  r.maxRounds = computeMaxRounds(total);
  r.usedMaps = [];
  Object.values(r.players).forEach((p) => {
    p.tourneyOut = false;
  });
  beginRound(r);
}

function beginRound(r) {
  const active = Object.values(r.players).filter((p) => !p.tourneyOut);
  if (active.length <= 1) {
    r.state = 'over';
    io.to(r.code).emit('gameOver', { champion: active[0]?.name || 'Ninguém' });
    return;
  }

  if (r.mapSelectionMode === 'manual') {
    const manualPick = r.chosenMapSequence[r.round - 1] || r.chosenMapSequence[r.chosenMapSequence.length - 1] || 'blockdash';
    r.map = ALL_MAPS.includes(manualPick) ? manualPick : 'blockdash';
  } else {
    r.map = pickWeightedMap(r);
  }

  r.mapData = getMapData(r.map);
  r.qualifyTarget = computeRoundTarget(active.length, r.round, r.maxRounds);
  r.qualifiedThisRound = [];
  r.eliminatedOrder = [];
  r.lasers = [];
  r.laserPrepTimer = 3.0;
  r.laserSpawnTimer = 8.0;
  r.blocks = [];
  r.blockSpawnTimer = 1.5;
  r.blockWaveId = 0;
  r.iceZones = [];
  r.time = 0;

  spawnRoundPlayers(r);

  if (r.mapSelectionMode === 'manual') {
    r.state = 'countdown';
    io.to(r.code).emit('manualMapStart', {
      round: r.round,
      maxRounds: r.maxRounds,
      chosenMap: r.map,
      mapTitle: r.mapData.title,
      qualifyTarget: r.qualifyTarget,
      mapData: r.mapData,
    });
    startCountdown(r);
  } else {
    r.state = 'roulette';
    io.to(r.code).emit('roundRoulette', {
      round: r.round,
      maxRounds: r.maxRounds,
      chosenMap: r.map,
      mapTitle: r.mapData.title,
      qualifyTarget: r.qualifyTarget,
      activeCount: active.length,
      allMaps: MAP_INFO,
      mapData: r.mapData,
    });

    setTimeout(() => {
      if (!rooms[r.code] || r.state !== 'roulette') return;
      r.state = 'countdown';
      io.to(r.code).emit('roundReady', {
        round: r.round,
        maxRounds: r.maxRounds,
        map: r.map,
        mapTitle: r.mapData.title,
        qualifyTarget: r.qualifyTarget,
      });
      startCountdown(r);
    }, 3600);
  }
}

function startCountdown(r) {
  let count = 3;
  const tick = () => {
    if (!rooms[r.code]) return;
    io.to(r.code).emit('countdown', count);
    if (count === 0) {
      r.state = 'play';
      return;
    }
    count--;
    setTimeout(tick, 1000);
  };
  tick();
}

function finishRound(r, qualifiedPlayers) {
  if (r.state !== 'play') return;
  r.state = 'roundEnd';

  const qualifiedIds = new Set(qualifiedPlayers.map((p) => p.id));
  const eliminatedNames = [];

  Object.values(r.players).forEach((p) => {
    if (!p.tourneyOut && !qualifiedIds.has(p.id)) {
      p.tourneyOut = true;
      eliminatedNames.push(p.name);
    }
  });

  const qualifiedNames = qualifiedPlayers.map((p) => p.name);
  const isFinal = r.round >= r.maxRounds || qualifiedNames.length <= 1;

  io.to(r.code).emit('roundSummary', {
    round: r.round,
    maxRounds: r.maxRounds,
    qualified: qualifiedNames,
    eliminated: eliminatedNames,
    isFinal,
  });

  setTimeout(() => {
    if (!rooms[r.code]) return;
    if (isFinal) {
      r.state = 'over';
      io.to(r.code).emit('gameOver', { champion: qualifiedNames[0] || 'Ninguém' });
    } else {
      r.round++;
      beginRound(r);
    }
  }, 4200);
}

function eliminateSurvivalPlayer(r, p) {
  if (p.eliminated || p.tourneyOut || r.state !== 'play') return;
  p.eliminated = true;
  r.eliminatedOrder.push(p);
  io.to(r.code).emit('playerEliminated', { name: p.name });

  const alive = Object.values(r.players).filter((pl) => !pl.tourneyOut && !pl.eliminated);
  if (alive.length <= r.qualifyTarget) {
    finishRound(r, alive);
  }
}

function spawnBlockDashWave(r) {
  r.blockWaveId++;
  const speed = 7.5 + Math.min(7.5, r.time * 0.14);
  const pattern = Math.floor(Math.random() * 4);
  const gapCol = Math.floor(Math.random() * 8);

  // 8 colunas para a arena ampliada de 24m de largura
  for (let col = 0; col < 8; col++) {
    const x = -10.5 + col * 3.0;
    if (pattern === 0) {
      if (col === gapCol) continue;
      r.blocks.push({ id: `${r.blockWaveId}_${col}`, x, y: 1.5, z: -17, w: 2.9, h: 3.0, d: 2.4, speed, kind: 'solid' });
    } else if (pattern === 1) {
      r.blocks.push({ id: `${r.blockWaveId}_${col}`, x, y: 0.65, z: -17, w: 2.9, h: 1.3, d: 2.2, speed, kind: 'low' });
    } else if (pattern === 2) {
      if (col === gapCol) {
        r.blocks.push({ id: `${r.blockWaveId}_${col}`, x, y: 1.5, z: -17, w: 2.9, h: 3.0, d: 2.4, speed, kind: 'breakable' });
      } else {
        r.blocks.push({ id: `${r.blockWaveId}_${col}`, x, y: 1.5, z: -17, w: 2.9, h: 3.0, d: 2.4, speed, kind: 'solid' });
      }
    } else {
      if (col % 2 === 0) {
        r.blocks.push({ id: `${r.blockWaveId}_${col}`, x, y: 0.65, z: -17, w: 2.9, h: 1.3, d: 2.2, speed, kind: 'low' });
      } else if (col !== gapCol) {
        r.blocks.push({ id: `${r.blockWaveId}_${col}`, x, y: 1.5, z: -17, w: 2.9, h: 3.0, d: 2.4, speed, kind: 'solid' });
      }
    }
  }
}

function stepRoom(r) {
  if (r.state !== 'play') return;
  r.time += DT;

  const md = r.mapData;

  md.platforms.forEach((plat) => {
    const prevX = plat.curX ?? plat.x;
    plat.curX = plat.moveX ? plat.x + Math.sin(r.time * plat.speed) * plat.moveX : plat.x;
    plat.dx = plat.curX - prevX;
  });

  (md.tilts || []).forEach((t) => {
    t.vel += -t.angle * 3.5 * DT;
    t.vel *= 0.92;
    t.angle = Math.max(-0.52, Math.min(0.52, t.angle + t.vel * DT));
  });

  const hexChanges = [];
  (md.hexTiles || []).forEach((hx) => {
    if (hx.touched && !hx.gone) {
      hx.hp -= DT * 0.85;
      if (hx.hp <= 0) {
        hx.hp = 0;
        hx.gone = true;
      }
      hexChanges.push({ id: hx.id, hp: +hx.hp.toFixed(2), gone: hx.gone });
    }
  });

  for (let i = r.iceZones.length - 1; i >= 0; i--) {
    r.iceZones[i].ttl -= DT;
    if (r.iceZones[i].ttl <= 0) r.iceZones.splice(i, 1);
  }

  let laserPrepRemaining = 0;
  if (md.key === 'laser') {
    if (r.laserPrepTimer > 0) {
      r.laserPrepTimer = Math.max(0, r.laserPrepTimer - DT);
      laserPrepRemaining = Math.ceil(r.laserPrepTimer);
      if (r.laserPrepTimer === 0) {
        r.lasers.push({ id: 1, angle: 0, speed: 1.15, y: 0.45, len: 39 });
        r.lasers.push({ id: 2, angle: Math.PI / 2, speed: -0.95, y: 1.55, len: 39 });
        io.to(r.code).emit('lasersStarted');
      }
    } else {
      r.laserSpawnTimer -= DT;
      if (r.laserSpawnTimer <= 0 && r.lasers.length < 5) {
        r.laserSpawnTimer = 8.5;
        const heights = [0.45, 1.55, 0.45];
        const h = heights[r.lasers.length % heights.length];
        const dir = r.lasers.length % 2 === 0 ? 1 : -1;
        const baseSpeed = 1.1 + r.lasers.length * 0.22;
        r.lasers.push({
          id: Math.random(),
          angle: Math.random() * Math.PI * 2,
          speed: dir * baseSpeed,
          y: h,
          len: 39,
        });
        io.to(r.code).emit('laserAdded', r.lasers.length);
      }

      r.lasers.forEach((lz) => {
        const mult = 1 + Math.min(0.85, (r.time - 3) * 0.012);
        lz.angle += lz.speed * mult * DT;
      });
    }
  }

  if (md.key === 'blockdash') {
    r.blockSpawnTimer -= DT;
    if (r.blockSpawnTimer <= 0) {
      spawnBlockDashWave(r);
      r.blockSpawnTimer = Math.max(1.45, 2.7 - r.time * 0.02);
    }
    for (let i = r.blocks.length - 1; i >= 0; i--) {
      const b = r.blocks[i];
      b.z += b.speed * DT;
      if (b.z > 17) r.blocks.splice(i, 1);
    }
  }

  const players = Object.values(r.players);

  players.forEach((p) => {
    if (p.tourneyOut || p.finished || p.eliminated) return;

    p.p1Cd = Math.max(0, p.p1Cd - DT);
    p.p2Cd = Math.max(0, p.p2Cd - DT);
    if (p.p1Timer > 0) p.p1Timer = Math.max(0, p.p1Timer - DT);
    if (p.p2Timer > 0) p.p2Timer = Math.max(0, p.p2Timer - DT);
    if (p.p1Timer === 0 && p.p2Timer === 0) p.activePowerId = null;
    p.diveTimer = Math.max(0, p.diveTimer - DT);
    p.stunTimer = Math.max(0, (p.stunTimer || 0) - DT);
    p.floatTimer = Math.max(0, (p.floatTimer || 0) - DT);
    p.invertTimer = Math.max(0, (p.invertTimer || 0) - DT);

    let onIce = false;
    for (const iz of r.iceZones) {
      if (iz.ownerId !== p.id && Math.hypot(p.x - iz.x, p.z - iz.z) < 4.5 && Math.abs(p.y - iz.y) < 1.5) {
        onIce = true;
        break;
      }
    }

    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    const inv = p.invertTimer > 0 ? -1 : 1;
    let moveX = (p.input.right * inv) * cos - (p.input.forward * inv) * sin;
    let moveZ = -(p.input.right * inv) * sin - (p.input.forward * inv) * cos;
    const len = Math.hypot(moveX, moveZ);
    if (len > 0 && p.stunTimer <= 0) {
      moveX /= len;
      moveZ /= len;
      const targetFacing = Math.atan2(moveX, moveZ);
      let diff = targetFacing - p.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.facing += diff * Math.min(1, 14 * DT);
    }

    const isTurbo = p.activePowerId === 'turbo' && p.p1Timer > 0;
    const isFeather = p.activePowerId === 'feather' && p.p2Timer > 0;
    const isJetpack = p.activePowerId === 'jetpack' && p.p1Timer > 0;
    const hasShield = p.activePowerId === 'shield' && p.p1Timer > 0;
    const isGhost = p.activePowerId === 'ghost' && p.p2Timer > 0;
    const isStampede = p.activePowerId === 'stampede' && p.p2Timer > 0;

    let speedMult = 1.0;
    if (p.stunTimer > 0) speedMult = 0.25;
    else if (isTurbo) speedMult = 1.8;
    else if (isStampede) speedMult = 1.55;
    else if (isFeather) speedMult = 1.25;

    const accel = onIce ? 2.2 : 20.0;

    if (p.diveTimer <= 0) {
      const targetVx = p.stunTimer > 0 ? 0 : moveX * MOVE_SPEED * speedMult;
      const targetVz = p.stunTimer > 0 ? 0 : moveZ * MOVE_SPEED * speedMult;
      p.vx += (targetVx - p.vx) * Math.min(1, accel * DT);
      p.vz += (targetVz - p.vz) * Math.min(1, accel * DT);
    }

    const prevY = p.y;
    if (isJetpack) {
      p.vy = 4.2;
    } else if (p.floatTimer > 0) {
      p.vy = 2.6;
    } else {
      const grav = (isFeather && p.vy < 0) ? GRAVITY * 0.35 : GRAVITY;
      p.vy += grav * DT;
    }

    p.x += p.vx * DT;
    p.y += p.vy * DT;
    p.z += p.vz * DT;

    p.grounded = false;

    for (const plat of md.platforms) {
      const px = plat.curX ?? plat.x;
      const topY = plat.y;
      const bottomY = plat.y - 1.2;

      if (plat.round) {
        const distFromCenter = Math.hypot(p.x - px, p.z - plat.z);
        if (distFromCenter <= plat.radius + PLAYER_RADIUS * 0.45) {
          if (p.vy <= 0 && prevY >= topY - 0.15 && p.y <= topY + 0.08) {
            p.y = topY;
            p.vy = 0;
            p.grounded = true;
            p.dived = false;
            if (plat.checkpoint && plat.checkpoint > p.checkpoint) {
              p.checkpoint = plat.checkpoint;
              io.to(p.id).emit('checkpointSaved', plat.checkpoint);
            }
          }
        }
      } else {
        const halfW = plat.w / 2;
        const halfD = plat.d / 2;
        const withinX = Math.abs(p.x - px) <= halfW + PLAYER_RADIUS * 0.85;
        const withinZ = Math.abs(p.z - plat.z) <= halfD + PLAYER_RADIUS * 0.85;

        if (withinX && withinZ) {
          if (p.vy <= 0 && prevY >= topY - 0.15 && p.y <= topY + 0.08) {
            p.y = topY;
            p.vy = 0;
            p.grounded = true;
            p.dived = false;
            if (plat.dx) p.x += plat.dx;
            if (plat.iceSpeed) p.vz -= 18 * DT; // Tobogã aquático acelera para frente!
            if (plat.checkpoint && plat.checkpoint > p.checkpoint) {
              p.checkpoint = plat.checkpoint;
              io.to(p.id).emit('checkpointSaved', plat.checkpoint);
            }
          } else if (p.y + PLAYER_HEIGHT > bottomY && p.y < topY - 0.15) {
            const overlapX = halfW + PLAYER_RADIUS - Math.abs(p.x - px);
            const overlapZ = halfD + PLAYER_RADIUS - Math.abs(p.z - plat.z);
            if (overlapX < overlapZ) {
              p.x += Math.sign(p.x - px || 1) * overlapX;
              p.vx = 0;
            } else {
              p.z += Math.sign(p.z - plat.z || 1) * overlapZ;
              p.vz = 0;
            }
          }
        }
      }
    }

    for (const hx of md.hexTiles || []) {
      if (hx.gone) continue;
      if (Math.hypot(p.x - hx.x, p.z - hx.z) <= hx.r * 0.98) {
        if (p.vy <= 0 && prevY >= hx.y - 0.18 && p.y <= hx.y + 0.1) {
          p.y = hx.y;
          p.vy = 0;
          p.grounded = true;
          p.dived = false;
          hx.touched = true;
        }
      }
    }

    for (const rl of md.rollers || []) {
      if (Math.abs(p.z - rl.z) <= rl.len / 2 + PLAYER_RADIUS * 0.5) {
        const dx = p.x - rl.x;
        const dy = (p.y + PLAYER_RADIUS) - rl.y;
        const dist = Math.hypot(dx, dy);
        const minD = rl.r + PLAYER_RADIUS;
        if (dist < minD) {
          const nx = dx / (dist || 1);
          const ny = dy / (dist || 1);
          p.x = rl.x + nx * minD;
          p.y = rl.y + ny * minD - PLAYER_RADIUS;
          if (ny > 0.3) {
            p.vy = Math.max(0, p.vy);
            p.grounded = true;
            p.dived = false;
            p.x += rl.spinSpeed * 1.15 * DT;
          }
        }
      }
    }

    for (const t of md.tilts || []) {
      const halfW = t.w / 2;
      const halfD = t.d / 2;
      if (Math.abs(p.x - t.x) <= halfW && Math.abs(p.z - t.z) <= halfD) {
        const relX = p.x - t.x;
        const surfY = t.y + Math.sin(t.angle) * relX;
        if (p.vy <= 0 && prevY >= surfY - 0.35 && p.y <= surfY + 0.25) {
          p.y = surfY;
          p.vy = 0;
          p.grounded = true;
          p.dived = false;
          t.vel += (relX / halfW) * 1.9 * DT;
          p.vx += Math.sin(t.angle) * 14 * DT;
        }
      }
    }

    if (md.key === 'blockdash' && !isGhost) {
      for (let i = r.blocks.length - 1; i >= 0; i--) {
        const b = r.blocks[i];
        const halfW = b.w / 2;
        const halfD = b.d / 2;
        const topY = b.y + b.h / 2;
        const botY = b.y - b.h / 2;

        if (Math.abs(p.x - b.x) < halfW + PLAYER_RADIUS * 0.75 && Math.abs(p.z - b.z) < halfD + PLAYER_RADIUS * 0.75) {
          if (p.vy <= 0 && prevY >= topY - 0.22 && p.y <= topY + 0.15) {
            p.y = topY;
            p.vy = 0;
            p.grounded = true;
            p.dived = false;
            p.z += b.speed * DT * 0.85;
          } else if (p.y < topY - 0.15 && p.y + PLAYER_HEIGHT > botY + 0.1) {
            if (isStampede || (b.kind === 'breakable' && (p.diveTimer > 0 || hasShield))) {
              r.blocks.splice(i, 1);
            } else if (!hasShield) {
              p.z = b.z + halfD + PLAYER_RADIUS * 0.8;
              p.vz = Math.max(p.vz, b.speed + 2.5);
            }
          }
        }
      }
    }

    (md.bumpers || []).forEach((bmp) => {
      const dx = p.x - bmp.x;
      const dz = p.z - bmp.z;
      const dist = Math.hypot(dx, dz);
      const minDist = bmp.r + PLAYER_RADIUS;
      if (dist < minDist && p.y >= bmp.y - 0.5 && p.y <= bmp.y + 2.2) {
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        p.x = bmp.x + nx * minDist;
        p.z = bmp.z + nz * minDist;
        if (!hasShield && !isStampede) {
          p.vx = nx * 16;
          p.vz = nz * 16;
          p.vy = 6.5;
          p.grounded = false;
        }
      }
    });

    md.spinners.forEach((sp, idx) => {
      if (hasShield || isGhost || isStampede) return;
      const angle = r.time * sp.speed + idx;
      const halfLen = sp.len / 2;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const relX = p.x - sp.x;
      const relZ = p.z - sp.z;
      const proj = Math.max(-halfLen, Math.min(halfLen, relX * dx + relZ * dz));
      const closestX = sp.x + dx * proj;
      const closestZ = sp.z + dz * proj;
      const dist = Math.hypot(p.x - closestX, p.z - closestZ);

      const hitRadius = 0.42 + PLAYER_RADIUS;
      if (dist < hitRadius && p.y < sp.y + 0.65 && p.y + PLAYER_HEIGHT > sp.y - 0.35) {
        const pushDirX = -dz * Math.sign(sp.speed);
        const pushDirZ = dx * Math.sign(sp.speed);
        const outX = relX / (dist || 1);
        const outZ = relZ / (dist || 1);
        p.x = closestX + outX * hitRadius;
        p.z = closestZ + outZ * hitRadius;
        p.vx = pushDirX * 15 + outX * 7;
        p.vz = pushDirZ * 15 + outZ * 7;
        p.vy = 7.0;
        p.grounded = false;
      }
    });

    if (md.key === 'laser' && r.laserPrepTimer <= 0 && !hasShield && !isGhost) {
      for (const lz of r.lasers) {
        const halfLen = lz.len / 2;
        const dx = Math.cos(lz.angle);
        const dz = Math.sin(lz.angle);
        const proj = Math.max(-halfLen, Math.min(halfLen, p.x * dx + p.z * dz));
        const closestX = dx * proj;
        const closestZ = dz * proj;
        const dist = Math.hypot(p.x - closestX, p.z - closestZ);
        const hitY = lz.y >= p.y - 0.1 && lz.y <= p.y + (p.diveTimer > 0 ? 0.65 : PLAYER_HEIGHT - 0.1);
        if (dist < 0.25 + PLAYER_RADIUS * 0.75 && hitY) {
          eliminateSurvivalPlayer(r, p);
          break;
        }
      }
    }

    if (p.y < -7) {
      if (md.mode === 'survival') {
        eliminateSurvivalPlayer(r, p);
      } else {
        const cp = md.checkpoints[p.checkpoint] || md.checkpoints[0];
        p.x = cp.x + (Math.random() - 0.5) * 4;
        p.y = cp.y + 2.2;
        p.z = cp.z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.dived = false;
      }
    }

    if (md.mode === 'race' && p.z <= md.finishZ && !p.finished) {
      p.finished = true;
      r.qualifiedThisRound.push(p);
      io.to(r.code).emit('playerQualified', {
        name: p.name,
        pos: r.qualifiedThisRound.length,
        target: r.qualifyTarget,
      });

      if (r.qualifiedThisRound.length >= r.qualifyTarget) {
        finishRound(r, r.qualifiedThisRound);
      }
    }
  });

  // Colisão suave entre jogadores ativos
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      if (a.tourneyOut || b.tourneyOut || a.finished || b.finished || a.eliminated || b.eliminated) continue;
      if ((a.activePowerId === 'ghost' && a.p2Timer > 0) || (b.activePowerId === 'ghost' && b.p2Timer > 0)) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const minDist = PLAYER_RADIUS * 1.9;
      if (dist > 0 && dist < minDist && Math.abs(a.y - b.y) < 1.3) {
        const overlap = (minDist - dist) * 0.45;
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const aDino = a.activePowerId === 'stampede' && a.p2Timer > 0;
        const bDino = b.activePowerId === 'stampede' && b.p2Timer > 0;

        if ((a.diveTimer > 0 || aDino) && !(b.activePowerId === 'shield' && b.p1Timer > 0)) {
          const force = aDino ? 25 : 14;
          b.vx += nx * force;
          b.vz += nz * force;
          b.vy = aDino ? 9.5 : 5.2;
        }
        if ((b.diveTimer > 0 || bDino) && !(a.activePowerId === 'shield' && a.p1Timer > 0)) {
          const force = bDino ? 25 : 14;
          a.vx -= nx * force;
          a.vz -= nz * force;
          a.vy = bDino ? 9.5 : 5.2;
        }
      }
    }
  }

  const activePlayers = players.filter((pl) => !pl.tourneyOut);
  const aliveCount = activePlayers.filter((pl) => !pl.eliminated).length;

  const snap = {};
  players.forEach((p) => {
    snap[p.id] = {
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      z: +p.z.toFixed(2),
      f: +p.facing.toFixed(2),
      dived: p.diveTimer > 0,
      activePowerId: p.activePowerId,
      p1Cd: +p.p1Cd.toFixed(1),
      p2Cd: +p.p2Cd.toFixed(1),
      elim: p.eliminated || p.tourneyOut,
      qual: p.finished,
      statusText: md.mode === 'survival'
        ? `Vivos: ${aliveCount}/${activePlayers.length} (Passam ${r.qualifyTarget})`
        : `Classificados: ${r.qualifiedThisRound.length}/${r.qualifyTarget}`,
    };
  });

  io.to(r.code).emit('state', {
    t: +r.time.toFixed(2),
    p: snap,
    lasers: r.lasers.map((lz) => ({ a: +lz.angle.toFixed(3), y: lz.y })),
    laserPrep: laserPrepRemaining,
    blocks: r.blocks.map((b) => ({ id: b.id, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), w: b.w, h: b.h, d: b.d, kind: b.kind })),
    tilts: (md.tilts || []).map((t) => +t.angle.toFixed(3)),
    hexChanges,
  });
}

setInterval(() => {
  for (const r of Object.values(rooms)) stepRoom(r);
}, 1000 / 60);

io.on('connection', (socket) => {
  socket.on('createRoom', ({ name, skin }) => {
    const code = genCode();
    const r = newRoom(code, socket.id);
    rooms[code] = r;
    joinRoom(socket, r, name, skin);
  });

  socket.on('joinRoom', ({ code, name, skin }) => {
    const r = rooms[String(code || '').toUpperCase()];
    if (!r) return socket.emit('errMsg', 'Sala não encontrada!');
    if (r.state !== 'lobby') return socket.emit('errMsg', 'O torneio já começou!');
    if (Object.keys(r.players).length >= MAX_ROOM_PLAYERS) return socket.emit('errMsg', `Sala lotada (máx. ${MAX_ROOM_PLAYERS})!`);
    joinRoom(socket, r, name, skin);
  });

  function joinRoom(sock, r, name, skin) {
    sock.join(r.code);
    sock.data = { code: r.code };
    r.players[sock.id] = {
      id: sock.id,
      name: String(name || 'Jogador').slice(0, 14),
      skin: skin || 'cap',
      x: 0,
      y: 2,
      z: 4,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      facing: Math.PI,
      checkpoint: 0,
      input: { forward: 0, right: 0 },
      grounded: false,
      dived: false,
      diveTimer: 0,
      p1Timer: 0,
      p1Cd: 0,
      p2Timer: 0,
      p2Cd: 0,
      stunTimer: 0,
      floatTimer: 0,
      invertTimer: 0,
      activePowerId: null,
      finished: false,
      eliminated: false,
      tourneyOut: false,
    };
    sock.emit('joined', { code: r.code, myId: sock.id, maxPlayers: MAX_ROOM_PLAYERS });
    emitLobby(r);
  }

  socket.on('changeSkin', (skin) => {
    const r = rooms[socket.data?.code];
    if (!r || !r.players[socket.id]) return;
    r.players[socket.id].skin = skin;
    emitLobby(r);
  });

  socket.on('setMapConfig', ({ mode, sequence }) => {
    const r = rooms[socket.data?.code];
    if (!r || r.hostId !== socket.id) return;
    if (mode === 'random' || mode === 'manual') r.mapSelectionMode = mode;
    if (Array.isArray(sequence) && sequence.length === 5) {
      r.chosenMapSequence = sequence.map((m) => (ALL_MAPS.includes(m) ? m : 'blockdash'));
    }
    emitLobby(r);
  });

  socket.on('requestStart', () => {
    const r = rooms[socket.data?.code];
    if (!r || r.hostId !== socket.id) return;
    if (Object.keys(r.players).length < 2) {
      return socket.emit('errMsg', 'Precisa de pelo menos 2 jogadores!');
    }
    startTournament(r);
  });

  socket.on('backLobby', () => {
    const r = rooms[socket.data?.code];
    if (!r || r.hostId !== socket.id) return;
    r.state = 'lobby';
    io.to(r.code).emit('returnedLobby');
    emitLobby(r);
  });

  socket.on('input', (data) => {
    const r = rooms[socket.data?.code];
    const p = r?.players[socket.id];
    if (!p) return;
    p.input.forward = Math.max(-1, Math.min(1, Number(data.f) || 0));
    p.input.right = Math.max(-1, Math.min(1, Number(data.r) || 0));
    p.yaw = Number(data.yaw) || 0;
  });

  socket.on('jump', () => {
    const r = rooms[socket.data?.code];
    const p = r?.players[socket.id];
    if (!p || r.state !== 'play' || p.finished || p.eliminated || p.tourneyOut || p.stunTimer > 0) return;

    const jumpMult = (p.activePowerId === 'feather' && p.p2Timer > 0) ? 1.25 : 1.0;

    if (p.grounded) {
      p.vy = JUMP_FORCE * jumpMult;
      p.grounded = false;
    } else if (!p.dived) {
      p.dived = true;
      p.diveTimer = 0.45;
      p.vx = Math.sin(p.facing) * 16;
      p.vz = Math.cos(p.facing) * 16;
      p.vy = 4.8;
    }
  });

  socket.on('usePower', (slot = 1) => {
    const r = rooms[socket.data?.code];
    const p = r?.players[socket.id];
    if (!p || r.state !== 'play' || p.finished || p.eliminated || p.tourneyOut || p.stunTimer > 0) return;

    const charPowers = SKIN_POWERS[p.skin] || SKIN_POWERS.cap;
    const isSlot2 = slot === 2;
    const cfg = isSlot2 ? charPowers.p2 : charPowers.p1;

    if ((isSlot2 && p.p2Cd > 0) || (!isSlot2 && p.p1Cd > 0)) return;

    p.activePowerId = cfg.id;
    if (isSlot2) {
      p.p2Timer = cfg.dur;
      p.p2Cd = cfg.cd;
    } else {
      p.p1Timer = cfg.dur;
      p.p1Cd = cfg.cd;
    }

    io.to(r.code).emit('powerBurst', { id: p.id, powerId: cfg.id, x: p.x, y: p.y, z: p.z });

    const dirX = Math.sin(p.facing);
    const dirZ = Math.cos(p.facing);

    if (cfg.id === 'turbo') {
      p.vx = dirX * 19.5;
      p.vz = dirZ * 19.5;
    } else if (cfg.id === 'superjump') {
      p.vy = 20.5;
      p.grounded = false;
    } else if (cfg.id === 'sonic') {
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        const dx = other.x - p.x;
        const dz = other.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 7.0 && Math.abs(other.y - p.y) < 3.0) {
          other.vx = (dx / (dist || 1)) * 22;
          other.vz = (dz / (dist || 1)) * 22;
          other.vy = 9.5;
          other.grounded = false;
        }
      });
    } else if (cfg.id === 'feather') {
      p.vy = Math.max(p.vy, 11.5);
    } else if (cfg.id === 'shield') {
      p.vy = Math.max(p.vy, 5.0);
    } else if (cfg.id === 'slam') {
      p.vy = -18;
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        const dist = Math.hypot(other.x - p.x, other.z - p.z);
        if (dist < 7.5 && Math.abs(other.y - p.y) < 2.5) {
          other.vy = 15.0;
          other.vx *= 0.2;
          other.vz *= 0.2;
          other.grounded = false;
        }
      });
    } else if (cfg.id === 'hook') {
      let closest = null;
      let bestDist = 13.0;
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        const d = Math.hypot(other.x - p.x, other.z - p.z);
        if (d < bestDist && Math.abs(other.y - p.y) < 3.5) {
          bestDist = d;
          closest = other;
        }
      });
      if (closest) {
        const oldX = p.x, oldY = p.y, oldZ = p.z;
        p.x = closest.x;
        p.y = closest.y + 0.5;
        p.z = closest.z;
        closest.x = oldX;
        closest.y = oldY + 0.5;
        closest.z = oldZ;
        closest.vy = 6.0;
      } else {
        p.vx = dirX * 20;
        p.vz = dirZ * 20;
      }
    } else if (cfg.id === 'bomb') {
      io.to(r.code).emit('smokeCloud', { x: p.x, y: p.y, z: p.z });
    } else if (cfg.id === 'blink') {
      p.x += dirX * 6.2;
      p.z += dirZ * 6.2;
      p.y += 1.2;
      p.vy = 2.0;
    } else if (cfg.id === 'ghost') {
      p.vy = Math.max(p.vy, 4.0);
    } else if (cfg.id === 'jetpack') {
      p.vy = 7.8;
      p.grounded = false;
    } else if (cfg.id === 'emp') {
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        if (Math.hypot(other.x - p.x, other.z - p.z) < 7.5 && Math.abs(other.y - p.y) < 3.0) {
          other.stunTimer = 2.2;
          other.vx = 0;
          other.vz = 0;
        }
      });
    } else if (cfg.id === 'icefloor') {
      r.iceZones.push({ ownerId: p.id, x: p.x, y: p.y, z: p.z, ttl: 5.5 });
      io.to(r.code).emit('iceSpawned', { x: p.x, y: p.y, z: p.z });
    } else if (cfg.id === 'meteor') {
      const mx = p.x + dirX * 5.5;
      const mz = p.z + dirZ * 5.5;
      io.to(r.code).emit('meteorStrike', { x: mx, y: p.y, z: mz });
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        const dx = other.x - mx;
        const dz = other.z - mz;
        const d = Math.hypot(dx, dz);
        if (d < 5.5 && Math.abs(other.y - p.y) < 3.5) {
          other.vx = (dx / (d || 1)) * 20;
          other.vz = (dz / (d || 1)) * 20;
          other.vy = 13.0;
          other.grounded = false;
        }
      });
    } else if (cfg.id === 'antigrav') {
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        if (Math.hypot(other.x - p.x, other.z - p.z) < 7.8 && Math.abs(other.y - p.y) < 3.5) {
          other.floatTimer = 3.2;
          other.grounded = false;
        }
      });
    } else if (cfg.id === 'portal') {
      p.x += dirX * 9.0;
      p.z += dirZ * 9.0;
      p.y += 1.5;
      p.vy = 3.0;
    } else if (cfg.id === 'roar') {
      Object.values(r.players).forEach((other) => {
        if (other.id === p.id || other.finished || other.eliminated || other.tourneyOut) return;
        if (other.activePowerId === 'shield' && other.p1Timer > 0) return;
        if (Math.hypot(other.x - p.x, other.z - p.z) < 8.0 && Math.abs(other.y - p.y) < 3.0) {
          other.invertTimer = 3.0;
          other.vy = 6.0;
        }
      });
    } else if (cfg.id === 'stampede') {
      p.vx = dirX * 18;
      p.vz = dirZ * 18;
    }
  });

  socket.on('disconnect', () => {
    const r = rooms[socket.data?.code];
    if (!r) return;
    delete r.players[socket.id];
    if (Object.keys(r.players).length === 0) {
      delete rooms[r.code];
    } else {
      if (r.hostId === socket.id) {
        r.hostId = Object.keys(r.players)[0];
      }
      emitLobby(r);
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`========================================`);
  console.log(` Stumble Arena 3D v7.0 (Ate 33 Jogadores!)`);
  console.log(` Local: http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list) {
      if (i.family === 'IPv4' && !i.internal) {
        console.log(` Rede:  http://${i.address}:${PORT}`);
      }
    }
  }
  console.log(`========================================`);
});
