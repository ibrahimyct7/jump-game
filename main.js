// Forest Jump Runner
// Works on GitHub Pages (plain HTML/JS/CSS). Uses Canvas API.

(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const UI = {
    over: document.getElementById('gameover'),
    scoreVal: document.getElementById('scoreVal'),
    restart: document.getElementById('restart')
  };

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  // Load assets
  function img(src) {
    const i = new Image();
    i.src = src;
    return i;
  }
  const ASSETS = {
    forest: img('assets/forest.png'),
    spikes: img('assets/spikes.png'),
    player: img('assets/player.png'),
    ghost: img('assets/ghost.png'),
    lava: img('assets/lava.png')
  };

  // Game constants
  const G = 2200;             // gravity px/s^2
  const GROUND_Y_RATIO = 0.86;
  const PLAYER_H = 110;       // scaled sizes so hazards ~ player size
  const PLAYER_W = 90;
  const BASE_JUMP_VY = -900;  // vertical launch
  const MAX_HOLD = 1.2;       // seconds to max charge
  const MAX_VX = 800;         // max horizontal impulse
  const MIN_VX = 120;         // small nudge if barely tapped
  const FRICTION = 0.92;      // ground friction after landing
  const WORLD_SEG_LEN = 4000; // how much world we prebuild per chunk
  const OBSTACLE_GAP_MIN = 320;
  const OBSTACLE_GAP_MAX = 680;

  // Input
  const keys = { left:false, right:false, space:false };
  const hold = { left:0, right:0 }; // how long held

  const setKey = (code, val) => {
    if (['ArrowLeft','KeyA'].includes(code)) keys.left = val;
    if (['ArrowRight','KeyD'].includes(code)) keys.right = val;
    if (['Space'].includes(code)) keys.space = val;
  };

  window.addEventListener('keydown', e => { setKey(e.code, true); });
  window.addEventListener('keyup', e => { setKey(e.code, false); });

  // Entities
  class Player {
    constructor() {
      this.w = PLAYER_W;
      this.h = PLAYER_H;
      this.x = 100;
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.onGround = false;
      this.dead = false;
    }
    rect(){ return {x:this.x, y:this.y, w:this.w, h:this.h}; }
    update(dt, world) {
      // Count hold times every frame
      hold.left = keys.left ? Math.min(MAX_HOLD, hold.left + dt) : 0;
      hold.right = keys.right ? Math.min(MAX_HOLD, hold.right + dt) : 0;

      // Jump only if on ground AND space pressed this frame (edge)
      if (this.onGround && pressed.space) {
        const dir = (keys.right?1:0) - (keys.left?1:0);
        if (dir !== 0) {
          const charge = dir > 0 ? hold.right : hold.left;
          const mag = Math.max(MIN_VX, Math.min(MAX_VX, (MAX_VX * (charge / MAX_HOLD))));
          this.vx = dir * mag;
          this.vy = BASE_JUMP_VY;
          this.onGround = false;
        }
      }

      // Physics
      this.vy += G * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Ground collide
      const groundY = world.groundY(this.x);
      if (this.y + this.h >= groundY) {
        this.y = groundY - this.h;
        this.vy = 0;
        // Apply friction only when grounded
        this.vx *= FRICTION;
        if (Math.abs(this.vx) < 6) this.vx = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    }
    draw(camera) {
      const sx = this.x - camera.x;
      const sy = this.y - camera.y;
      drawImageFit(ASSETS.player, sx, sy, this.w, this.h);
    }
  }

  class Obstacle {
    constructor(type, x, y, w, h, extra={}) {
      this.type = type; // 'spikes' | 'lava' | 'ghost'
      this.x = x; this.y = y; this.w = w; this.h = h;
      this.baseY = y;
      this.phase = Math.random()*Math.PI*2;
      this.amp = extra.amp || 40 + Math.random()*40;
      this.speed = extra.speed || (0.8 + Math.random()*0.6);
    }
    rect(){ return {x:this.x, y:this.y, w:this.w, h:this.h}; }
    update(dt) {
      if (this.type === 'ghost') {
        // vertical bobbing
        this.phase += this.speed * dt;
        this.y = this.baseY + Math.sin(this.phase) * this.amp;
      }
    }
    draw(camera) {
      const sx = this.x - camera.x;
      const sy = this.y - camera.y;
      if (this.type === 'spikes') drawImageFit(ASSETS.spikes, sx, sy, this.w, this.h);
      else if (this.type === 'lava') drawImageFit(ASSETS.lava, sx, sy, this.w, this.h);
      else drawImageFit(ASSETS.ghost, sx, sy, this.w, this.h);
    }
  }

  // World
  class World {
    constructor() {
      this.obstacles = [];
      this.ground = Math.round(canvas.height * GROUND_Y_RATIO);
      this.builtTo = 0;
    }
    groundY(x){ return this.ground; }
    ensureBuilt(xRightEdge) {
      // Generate static obstacles ahead, in fixed positions
      while (this.builtTo < xRightEdge + WORLD_SEG_LEN) {
        const start = this.builtTo + 400;
        let x = start;
        const end = start + WORLD_SEG_LEN;
        while (x < end) {
          x += rand(OBSTACLE_GAP_MIN, OBSTACLE_GAP_MAX);
          const choice = Math.random();
          if (choice < 0.4) {
            // spikes on ground
            const size = 100;
            this.obstacles.push(new Obstacle('spikes', x, this.ground - size, size, size));
          } else if (choice < 0.72) {
            // lava pit
            const w = 120 + Math.random()*80;
            const h = 90;
            this.obstacles.push(new Obstacle('lava', x, this.ground - h + 8, w, h));
          } else {
            // ghost hovering
            const size = 100;
            const baseY = this.ground - 220 - Math.random()*60;
            this.obstacles.push(new Obstacle('ghost', x, baseY, size, size));
          }
        }
        this.builtTo = end;
      }
    }
    update(dt) {
      for (const o of this.obstacles) o.update(dt);
    }
    draw(camera) {
      // parallax background
      drawInfiniteBackground(camera);

      // ground strip
      ctx.fillStyle = '#1a3a33';
      ctx.fillRect(0, this.ground - camera.y, canvas.width, canvas.height);

      for (const o of this.obstacles) o.draw(camera);
    }
  }

  function drawImageFit(image, x, y, w, h) {
    if (!image.complete) return;
    ctx.drawImage(image, x, y, w, h);
  }

  function drawInfiniteBackground(camera) {
    const img = ASSETS.forest;
    if (!img.complete || img.naturalWidth === 0) return;
    const parallax = 0.6;
    const speedX = -camera.x * parallax;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const scale = Math.max(canvas.width / w, (WorldSingleton.ground + 200) / h);
    const dw = w * scale;
    const dh = h * scale;

    // Tile horizontally
    let startX = (speedX % dw) - dw;
    for (let x = startX; x < canvas.width + dw; x += dw) {
      ctx.drawImage(img, x, -100 - camera.y*0.12, dw, dh);
    }
  }

  // Camera follows player's x and keeps ground in view
  class Camera {
    constructor() { this.x = 0; this.y = 0; }
    update(player, world) {
      const targetX = player.x - canvas.width*0.35;
      this.x += (targetX - this.x) * 0.12;
      this.y = 0; // fixed
    }
  }

  function rand(a,b){ return a + Math.random()*(b-a); }

  // Simple AABB collision
  function collide(a, b){
    return !(a.x + a.w < b.x || a.x > b.x + b.w || a.y + a.h < b.y || a.y > b.y + b.h);
  }

  // Game state
  const world = new World();
  const camera = new Camera();
  const player = new Player();
  const WorldSingleton = world;

  let last = performance.now()/1000;
  let running = true;
  let distance = 0;

  const pressed = { space:false }; // edge detector
  function loop(t){
    const now = t/1000;
    let dt = now - last;
    if (dt > 0.05) dt = 0.05;
    last = now;

    // edge detection for SPACE
    const prevSpace = pressed.space;
    pressed.space = keys.space && !prevSpace ? true : false;

    step(dt);
    render();

    // reset edge detector after step
    pressed.space = false;

    if (running) requestAnimationFrame(loop);
  }

  function step(dt){
    // Build more world ahead
    world.ensureBuilt(camera.x + canvas.width*2);

    player.update(dt, world);
    world.update(dt);
    camera.update(player, world);

    // Track distance traveled to the right (non-negative)
    distance = Math.max(distance, Math.floor(player.x / 40));

    // Collisions with hazards
    const prect = player.rect();
    for (const o of world.obstacles) {
      const orect = o.rect();
      if (collide(prect, orect)) {
        die();
        break;
      }
    }
  }

  function render(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    world.draw(camera);
    player.draw(camera);

    // HUD distance
    ctx.globalAlpha = 0.9;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = '#cfe';
    ctx.fillText(`Dist: ${distance} m`, canvas.width - 140, 28);
    ctx.globalAlpha = 1;
  }

  function die(){
    if (!running) return;
    running = false;
    UI.over.classList.remove('hidden');
    UI.scoreVal.textContent = distance.toString();
  }

  UI.restart.addEventListener('click', () => {
    // Hard reset state
    world.obstacles.length = 0;
    world.builtTo = 0;
    distance = 0;
    player.x = 100;
    player.y = 0;
    player.vx = 0;
    player.vy = 0;
    player.dead = false;
    running = true;
    UI.over.classList.add('hidden');
    last = performance.now()/1000;
    requestAnimationFrame(loop);
  });

  // Start once images are ready enough
  const startWhenReady = setInterval(() => {
    if (ASSETS.forest.complete) {
      clearInterval(startWhenReady);
      requestAnimationFrame(loop);
    }
  }, 50);
})();
