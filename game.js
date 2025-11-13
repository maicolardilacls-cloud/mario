// Turno Extremo — Plataforma 2D complejo (tilemap, camera, enemies, tasks, fatigue)
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const TILE = 64; // px

let tilesheet = {
  1: new Image(), // ground
  2: new Image(), // brick
  3: new Image()  // question block
};
tilesheet[1].src = 'assets/tile_ground.png';
tilesheet[2].src = 'assets/tile_brick.png';
tilesheet[3].src = 'assets/tile_question.png';

const playerImg = new Image(); playerImg.src = 'assets/player_sheet.png';
const enemyImg = new Image(); enemyImg.src = 'assets/enemy.png';
const coinImg = new Image(); coinImg.src = 'assets/coin.png';
const bgImg = new Image(); bgImg.src = 'assets/bg_large.png';

// audio
const sCoin = new Audio('assets/coin.wav');
const sJump = new Audio('assets/jump.wav');
const sHit = new Audio('assets/hit.wav');
const sBg = new Audio('assets/bg_loop.wav'); sBg.loop=true; sBg.volume=0.25; sBg.play().catch(()=>{});

// load tilemap
let tilemap = [];
fetch('tilemap.json').then(r=>r.json()).then(m=>{ tilemap = m; init(); });

// game state
let fatigue = 20; // 0..100
let totalTime = 240000; // ms (4 minutes)
let tasksLeft = 0;
let tasks = []; // spawned tasks (collectibles)
let enemies = [];
let cameraX = 0;
let worldWidth = 0;
let gameOver = false;
let win = false;

// player
let player = { x: 120, y: 300, w:32, h:48, vx:0, vy:0, onGround:false, frame:0, frameTime:0, dir:1 };

// input
let keys = {};
window.addEventListener('keydown', e=>keys[e.key.toLowerCase()]=true);
window.addEventListener('keyup', e=>keys[e.key.toLowerCase()]=false);

// mobile buttons
document.getElementById('btnLeft').addEventListener('touchstart', ()=>keys['arrowleft']=true);
document.getElementById('btnLeft').addEventListener('touchend', ()=>keys['arrowleft']=false);
document.getElementById('btnRight').addEventListener('touchstart', ()=>keys['arrowright']=true);
document.getElementById('btnRight').addEventListener('touchend', ()=>keys['arrowright']=false);
document.getElementById('btnJump').addEventListener('touchstart', ()=>keys[' ']=true);
document.getElementById('btnJump').addEventListener('touchend', ()=>keys[' ']=false);

document.getElementById('btnPause').addEventListener('click', ()=>usePause5());

function init(){
  worldWidth = tilemap[0].length * TILE;
  spawnTasksFromQuestionBlocks();
  spawnEnemies();
  updateHUD();
  last = performance.now();
  requestAnimationFrame(loop);
}

function spawnTasksFromQuestionBlocks(){
  tasks = [];
  tilemap.forEach((row, r)=>{
    row.forEach((cell, c)=>{
      if(cell===3){
        // spawn a task coin above the block
        tasks.push({ x: c*TILE + TILE/2 - 12, y: (r-1)*TILE + TILE - 24, w:24, h:24, collected:false });
      }
    });
  });
  tasksLeft = tasks.length;
}

function spawnEnemies(){
  enemies = [];
  // generate some patrolling enemies on platforms
  for(let r=0;r<tilemap.length;r++){
    for(let c=0;c<tilemap[0].length;c++){
      if(tilemap[r][c]===2 && Math.random()<0.2){
        enemies.push({ x: c*TILE, y: r*TILE - 32, w:32, h:32, dir: Math.random()<0.5?-1:1, speed:0.6 });
      }
    }
  }
}

function usePause5(){
  if(gameOver) return;
  // pause reduces fatigue and advances 5 minutes worth of time effects
  fatigue = Math.max(0, fatigue - 8); // corrected: pause reduces fatiga
  // small chance to respawn tasks or move enemies slightly
  totalTime -= 5*60*1000;
  if(totalTime<0) totalTime = 0;
  updateHUD();
  checkEndConditions();
}

function addFatigue(v){ fatigue = Math.max(0, Math.min(100, fatigue + v)); updateHUD(); if(fatigue>=100){ gameOver=true; win=false; showOverlay('FALLASTE: Fatiga 100%'); } }

function updateHUD(){
  document.getElementById('fatiga').innerText = Math.floor(fatigue);
  document.getElementById('time').innerText = Math.ceil(totalTime/1000);
  document.getElementById('tasksLeft').innerText = tasks.filter(t=>!t.collected).length;
}

let last = 0;
function physics(dt){
  if(gameOver) return;
  // time and fatigue progression (designed to allow 4 minutes play)
  totalTime -= dt;
  if(totalTime<=0){ totalTime = 0; gameOver=true; win=true; showOverlay('¡GANASTE! Turno completado.'); }
  // base fatigue increase: small, scaled so reaching 100 is possible if player is reckless
  addFatigue((dt/1000) * 0.05 * (1 + Math.sin(Date.now()/5000)*0.2)); // small oscillation

  // input
  const accel = 0.28;
  if(keys['arrowleft']||keys['a']){ player.vx = -2.8; player.dir=-1; }
  else if(keys['arrowright']||keys['d']){ player.vx = 2.8; player.dir=1; }
  else player.vx = 0;

  if((keys[' ']||keys['arrowup']||keys['w']) && player.onGround){ player.vy = -10.5; player.onGround=false; sJump.play().catch(()=>{}); }

  // apply gravity
  player.vy += 0.6;
  player.x += player.vx;
  player.y += player.vy;

  // collisions with tiles
  collidePlayerWithMap();

  // camera follow
  cameraX = Math.max(0, Math.min(worldWidth - W, player.x - W/2 + player.w/2));

  // enemies patrol
  enemies.forEach(en=>{
    en.x += en.dir * en.speed * dt/16;
    // flip on edges or collision with tiles
    const tx = Math.floor((en.x + en.w/2)/TILE);
    const ty = Math.floor((en.y + en.h)/TILE);
    if(tx<=0 || tx>=tilemap[0].length-1) en.dir *= -1;
    // simple random turn
    if(Math.random()<0.002*dt) en.dir *= -1;
    // check collision with player
    if(!gameOver && rectsOverlap(player,en)){
      // enemy hit: increases fatigue and knockback
      addFatigue(10);
      sHit.play().catch(()=>{});
      player.x -= en.dir * 32;
      player.vy = -6;
    }
  });

  // tasks collection
  tasks.forEach(t=>{
    if(!t.collected && rectsOverlap(player,t)){
      t.collected = true;
      sCoin.play().catch(()=>{});
      // collecting task reduces fatigue and counts toward success
      fatigue = Math.max(0, fatigue - 12);
      updateHUD();
    }
  });

  // check win condition: all tasks collected
  if(tasks.every(t=>t.collected) && !gameOver){
    gameOver = true;
    win = true;
    showOverlay('¡GANASTE! Completaste las tareas.');
  }

  // lose condition
  if(fatigue>=100 && !gameOver){
    gameOver=true; win=false; showOverlay('FALLASTE: Fatiga crítica (100%).');
  }
}

function collidePlayerWithMap(){
  // bounds and simple tile collision (floor only for simplicity)
  if(player.x < 0) player.x = 0;
  if(player.x + player.w > worldWidth) player.x = worldWidth - player.w;
  // vertical collision with ground and bricks
  const footY = player.y + player.h;
  const tileBelowRow = Math.floor(footY / TILE);
  const colLeft = Math.floor(player.x / TILE);
  const colRight = Math.floor((player.x + player.w) / TILE);
  // check each column under player for solid tile
  for(let c = colLeft; c <= colRight; c++){
    if(tileBelowRow >= 0 && tileBelowRow < tilemap.length){
      const cell = tilemap[tileBelowRow][c];
      if(cell === 1 || cell === 2){
        // stand on it
        const tileTop = tileBelowRow * TILE;
        player.y = tileTop - player.h;
        player.vy = 0;
        player.onGround = true;
      }
    }
  }
  // if no tile under, falling
  if(tileBelowRow >= tilemap.length || (tileBelowRow < tilemap.length && (tilemap[tileBelowRow][colLeft]===0 && tilemap[tileBelowRow][colRight]===0))){
    player.onGround = false;
  }
}

function rectsOverlap(a,b){
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function draw(){
  // background (parallax)
  ctx.drawImage(bgImg, -cameraX*0.2, 0, bgImg.width*0.8, bgImg.height*0.8, 0, 0, W, H);

  // draw tiles
  for(let r=0;r<tilemap.length;r++){
    for(let c=0;c<tilemap[0].length;c++){
      const cell = tilemap[r][c];
      if(cell!==0){
        const sx = c*TILE - cameraX;
        const sy = r*TILE;
        ctx.drawImage(tilesheet[cell], 0,0,64,64, sx, sy, TILE, TILE);
      }
    }
  }

  // draw tasks (coins)
  tasks.forEach(t=>{
    if(!t.collected){
      ctx.drawImage(coinImg, t.x - cameraX, t.y, t.w, t.h);
    }
  });

  // draw enemies
  enemies.forEach(en=>{
    ctx.drawImage(enemyImg, 0,0,32,32, en.x - cameraX, en.y, en.w, en.h);
  });

  // draw player (simple animation)
  const frame = Math.floor((Date.now()/120) % 3);
  ctx.save();
  if(player.dir<0){
    ctx.translate(player.x - cameraX + player.w/2, player.y + player.h/2);
    ctx.scale(-1,1);
    ctx.drawImage(playerImg, frame*32,0,32,48, -player.w/2, -player.h/2, player.w, player.h);
  } else {
    ctx.drawImage(playerImg, frame*32,0,32,48, player.x - cameraX, player.y, player.w, player.h);
  }
  ctx.restore();

  // HUD overlay text
  ctx.fillStyle = '#fff'; ctx.font='18px Arial';
  ctx.fillText('Fatiga: ' + Math.floor(fatigue) + '%', 12, 22);
  ctx.fillText('Tiempo: ' + Math.ceil(totalTime/1000) + 's', 12, 44);
  ctx.fillText('Tareas: ' + tasks.filter(t=>!t.collected).length, 12, 66);
}

// overlay
function showOverlay(text){
  // simple overlay using canvas
  setTimeout(()=>{ // small delay to let last frame draw
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0,0,W,H);
    ctx.fillStyle = '#fff'; ctx.font='36px Arial'; ctx.fillText(text, 80, H/2 - 20);
    ctx.font='20px Arial'; ctx.fillText('Pulsa R para reiniciar', 80, H/2 + 30);
  },50);
}

window.addEventListener('keydown', (e)=>{ if(e.key.toLowerCase()==='r' && gameOver){ location.reload(); } });

let lastTs = performance.now();
function loop(ts){
  const dt = ts - lastTs; lastTs = ts;
  physics(dt);
  draw();
  requestAnimationFrame(loop);
}
