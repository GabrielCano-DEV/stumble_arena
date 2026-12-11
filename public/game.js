import * as THREE from 'three';

const socket = io();
const $ = (id) => document.getElementById(id);

let myId = null;
let isHost = false;
let inGame = false;
let selectedSkin = 'cap';
let cameraYaw = 0;
let cameraPitch = 0.4;
let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;

const POWER_INFO = {
  cap: { p1: { label: '[E] ⚡ TURBO SPRINT', cd: 6.0 }, p2: { label: '[Q] 🦘 SUPER SALTO', cd: 6.5 } },
  cat: { p1: { label: '[E] 🔊 ONDA SONORA', cd: 6.5 }, p2: { label: '[Q] 🪶 PLANADOR', cd: 7.5 } },
  king: { p1: { label: '[E] 🛡️ ESCUDO REAL', cd: 8.5 }, p2: { label: '[Q] 💥 TERREMOTO', cd: 7.5 } },
  pirate: { p1: { label: '[E] 🪝 GANCHO TROCA', cd: 6.5 }, p2: { label: '[Q] 💣 BOMBA FUMAÇA', cd: 7.5 } },
  ninja: { p1: { label: '[E] 💨 TELEPORTE', cd: 6.5 }, p2: { label: '[Q] 👻 FANTASMA', cd: 8.5 } },
  robot: { p1: { label: '[E] 🚀 JETPACK VOO', cd: 7.5 }, p2: { label: '[Q] ⚡ PULSO PEM', cd: 8.0 } },
  mage: { p1: { label: '[E] ❄️ PISO DE GELO', cd: 7.5 }, p2: { label: '[Q] ☄️ METEORO', cd: 8.0 } },
  alien: { p1: { label: '[E] 🛸 ANTIGRAVIDADE', cd: 8.5 }, p2: { label: '[Q] 🌀 FENDA 9M', cd: 8.0 } },
  dino: { p1: { label: '[E] 🦖 RUGIDO CONFUSÃO', cd: 7.0 }, p2: { label: '[Q] 🦕 GIGANTE T-REX', cd: 7.5 } },
};

function updatePowerHudLabels() {
  const cfg = POWER_INFO[selectedSkin] || POWER_INFO.cap;
  $('hudP1Name').textContent = cfg.p1.label;
  $('hudP2Name').textContent = cfg.p2.label;
}

const getNick = () => $('playerName').value.trim() || 'Jogador';

$('btnCreate').onclick = () => socket.emit('createRoom', { name: getNick(), skin: selectedSkin });

$('btnJoin').onclick = () => {
  const code = $('roomCodeInput').value.trim().toUpperCase();
  if (!code) return ($('homeError').textContent = 'Digite o código da sala!');
  socket.emit('joinRoom', { code, name: getNick(), skin: selectedSkin });
};

document.querySelectorAll('#skinGrid .skin-card').forEach((card) => {
  card.onclick = () => {
    document.querySelectorAll('#skinGrid .skin-card').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    selectedSkin = card.dataset.skin;
    updatePowerHudLabels();
    socket.emit('changeSkin', selectedSkin);
  };
});

function sendHostMapConfig(mode) {
  const sequence = [
    $('selMapR1').value,
    $('selMapR2').value,
    $('selMapR3').value,
    $('selMapR4').value,
    $('selMapR5').value,
  ];
  socket.emit('setMapConfig', { mode, sequence });
}

$('btnModeRandom').onclick = () => sendHostMapConfig('random');
$('btnModeManual').onclick = () => sendHostMapConfig('manual');
['selMapR1', 'selMapR2', 'selMapR3', 'selMapR4', 'selMapR5'].forEach((id) => {
  $(id).onchange = () => sendHostMapConfig('manual');
});

$('btnStart').onclick = () => socket.emit('requestStart');
$('btnBackLobby').onclick = () => socket.emit('backLobby');

function showBanner(text, ms = 1600) {
  const b = $('centerBanner');
  b.textContent = text;
  if (ms > 0) setTimeout(() => { if (b.textContent === text) b.textContent = ''; }, ms);
}

socket.on('errMsg', (msg) => {
  $('homeError').textContent = msg;
  $('lobbyError').textContent = msg;
  setTimeout(() => {
    $('homeError').textContent = '';
    $('lobbyError').textContent = '';
  }, 3000);
});

socket.on('joined', ({ code, myId: id }) => {
  myId = id;
  $('screenHome').classList.add('hidden');
  $('screenLobby').classList.remove('hidden');
  $('displayCode').textContent = code;
});

socket.on('lobbyUpdate', (data) => {
  isHost = data.hostId === myId;
  $('btnStart').style.display = isHost ? 'block' : 'none';
  $('hostModeButtons').style.display = isHost ? 'flex' : 'none';

  const isManual = data.mapSelectionMode === 'manual';
  $('mapModeLabel').textContent = isManual ? '🎯 Escolhidos pelo Líder' : '🎲 Roleta Sorteada';
  $('btnModeRandom').classList.toggle('active', !isManual);
  $('btnModeManual').classList.toggle('active', isManual);
  $('randomHintBox').classList.toggle('hidden', isManual);
  $('manualMapBox').classList.toggle('hidden', !isManual);

  if (data.chosenMapSequence) {
    $('selMapR1').value = data.chosenMapSequence[0];
    $('selMapR2').value = data.chosenMapSequence[1];
    $('selMapR3').value = data.chosenMapSequence[2];
    $('selMapR4').value = data.chosenMapSequence[3] || 'cyberjump';
    $('selMapR5').value = data.chosenMapSequence[4] || 'honey';
  }
  ['selMapR1', 'selMapR2', 'selMapR3', 'selMapR4', 'selMapR5'].forEach((id) => ($(id).disabled = !isHost));

  $('playerCount').textContent = data.players.length;
  $('playersList').innerHTML = data.players
    .map((p) => `<div class="player-chip">${p.isHost ? '👑 ' : ''}${p.name}</div>`)
    .join('');

  syncAvatars(data.players);
});

socket.on('returnedLobby', () => {
  inGame = false;
  document.exitPointerLock?.();
  $('screenEnd').classList.add('hidden');
  $('screenRoulette').classList.add('hidden');
  $('screenRoundSummary').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('screenLobby').classList.remove('hidden');
});

// ---------- RENDERIZADOR HD ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 280);

function createSkyDome(topHex, midHex, botHex) {
  const cvs = document.createElement('canvas');
  cvs.width = 64;
  cvs.height = 256;
  const ctx = cvs.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.55, midHex);
  grad.addColorStop(1, botHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(cvs);
  return new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false });
}

const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(230, 32, 24),
  createSkyDome('#0052d4', '#4364f7', '#6fb1fc')
);
scene.add(skyDome);

const hemiLight = new THREE.HemisphereLight(0xffffff, 0x3b6998, 1.15);
scene.add(hemiLight);

const sun = new THREE.DirectionalLight(0xfff6e0, 1.65);
sun.position.set(42, 75, 32);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 45, bottom: -210, near: 1, far: 280 });
sun.shadow.bias = -0.0004;
scene.add(sun);

function createHDTileTexture(baseHex, borderHex, accentHex = '#ffffff') {
  const cvs = document.createElement('canvas');
  cvs.width = 256;
  cvs.height = 256;
  const ctx = cvs.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, 224, 224);

  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createStripedTexture(c1 = '#ff4da6', c2 = '#ffffff') {
  const cvs = document.createElement('canvas');
  cvs.width = 256;
  cvs.height = 256;
  const ctx = cvs.getContext('2d');
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = c2;
  for (let i = -256; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 0);
    ctx.lineTo(i - 96, 256);
    ctx.lineTo(i - 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = 8;
  return tex;
}

const stripedMat = new THREE.MeshStandardMaterial({
  map: createStripedTexture('#ff3f8e', '#ffffff'),
  roughness: 0.25,
  metalness: 0.1,
});

const woodLogMat = new THREE.MeshStandardMaterial({
  map: createStripedTexture('#8c5319', '#b87635'),
  roughness: 0.65,
});

const platMaterials = {
  cyan: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#00a8ff', '#0097e6'), roughness: 0.28, metalness: 0.08 }),
  yellow: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#fbc531', '#e1b12c'), roughness: 0.28, metalness: 0.08 }),
  pink: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#ff4d94', '#e84393'), roughness: 0.28, metalness: 0.08 }),
  green: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#00d26a', '#009432'), roughness: 0.28, metalness: 0.08 }),
  grass: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#2ed573', '#1e90ff', '#7bed9f'), roughness: 0.4 }),
  wood: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#cd6133', '#843b18'), roughness: 0.5 }),
  cyber: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#131b3a', '#00f2fe', '#ff2e93'), roughness: 0.2, metalness: 0.35 }),
};

const blockMaterials = {
  solid: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#2980b9', '#00f2fe'), roughness: 0.25, metalness: 0.2 }),
  low: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#8e44ad', '#ff2e93'), roughness: 0.25, metalness: 0.2 }),
  breakable: new THREE.MeshStandardMaterial({ map: createHDTileTexture('#ff7f27', '#ffde00'), roughness: 0.3 }),
};

const worldGroup = new THREE.Group();
const laserGroup = new THREE.Group();
const blockGroup = new THREE.Group();
scene.add(worldGroup, laserGroup, blockGroup);

let movingPlats = [];
let spinnerMeshes = [];
let rollerMeshes = [];
let tiltMeshes = [];
let hexMeshes = {};
let blockMeshes = {};
let currentMapData = null;

function buildMap(mapName, mapData) {
  while (worldGroup.children.length) worldGroup.remove(worldGroup.children[0]);
  while (laserGroup.children.length) laserGroup.remove(laserGroup.children[0]);
  while (blockGroup.children.length) blockGroup.remove(blockGroup.children[0]);
  movingPlats = [];
  spinnerMeshes = [];
  rollerMeshes = [];
  tiltMeshes = [];
  hexMeshes = {};
  blockMeshes = {};
  currentMapData = mapData;

  $('hudMapName').textContent = mapData.title || mapName;

  if (mapName === 'blockdash') {
    skyDome.material = createSkyDome('#050510', '#120c2e', '#2c0b4e');
    scene.fog = new THREE.Fog(0x120c2e, 45, 150);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x00f2fe, emissive: 0x005577 });
    for (const sx of [-12.3, 12.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.2, 28), wallMat);
      rail.position.set(sx, 1.1, 0);
      worldGroup.add(rail);
    }
    const laserEnd = new THREE.Mesh(
      new THREE.BoxGeometry(25, 0.35, 0.35),
      new THREE.MeshBasicMaterial({ color: 0xff0055 })
    );
    laserEnd.position.set(0, 0.2, 14.2);
    worldGroup.add(laserEnd);
  } else if (mapName === 'laser') {
    skyDome.material = createSkyDome('#050816', '#0d1538', '#1b1464');
    scene.fog = new THREE.Fog(0x0b102b, 50, 160);

    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(19.65, 0.26, 16, 72),
      new THREE.MeshBasicMaterial({ color: 0x00f2fe })
    );
    neonRing.rotation.x = Math.PI / 2;
    neonRing.position.y = 0.05;
    worldGroup.add(neonRing);

    for (let i = 0; i < 4; i++) {
      const bgRing = new THREE.Mesh(
        new THREE.TorusGeometry(26 + i * 7.5, 0.16, 12, 64),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xff2e93 : 0x00a8ff })
      );
      bgRing.rotation.x = Math.PI / 2;
      bgRing.position.y = -5 - i * 4.5;
      worldGroup.add(bgRing);
    }
  } else if (mapName === 'lava') {
    skyDome.material = createSkyDome('#1a0404', '#4d0b0b', '#ff4500');
    scene.fog = new THREE.Fog(0x3b0909, 55, 210);
    const lava = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 480),
      new THREE.MeshBasicMaterial({ color: 0xff3f00 })
    );
    lava.rotation.x = -Math.PI / 2;
    lava.position.set(0, -8, -90);
    worldGroup.add(lava);
  } else if (mapName === 'jungle') {
    skyDome.material = createSkyDome('#0082c8', '#38ef7d', '#a8ff78');
    scene.fog = new THREE.Fog(0x6be585, 65, 220);
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 480),
      new THREE.MeshStandardMaterial({ color: 0x00a8ff, roughness: 0.15, metalness: 0.3 })
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, -5.5, -90);
    worldGroup.add(river);
  } else if (mapName === 'cyberjump') {
    skyDome.material = createSkyDome('#0a041a', '#240b36', '#c31432');
    scene.fog = new THREE.Fog(0x240b36, 65, 220);
  } else if (mapName === 'honey') {
    skyDome.material = createSkyDome('#1e3c72', '#2a5298', '#ff9966');
    scene.fog = new THREE.Fog(0x2a5298, 55, 190);
  } else {
    skyDome.material = createSkyDome('#0072ff', '#00c6ff', '#a1ffce');
    scene.fog = new THREE.Fog(0x6dd5fa, 65, 220);
  }

  (mapData.platforms || []).forEach((plat) => {
    const mat = platMaterials[plat.color] || platMaterials.cyan;
    const mesh = plat.round
      ? new THREE.Mesh(new THREE.CylinderGeometry(plat.radius, plat.radius * 0.96, 1.6, 56), mat)
      : new THREE.Mesh(new THREE.BoxGeometry(plat.w, 1.4, plat.d), mat);
    mesh.position.set(plat.x, plat.y - 0.7, plat.z);
    mesh.receiveShadow = true;
    worldGroup.add(mesh);

    const rails = [];
    if (!plat.round && plat.w >= 12 && mapName !== 'blockdash') {
      const railMat = new THREE.MeshStandardMaterial({ color: 0xffeaa7, roughness: 0.25, metalness: 0.2 });
      for (const s of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, plat.d - 0.6, 12), railMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(plat.x + s * (plat.w / 2 - 0.2), plat.y + 0.55, plat.z);
        worldGroup.add(rail);
        rails.push({ mesh: rail, offsetX: s * (plat.w / 2 - 0.2) });
      }
    }

    if (plat.checkpoint) {
      const cpMat = new THREE.MeshStandardMaterial({ color: 0x00ff88, emissive: 0x006622 });
      const arch = new THREE.Mesh(new THREE.TorusGeometry(plat.w / 2.2, 0.18, 12, 32, Math.PI), cpMat);
      arch.position.set(plat.x, plat.y, plat.z);
      worldGroup.add(arch);
    }

    if (plat.moveX) movingPlats.push({ mesh, rails, data: plat });
  });

  const hexColors = { gold: 0xffd32a, orange: 0xff7f27, cyan: 0x00d2d3 };
  (mapData.hexTiles || []).forEach((hx) => {
    const baseColor = hexColors[hx.color] || 0xffd32a;
    const mat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.25, metalness: 0.1 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(hx.r * 0.96, hx.r * 0.92, 0.48, 6), mat);
    mesh.position.set(hx.x, hx.y - 0.24, hx.z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(hx.r * 0.98, hx.r * 0.98, 0.5, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true })
    );
    mesh.add(rim);

    worldGroup.add(mesh);
    hexMeshes[hx.id] = { mesh, baseColor };
  });

  (mapData.rollers || []).forEach((rl) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rl.r, rl.r, rl.len, 28), woodLogMat);
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(rl.x, rl.y, rl.z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    worldGroup.add(mesh);
    rollerMeshes.push({ mesh, speed: rl.spinSpeed });
  });

  (mapData.tilts || []).forEach((t) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(t.w, 0.65, t.d), platMaterials.yellow);
    mesh.position.set(t.x, t.y - 0.32, t.z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    worldGroup.add(mesh);
    tiltMeshes.push(mesh);
  });

  (mapData.spinners || []).forEach((sp, idx) => {
    const group = new THREE.Group();
    group.position.set(sp.x, sp.y, sp.z);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 1.5, 0.3, 24),
      new THREE.MeshStandardMaterial({ color: 0xff4da6 })
    );
    base.position.y = -0.35;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.5, 1.8, 18),
      new THREE.MeshStandardMaterial({ color: 0xdfe6e9, metalness: 0.45 })
    );
    pole.position.y = 0.3;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, sp.len, 20), stripedMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 0.25;
    bar.castShadow = true;
    group.add(base, pole, bar);
    worldGroup.add(group);
    spinnerMeshes.push({ group, speed: sp.speed, offset: idx });
  });

  (mapData.bumpers || []).forEach((bmp) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bmp.x, bmp.y, bmp.z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(bmp.r * 0.85, bmp.r, 2.2, 24), stripedMat);
    body.position.y = 1.1;
    body.castShadow = true;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(bmp.r * 0.9, bmp.r * 0.9, 0.25, 24),
      new THREE.MeshStandardMaterial({ color: 0xffde00 })
    );
    cap.position.y = 2.25;
    bGroup.add(body, cap);
    worldGroup.add(bGroup);
  });

  if (mapData.mode === 'race') {
    const finishGroup = new THREE.Group();
    finishGroup.position.set(0, 1.5, mapData.finishZ);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xffde00, metalness: 0.3 });
    const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 7, 16), postMat);
    leftPost.position.set(-9.5, 3.0, 0);
    const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 7, 16), postMat);
    rightPost.position.set(9.5, 3.0, 0);
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(20.0, 1.6, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x00d26a })
    );
    banner.position.set(0, 6.0, 0);
    finishGroup.add(leftPost, rightPost, banner);
    worldGroup.add(finishGroup);
  }
}

// ---------- 9 PERSONAGENS HD ----------
const avatars = {};

function createStumbleBean(skin, name) {
  const root = new THREE.Group();

  const configs = {
    cap: { shirt: 0xff7f27, pants: 0x1e90ff, head: 0xf7c59f, hat: 0x4cd137 },
    cat: { shirt: 0xbe2edd, pants: 0x30336b, head: 0xc68642, hat: 0xa55eea },
    king: { shirt: 0xffa502, pants: 0xffffff, head: 0xf7c59f, hat: 0xffde00 },
    pirate: { shirt: 0xc23616, pants: 0x2f3640, head: 0xf5f6fa, hat: 0x353b48 },
    ninja: { shirt: 0x1e272e, pants: 0x0a0d12, head: 0xf7c59f, hat: 0x1e272e },
    robot: { shirt: 0x00a8ff, pants: 0x353b48, head: 0x7f8fa6, hat: 0x00f2fe },
    mage: { shirt: 0x5f27cd, pants: 0x341f97, head: 0xf7c59f, hat: 0x8854d0 },
    alien: { shirt: 0x10ac84, pants: 0x222f3e, head: 0x1dd1a1, hat: 0x00f2fe },
    dino: { shirt: 0xee5253, pants: 0xff9f43, head: 0xee5253, hat: 0xffde00 },
  };
  const cfg = configs[skin] || configs.cap;

  const shirtMat = new THREE.MeshStandardMaterial({ color: cfg.shirt, roughness: 0.38 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: cfg.pants, roughness: 0.45 });
  const headMat = new THREE.MeshStandardMaterial({ color: cfg.head, roughness: 0.45 });
  const hatMat = new THREE.MeshStandardMaterial({ color: cfg.hat, roughness: 0.35 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.35 });

  const dropShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 })
  );
  dropShadow.rotation.x = -Math.PI / 2;
  dropShadow.position.y = 0.03;
  root.add(dropShadow);

  const legL = new THREE.Group();
  legL.position.set(-0.18, 0.42, 0);
  const thighL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.32, 14), pantsMat);
  thighL.position.y = -0.15;
  const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.32), shoeMat);
  shoeL.position.set(0, -0.34, 0.05);
  legL.add(thighL, shoeL);

  const legR = new THREE.Group();
  legR.position.set(0.18, 0.42, 0);
  const thighR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.32, 14), pantsMat);
  thighR.position.y = -0.15;
  const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.32), shoeMat);
  shoeR.position.set(0, -0.34, 0.05);
  legR.add(thighR, shoeR);

  root.add(legL, legR);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.56, 20), shirtMat);
  torso.position.y = 0.68;
  torso.castShadow = true;
  root.add(torso);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24, 0);

  const headMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.48, 22), headMat);
  headMesh.castShadow = true;
  const headTop = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 14), headMat);
  headTop.position.y = 0.24;
  const headBot = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 14), headMat);
  headBot.position.y = -0.24;
  headGroup.add(headMesh, headTop, headBot);

  const eyeMat = new THREE.MeshBasicMaterial({ color: (skin === 'robot' || skin === 'alien') ? 0x00f2fe : 0x111111 });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const sx of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.06, 6, 10), eyeMat);
    eye.position.set(sx, 0.02, 0.33);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), shineMat);
    shine.position.set(sx + 0.012, 0.05, 0.365);
    headGroup.add(eye, shine);
  }

  if (skin === 'cap') {
    const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.365, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hatMat);
    capDome.position.y = 0.22;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 20), hatMat);
    brim.position.set(0, 0.22, 0.22);
    brim.scale.set(0.95, 1, 1.1);
    headGroup.add(capDome, brim);
  } else if (skin === 'cat') {
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.365, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
    beanie.position.y = 0.22;
    headGroup.add(beanie);
    for (const sx of [-0.22, 0.22]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 8), hatMat);
      ear.position.set(sx, 0.55, 0);
      ear.rotation.z = -sx * 0.6;
      const phone = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0xffde00 }));
      phone.rotation.z = Math.PI / 2;
      phone.position.set(sx * 1.65, 0.05, 0);
      headGroup.add(ear, phone);
    }
  } else if (skin === 'king') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0xffde00, metalness: 0.6, roughness: 0.2 }));
    crown.position.y = 0.62;
    headGroup.add(crown);
  } else if (skin === 'pirate') {
    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.26, 0.35), hatMat);
    hat.position.y = 0.54;
    headGroup.add(hat);
  } else if (skin === 'ninja') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.365, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), hatMat);
    hood.position.y = 0.22;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 22), new THREE.MeshBasicMaterial({ color: 0xff2e55 }));
    band.position.y = 0.22;
    headGroup.add(hood, band);
  } else if (skin === 'robot') {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), hatMat);
    antenna.position.y = 0.62;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), new THREE.MeshBasicMaterial({ color: 0x00f2fe }));
    orb.position.y = 0.76;
    headGroup.add(antenna, orb);
  } else if (skin === 'mage') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 20), hatMat);
    brim.position.y = 0.45;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.65, 16), hatMat);
    cone.position.y = 0.78;
    headGroup.add(brim, cone);
  } else if (skin === 'alien') {
    for (const sx of [-0.14, 0.14]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 8), headMat);
      ant.position.set(sx, 0.6, 0);
      ant.rotation.z = -sx * 0.8;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), hatMat);
      tip.position.set(sx * 1.3, 0.74, 0);
      headGroup.add(ant, tip);
    }
  } else if (skin === 'dino') {
    for (let i = 0; i < 3; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), hatMat);
      spike.position.set(0, 0.56 - i * 0.14, -0.15 - i * 0.12);
      spike.rotation.x = -0.5;
      headGroup.add(spike);
    }
  }

  root.add(headGroup);

  const armL = new THREE.Group();
  armL.position.set(-0.42, 0.88, 0);
  const sleeveL = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.24, 8, 12), shirtMat);
  sleeveL.position.y = -0.14;
  sleeveL.rotation.z = 0.35;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), headMat);
  handL.position.set(-0.08, -0.3, 0);
  armL.add(sleeveL, handL);

  const armR = new THREE.Group();
  armR.position.set(0.42, 0.88, 0);
  const sleeveR = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.24, 8, 12), shirtMat);
  sleeveR.position.y = -0.14;
  sleeveR.rotation.z = -0.35;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), headMat);
  handR.position.set(0.08, -0.3, 0);
  armR.add(sleeveR, handR);

  root.add(armL, armR);

  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 22, 18),
    new THREE.MeshBasicMaterial({ color: 0xffde00, transparent: true, opacity: 0.32 })
  );
  shieldBubble.position.y = 0.95;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(16, 22, 47, 0.78)';
  ctx.roundRect(16, 8, 224, 48, 20);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name, 128, 40);

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas) }));
  sprite.position.y = 2.15;
  sprite.scale.set(1.9, 0.48, 1);
  root.add(sprite);

  scene.add(root);
  return {
    root,
    legL,
    legR,
    armL,
    armR,
    shieldBubble,
    target: new THREE.Vector3(),
    facing: Math.PI,
    dived: false,
    activePowerId: null,
  };
}

function syncAvatars(playersList) {
  const validIds = new Set(playersList.map((p) => p.id));
  for (const id of Object.keys(avatars)) {
    if (!validIds.has(id)) {
      scene.remove(avatars[id].root);
      delete avatars[id];
    }
  }
  playersList.forEach((p) => {
    if (avatars[p.id]) scene.remove(avatars[p.id].root);
    avatars[p.id] = createStumbleBean(p.skin, p.name);
  });
}

// ---------- EVENTOS DO TORNEIO E ROLETA ----------
let rouletteInterval = null;

socket.on('manualMapStart', (data) => {
  clearInterval(rouletteInterval);
  $('screenLobby').classList.add('hidden');
  $('screenRoundSummary').classList.add('hidden');
  $('screenRoulette').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('spectatorBanner').classList.add('hidden');
  buildMap(data.chosenMap, data.mapData);
  const isFinal = data.round >= data.maxRounds || data.qualifyTarget === 1;
  $('hudRound').textContent = isFinal ? 'FINAL' : `Fase ${data.round}/${data.maxRounds}`;
  updatePowerHudLabels();
  inGame = true;
  cameraYaw = 0;
  cameraPitch = 0.42;
});

socket.on('roundRoulette', (data) => {
  inGame = false;
  $('screenLobby').classList.add('hidden');
  $('screenRoundSummary').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('screenRoulette').classList.remove('hidden');

  const isFinal = data.round >= data.maxRounds || data.qualifyTarget === 1;
  $('rouletteRoundBadge').textContent = isFinal ? 'GRANDE FINAL' : `FASE ${data.round} DE ${data.maxRounds}`;
  $('rouletteRule').textContent = isFinal
    ? 'Último sobrevivente / 1º colocado vence o Torneio!'
    : `Passam para a próxima fase: TOP ${data.qualifyTarget}`;

  buildMap(data.chosenMap, data.mapData);

  const icons = {
    blockdash: '🧱 Block Dash Neon',
    laser: '🔴 Laser Tracer',
    honey: '🍯 Colmeia Maluca',
    superslide: '💦 Super Slide Aquático',
    cyberjump: '🏙️ Cyber Jump Tower',
    jungle: '🌴 Jungle Roll',
    spin: '🎡 Spin Go Round',
    floorflip: '⚖️ Floor Flip',
    lava: '🌋 Vulcão Extremo',
  };
  const keysList = Object.keys(icons);
  let idx = 0;

  clearInterval(rouletteInterval);
  rouletteInterval = setInterval(() => {
    $('rouletteSlot').textContent = icons[keysList[idx % keysList.length]];
    idx++;
  }, 110);

  setTimeout(() => {
    clearInterval(rouletteInterval);
    $('rouletteSlot').textContent = icons[data.chosenMap] || data.mapTitle;
  }, 2400);
});

socket.on('roundReady', (data) => {
  clearInterval(rouletteInterval);
  $('screenRoulette').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('spectatorBanner').classList.add('hidden');
  const isFinal = data.round >= data.maxRounds || data.qualifyTarget === 1;
  $('hudRound').textContent = isFinal ? 'FINAL' : `Fase ${data.round}/${data.maxRounds}`;
  updatePowerHudLabels();
  inGame = true;
  cameraYaw = 0;
  cameraPitch = 0.42;
});

socket.on('countdown', (n) => {
  showBanner(n === 0 ? 'VALENDO!' : String(n), n === 0 ? 900 : 0);
});

socket.on('lasersStarted', () => showBanner('🔴 LASERS ATIVADOS!', 1300));
socket.on('checkpointSaved', (num) => showBanner(`🚩 CHECKPOINT ${num}!`, 1400));
socket.on('laserAdded', (count) => showBanner(`⚠️ ${count} LASERS ATIVOS!`, 1400));
socket.on('playerEliminated', ({ name }) => showBanner(`💥 ${name} foi eliminado!`, 1600));
socket.on('playerQualified', ({ name, pos, target }) => {
  showBanner(`✅ ${name} classificou! (${pos}/${target})`, 1800);
});

socket.on('roundSummary', (data) => {
  inGame = false;
  document.exitPointerLock?.();
  $('hud').classList.add('hidden');
  $('screenRoundSummary').classList.remove('hidden');
  $('summaryTitle').textContent = data.isFinal ? 'RESULTADO DA FINAL!' : `FIM DA FASE ${data.round}!`;
  $('qualList').innerHTML = data.qualified.map((n) => `<div class="summary-item">🏆 ${n}</div>`).join('');
  $('elimList').innerHTML = data.eliminated.length
    ? data.eliminated.map((n) => `<div class="summary-item">💀 ${n}</div>`).join('')
    : '<div class="summary-item">Ninguém</div>';
});

socket.on('gameOver', ({ champion }) => {
  inGame = false;
  document.exitPointerLock?.();
  $('hud').classList.add('hidden');
  $('screenRoundSummary').classList.add('hidden');
  $('screenEnd').classList.remove('hidden');
  $('championName').textContent = champion;
  $('btnBackLobby').style.display = isHost ? 'block' : 'none';
});

const waves = [];
socket.on('powerBurst', ({ x, y, z }) => {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 1.0, 32),
    new THREE.MeshBasicMaterial({ color: 0xffde00, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, y + 0.25, z);
  scene.add(ring);
  waves.push({ mesh: ring, scale: 1 });
});

socket.on('smokeCloud', ({ x, y, z }) => {
  const cloud = new THREE.Mesh(
    new THREE.SphereGeometry(3.8, 18, 16),
    new THREE.MeshBasicMaterial({ color: 0x2f3640, transparent: true, opacity: 0.88 })
  );
  cloud.position.set(x, y + 1.5, z);
  scene.add(cloud);
  setTimeout(() => scene.remove(cloud), 3200);
});

socket.on('iceSpawned', ({ x, y, z }) => {
  const ice = new THREE.Mesh(
    new THREE.CylinderGeometry(4.5, 4.5, 0.12, 24),
    new THREE.MeshBasicMaterial({ color: 0x74b9ff, transparent: true, opacity: 0.72 })
  );
  ice.position.set(x, y + 0.08, z);
  scene.add(ice);
  setTimeout(() => scene.remove(ice), 5500);
});

socket.on('meteorStrike', ({ x, y, z }) => {
  const blast = new THREE.Mesh(
    new THREE.SphereGeometry(4.5, 18, 16),
    new THREE.MeshBasicMaterial({ color: 0xff5400, transparent: true, opacity: 0.85 })
  );
  blast.position.set(x, y + 1.0, z);
  scene.add(blast);
  setTimeout(() => scene.remove(blast), 650);
});

const laserMeshes = [];
const laserCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const laserGlowMat = new THREE.MeshBasicMaterial({ color: 0xff0055, transparent: true, opacity: 0.68 });
let lastPrepShown = 0;

socket.on('state', (snap) => {
  $('hudTimer').textContent = `${snap.t.toFixed(1)}s`;

  if (snap.laserPrep > 0 && snap.laserPrep !== lastPrepShown) {
    lastPrepShown = snap.laserPrep;
    showBanner(`⚠️ LASERS EM ${snap.laserPrep}...`, 950);
  } else if (snap.laserPrep === 0) {
    lastPrepShown = 0;
  }

  if (currentMapData) {
    movingPlats.forEach((mp) => {
      const nx = mp.data.x + Math.sin(snap.t * mp.data.speed) * mp.data.moveX;
      mp.mesh.position.x = nx;
      mp.rails.forEach((r) => (r.mesh.position.x = nx + r.offsetX));
    });
    spinnerMeshes.forEach((sp) => {
      sp.group.rotation.y = -(snap.t * sp.speed + sp.offset);
    });
    rollerMeshes.forEach((rl) => {
      rl.mesh.rotation.x -= rl.speed * 0.016;
    });
    (snap.tilts || []).forEach((ang, idx) => {
      if (tiltMeshes[idx]) tiltMeshes[idx].rotation.z = ang;
    });
  }

  const activeBlockIds = new Set((snap.blocks || []).map((b) => b.id));
  for (const id of Object.keys(blockMeshes)) {
    if (!activeBlockIds.has(id)) {
      blockGroup.remove(blockMeshes[id]);
      delete blockMeshes[id];
    }
  }
  (snap.blocks || []).forEach((b) => {
    let mesh = blockMeshes[b.id];
    if (!mesh) {
      mesh = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        blockMaterials[b.kind] || blockMaterials.solid
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      blockGroup.add(mesh);
      blockMeshes[b.id] = mesh;
    }
    mesh.position.set(b.x, b.y, b.z);
  });

  (snap.hexChanges || []).forEach((hc) => {
    const item = hexMeshes[hc.id];
    if (!item) return;
    if (hc.gone) {
      item.mesh.visible = false;
    } else {
      item.mesh.material.color.setHex(hc.hp < 0.45 ? 0xff2e55 : 0xff9f1a);
      item.mesh.position.y -= 0.002;
    }
  });

  const lasers = snap.lasers || [];
  while (laserMeshes.length < lasers.length) {
    const grp = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 39, 12), laserCoreMat);
    core.rotation.z = Math.PI / 2;
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 39, 14), laserGlowMat);
    glow.rotation.z = Math.PI / 2;
    grp.add(core, glow);
    laserGroup.add(grp);
    laserMeshes.push(grp);
  }
  while (laserMeshes.length > lasers.length) {
    laserGroup.remove(laserMeshes.pop());
  }
  lasers.forEach((lz, i) => {
    laserMeshes[i].position.set(0, lz.y, 0);
    laserMeshes[i].rotation.y = -lz.a;
  });

  const charCfg = POWER_INFO[selectedSkin] || POWER_INFO.cap;
  let followTargetId = myId;

  for (const [id, st] of Object.entries(snap.p)) {
    const av = avatars[id];
    if (!av) continue;
    av.root.visible = !st.elim;
    av.target.set(st.x, st.y, st.z);
    av.facing = st.f;
    av.dived = st.dived;
    av.activePowerId = st.activePowerId;
    av.shieldBubble.visible = st.activePowerId === 'shield';

    if (id === myId) {
      $('hudProgress').textContent = st.statusText;

      const pct1 = Math.max(0, Math.min(100, ((charCfg.p1.cd - st.p1Cd) / charCfg.p1.cd) * 100));
      $('p1Fill').style.width = `${pct1}%`;
      $('p1Status').textContent = st.p1Cd <= 0 ? 'OK' : `${st.p1Cd.toFixed(1)}s`;

      const pct2 = Math.max(0, Math.min(100, ((charCfg.p2.cd - st.p2Cd) / charCfg.p2.cd) * 100));
      $('p2Fill').style.width = `${pct2}%`;
      $('p2Status').textContent = st.p2Cd <= 0 ? 'OK' : `${st.p2Cd.toFixed(1)}s`;

      if (st.elim) {
        $('spectatorBanner').classList.remove('hidden');
        const aliveEntry = Object.entries(snap.p).find(([, other]) => !other.elim);
        if (aliveEntry) followTargetId = aliveEntry[0];
      } else {
        $('spectatorBanner').classList.add('hidden');
      }
    }
  }

  window.__cameraFollowId = followTargetId;
});

// ---------- CONTROLES E CÂMERA 360° ----------
const keys = {};

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!inGame) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) socket.emit('jump');
  }
  if (e.code === 'KeyE') {
    if (!e.repeat) socket.emit('usePower', 1);
  }
  if (e.code === 'KeyQ') {
    if (!e.repeat) socket.emit('usePower', 2);
  }
});

addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (!inGame) return;
  isDragging = true;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  if (e.button === 2) renderer.domElement.requestPointerLock?.();
});

addEventListener('mouseup', () => (isDragging = false));
addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('mousemove', (e) => {
  if (!inGame) return;
  if (document.pointerLockElement === renderer.domElement) {
    cameraYaw -= e.movementX * 0.0045;
    cameraPitch = Math.max(0.08, Math.min(1.15, cameraPitch + e.movementY * 0.0035));
  } else if (isDragging) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    cameraYaw -= dx * 0.006;
    cameraPitch = Math.max(0.08, Math.min(1.15, cameraPitch + dy * 0.005));
  }
});

setInterval(() => {
  if (!inGame) return;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  socket.emit('input', { f, r, yaw: cameraYaw });
}, 1000 / 30);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const lerpK = 1 - Math.exp(-20 * dt);

  if (inGame) {
    if (keys.KeyZ) cameraYaw += dt * 2.4;
    if (keys.KeyC) cameraYaw -= dt * 2.4;
  }

  for (const av of Object.values(avatars)) {
    const prevPos = av.root.position.clone();
    av.root.position.lerp(av.target, lerpK);

    let diff = av.facing - av.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    av.root.rotation.y += diff * lerpK;

    const targetRotX = av.dived ? Math.PI / 2.2 : 0;
    av.root.rotation.x += (targetRotX - av.root.rotation.x) * lerpK;

    const speed = prevPos.distanceTo(av.root.position) / Math.max(dt, 0.001);
    if (speed > 0.5 && !av.dived) {
      const swing = Math.sin(performance.now() * 0.016) * 0.65;
      av.legL.rotation.x = swing;
      av.legR.rotation.x = -swing;
      av.armL.rotation.x = -swing * 1.1;
      av.armR.rotation.x = swing * 1.1;
    } else {
      av.legL.rotation.x = 0;
      av.legR.rotation.x = 0;
      av.armL.rotation.x = 0;
      av.armR.rotation.x = 0;
    }

    const s = av.activePowerId === 'stampede' ? 1.55 : (av.activePowerId === 'turbo' ? 1.16 : 1.0);
    av.root.scale.lerp(new THREE.Vector3(s, s, s), lerpK);
  }

  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    w.scale += dt * 16;
    w.mesh.scale.setScalar(w.scale);
    w.mesh.material.opacity -= dt * 1.8;
    if (w.mesh.material.opacity <= 0) {
      scene.remove(w.mesh);
      waves.splice(i, 1);
    }
  }

  const targetAv = avatars[window.__cameraFollowId || myId];
  if (targetAv) {
    const dist = 7.6;
    const camX = targetAv.root.position.x + Math.sin(cameraYaw) * dist * Math.cos(cameraPitch);
    const camY = targetAv.root.position.y + 1.6 + Math.sin(cameraPitch) * dist;
    const camZ = targetAv.root.position.z + Math.cos(cameraYaw) * dist * Math.cos(cameraPitch);

    camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 1 - Math.exp(-15 * dt));
    camera.lookAt(targetAv.root.position.x, targetAv.root.position.y + 1.2, targetAv.root.position.z);
  }

  renderer.render(scene, camera);
}

animate();
