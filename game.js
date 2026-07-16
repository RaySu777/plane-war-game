(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const W = 480;
  const H = 720;
  canvas.width = W;
  canvas.height = H;

  const $ = (id) => document.getElementById(id);
  const scoreEl = $("score");
  const livesEl = $("lives");
  const levelEl = $("level");
  const finalScoreEl = $("final-score");
  const startScreen = $("start-screen");
  const gameOverScreen = $("game-over-screen");
  const pauseScreen = $("pause-screen");

  // ── Input ──────────────────────────────────────────────
  const keys = {};
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "KeyP" && state === "playing") togglePause();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });

  // ── Game state ─────────────────────────────────────────
  let state = "menu"; // menu | playing | paused | gameover
  let score = 0;
  let lives = 3;
  let level = 1;
  let frame = 0;
  let shakeTimer = 0;

  let player, bullets, enemies, particles, stars, powerUps;

  // ── Starfield background ───────────────────────────────
  function initStars() {
    stars = Array.from({ length: 80 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      speed: 0.5 + Math.random() * 2,
      size: Math.random() * 2 + 0.5,
      alpha: Math.random() * 0.6 + 0.2,
    }));
  }

  function updateStars() {
    for (const s of stars) {
      s.y += s.speed + level * 0.3;
      if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
    }
  }

  function drawStars() {
    for (const s of stars) {
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ── Player ─────────────────────────────────────────────
  function createPlayer() {
    return {
      x: W / 2,
      y: H - 80,
      w: 40,
      h: 48,
      speed: 5,
      fireRate: 8,
      fireCooldown: 0,
      invincible: 0,
      powerLevel: 1,
    };
  }

  function drawPlayer(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.invincible > 0 && Math.floor(frame / 4) % 2 === 0) {
      ctx.globalAlpha = 0.4;
    }

    // Body
    ctx.fillStyle = "#00bfff";
    ctx.beginPath();
    ctx.moveTo(0, -p.h / 2);
    ctx.lineTo(-p.w / 2, p.h / 2);
    ctx.lineTo(0, p.h / 2 - 8);
    ctx.lineTo(p.w / 2, p.h / 2);
    ctx.closePath();
    ctx.fill();

    // Cockpit
    ctx.fillStyle = "#80eaff";
    ctx.beginPath();
    ctx.ellipse(0, -4, 6, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wings glow
    ctx.shadowColor = "#00e5ff";
    ctx.shadowBlur = 12;
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-p.w / 2, p.h / 4);
    ctx.lineTo(p.w / 2, p.h / 4);
    ctx.stroke();

    // Engine flame
    const flameH = 8 + Math.sin(frame * 0.5) * 4;
    ctx.fillStyle = "#ff6600";
    ctx.beginPath();
    ctx.moveTo(-6, p.h / 2 - 4);
    ctx.lineTo(0, p.h / 2 + flameH);
    ctx.lineTo(6, p.h / 2 - 4);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function updatePlayer() {
    const p = player;
    const spd = p.speed;
    if (keys["ArrowLeft"] || keys["KeyA"]) p.x -= spd;
    if (keys["ArrowRight"] || keys["KeyD"]) p.x += spd;
    if (keys["ArrowUp"] || keys["KeyW"]) p.y -= spd;
    if (keys["ArrowDown"] || keys["KeyS"]) p.y += spd;

    p.x = Math.max(p.w / 2, Math.min(W - p.w / 2, p.x));
    p.y = Math.max(p.h / 2, Math.min(H - p.h / 2, p.y));

    if (p.fireCooldown > 0) p.fireCooldown--;
    if (keys["Space"] && p.fireCooldown <= 0) {
      fireBullet(p);
      p.fireCooldown = p.fireRate;
    }

    if (p.invincible > 0) p.invincible--;
  }

  function fireBullet(p) {
    const offsets = p.powerLevel >= 3
      ? [-16, 0, 16]
      : p.powerLevel >= 2
        ? [-10, 10]
        : [0];

    for (const ox of offsets) {
      bullets.push({
        x: p.x + ox,
        y: p.y - p.h / 2,
        w: 4,
        h: 12,
        speed: 10,
        damage: 1,
        friendly: true,
      });
    }
  }

  // ── Enemies ────────────────────────────────────────────
  const ENEMY_TYPES = {
    small:  { w: 28, h: 28, hp: 1, speed: 2.5, score: 100, color: "#ff4444", fireRate: 0 },
    medium: { w: 40, h: 36, hp: 3, speed: 1.8, score: 300, color: "#ff8800", fireRate: 90 },
    large:  { w: 56, h: 48, hp: 8, speed: 1.0, score: 800, color: "#cc00ff", fireRate: 60 },
  };

  function spawnEnemy() {
    const types = level >= 5
      ? ["small", "small", "medium", "medium", "large"]
      : level >= 3
        ? ["small", "small", "medium", "medium"]
        : ["small", "small", "small", "medium"];

    const type = types[Math.floor(Math.random() * types.length)];
    const cfg = ENEMY_TYPES[type];
    const margin = cfg.w / 2 + 10;

    enemies.push({
      type,
      x: margin + Math.random() * (W - margin * 2),
      y: -cfg.h,
      w: cfg.w,
      h: cfg.h,
      hp: cfg.hp + Math.floor(level / 3),
      maxHp: cfg.hp + Math.floor(level / 3),
      speed: cfg.speed + level * 0.1,
      score: cfg.score,
      color: cfg.color,
      fireRate: cfg.fireRate,
      fireCooldown: cfg.fireRate > 0 ? cfg.fireRate + Math.random() * 60 : 0,
      wobble: Math.random() * Math.PI * 2,
    });
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);

    const w = e.w, h = e.h;

    // HP bar for medium/large
    if (e.maxHp > 1) {
      const barW = w;
      const ratio = e.hp / e.maxHp;
      ctx.fillStyle = "#333";
      ctx.fillRect(-barW / 2, -h / 2 - 8, barW, 4);
      ctx.fillStyle = ratio > 0.5 ? "#0f0" : "#f00";
      ctx.fillRect(-barW / 2, -h / 2 - 8, barW * ratio, 4);
    }

    ctx.fillStyle = e.color;
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 8;

    if (e.type === "small") {
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(-w / 2, -h / 2);
      ctx.lineTo(0, -h / 4);
      ctx.lineTo(w / 2, -h / 2);
      ctx.closePath();
      ctx.fill();
    } else if (e.type === "medium") {
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(-w / 2, 0);
      ctx.lineTo(-w / 3, -h / 2);
      ctx.lineTo(w / 3, -h / 2);
      ctx.lineTo(w / 2, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = "#ff00ff";
      ctx.fillRect(-w / 4, -h / 4, w / 2, h / 2);
    }

    ctx.restore();
  }

  function updateEnemies() {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.y += e.speed;
      e.x += Math.sin(frame * 0.03 + e.wobble) * 0.8;

      if (e.fireRate > 0) {
        e.fireCooldown--;
        if (e.fireCooldown <= 0) {
          bullets.push({
            x: e.x,
            y: e.y + e.h / 2,
            w: 4,
            h: 10,
            speed: 5,
            damage: 1,
            friendly: false,
          });
          e.fireCooldown = e.fireRate;
        }
      }

      if (e.y - e.h / 2 > H + 20) enemies.splice(i, 1);
    }
  }

  // ── Power-ups ──────────────────────────────────────────
  function spawnPowerUp(x, y) {
    if (Math.random() > 0.25) return;
    const types = ["life", "power", "speed"];
    powerUps.push({
      x, y,
      w: 24, h: 24,
      speed: 2,
      type: types[Math.floor(Math.random() * types.length)],
      wobble: 0,
    });
  }

  function drawPowerUp(pu) {
    ctx.save();
    ctx.translate(pu.x, pu.y + Math.sin(frame * 0.08 + pu.wobble) * 4);
    const colors = { life: "#ff3366", power: "#ffcc00", speed: "#00ff88" };
    const labels = { life: "♥", power: "P", speed: "S" };
    ctx.fillStyle = colors[pu.type];
    ctx.shadowColor = colors[pu.type];
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(labels[pu.type], 0, 1);
    ctx.restore();
  }

  function updatePowerUps() {
    for (let i = powerUps.length - 1; i >= 0; i--) {
      const pu = powerUps[i];
      pu.y += pu.speed;
      if (pu.y > H + 20) powerUps.splice(i, 1);
    }
  }

  // ── Particles ──────────────────────────────────────────
  function spawnExplosion(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const speed = 2 + Math.random() * 4;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 30 + Math.random() * 20,
        maxLife: 50,
        color,
        size: 2 + Math.random() * 3,
      });
    }
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      p.life--;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ── Bullets ────────────────────────────────────────────
  function updateBullets() {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.y += b.friendly ? -b.speed : b.speed;
      if (b.y < -20 || b.y > H + 20) bullets.splice(i, 1);
    }
  }

  function drawBullet(b) {
    ctx.save();
    if (b.friendly) {
      ctx.fillStyle = "#00ffff";
      ctx.shadowColor = "#00ffff";
    } else {
      ctx.fillStyle = "#ff4444";
      ctx.shadowColor = "#ff4444";
    }
    ctx.shadowBlur = 6;
    ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
    ctx.restore();
  }

  // ── Collision ──────────────────────────────────────────
  function rectsOverlap(a, b) {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
           Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  }

  function checkCollisions() {
    // Player bullets vs enemies
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];
      if (!b.friendly) continue;
      for (let ei = enemies.length - 1; ei >= 0; ei--) {
        const e = enemies[ei];
        if (rectsOverlap(b, e)) {
          bullets.splice(bi, 1);
          e.hp -= b.damage;
          if (e.hp <= 0) {
            score += e.score;
            spawnExplosion(e.x, e.y, e.color, 16);
            spawnPowerUp(e.x, e.y);
            enemies.splice(ei, 1);
          } else {
            spawnExplosion(b.x, b.y, "#fff", 4);
          }
          break;
        }
      }
    }

    // Enemy bullets vs player
    if (player.invincible <= 0) {
      for (let bi = bullets.length - 1; bi >= 0; bi--) {
        const b = bullets[bi];
        if (b.friendly) continue;
        if (rectsOverlap(b, player)) {
          bullets.splice(bi, 1);
          hitPlayer();
          break;
        }
      }

      // Enemy body vs player
      for (const e of enemies) {
        if (rectsOverlap(e, player)) {
          hitPlayer();
          e.hp = 0;
          spawnExplosion(e.x, e.y, e.color, 16);
          enemies.splice(enemies.indexOf(e), 1);
          break;
        }
      }
    }

    // Player vs power-ups
    for (let i = powerUps.length - 1; i >= 0; i--) {
      const pu = powerUps[i];
      if (rectsOverlap(pu, player)) {
        applyPowerUp(pu.type);
        powerUps.splice(i, 1);
      }
    }
  }

  function hitPlayer() {
    lives--;
    player.invincible = 120;
    player.powerLevel = 1;
    shakeTimer = 15;
    spawnExplosion(player.x, player.y, "#00bfff", 20);
    updateHUD();
    if (lives <= 0) endGame();
  }

  function applyPowerUp(type) {
    if (type === "life") {
      lives = Math.min(lives + 1, 5);
    } else if (type === "power") {
      player.powerLevel = Math.min(player.powerLevel + 1, 3);
    } else if (type === "speed") {
      player.fireRate = Math.max(4, player.fireRate - 1);
    }
    updateHUD();
  }

  // ── Spawning ───────────────────────────────────────────
  let spawnTimer = 0;

  function updateSpawning() {
    spawnTimer--;
    if (spawnTimer <= 0) {
      spawnEnemy();
      spawnTimer = Math.max(20, 60 - level * 5);
    }
  }

  // ── Level progression ──────────────────────────────────
  function checkLevelUp() {
    const newLevel = Math.floor(score / 2000) + 1;
    if (newLevel > level) {
      level = newLevel;
      updateHUD();
    }
  }

  // ── HUD ────────────────────────────────────────────────
  function updateHUD() {
    scoreEl.textContent = score;
    livesEl.textContent = lives;
    levelEl.textContent = level;
  }

  // ── Game flow ──────────────────────────────────────────
  function initGame() {
    score = 0;
    lives = 3;
    level = 1;
    frame = 0;
    spawnTimer = 0;
    player = createPlayer();
    bullets = [];
    enemies = [];
    particles = [];
    powerUps = [];
    initStars();
    updateHUD();
  }

  function startGame() {
    initGame();
    state = "playing";
    startScreen.classList.add("hidden");
    gameOverScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
  }

  function endGame() {
    state = "gameover";
    finalScoreEl.textContent = score;
    gameOverScreen.classList.remove("hidden");
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      pauseScreen.classList.remove("hidden");
    } else if (state === "paused") {
      state = "playing";
      pauseScreen.classList.add("hidden");
    }
  }

  $("start-btn").addEventListener("click", startGame);
  $("restart-btn").addEventListener("click", startGame);

  // ── Main loop ──────────────────────────────────────────
  function update() {
    if (state !== "playing") return;
    frame++;
    updateStars();
    updatePlayer();
    updateBullets();
    updateEnemies();
    updatePowerUps();
    updateParticles();
    updateSpawning();
    checkCollisions();
    checkLevelUp();
    if (shakeTimer > 0) shakeTimer--;
  }

  function draw() {
    ctx.save();
    if (shakeTimer > 0) {
      ctx.translate(
        (Math.random() - 0.5) * shakeTimer,
        (Math.random() - 0.5) * shakeTimer
      );
    }

    ctx.clearRect(0, 0, W, H);
    drawStars();

    if (state === "playing" || state === "paused") {
      for (const pu of powerUps) drawPowerUp(pu);
      for (const e of enemies) drawEnemy(e);
      for (const b of bullets) drawBullet(b);
      drawPlayer(player);
      drawParticles();
    }

    ctx.restore();
  }

  function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
  }

  initStars();
  loop();
})();
