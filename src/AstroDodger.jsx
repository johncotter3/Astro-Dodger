import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Crosshair, Gauge, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import {
  COMBAT_TUNING,
  awardSkill,
  chargeSpecial,
  circleHit,
  clamp,
  createPlayerState,
  decayCombo,
  getSafeStorage,
  releaseSpecial,
  safeStore,
  safeStoredBoolean,
  safeStoredNumber,
  spawnRate,
  tickPlayerCombat,
  tryBoost,
  waveForTime,
} from "./gameLogic.js";
import { loadAstroRenderer } from "./rendererLoader.js";

// Astro Dodger — solo 3D arcade web app with procedural graphics and sound.
// Controls: ⬅️ ➡️ move, ⬆️ boost, hold Space to charge, P pause. Mobile: on‑screen buttons.
// Notes:
//  • No wallet/web3 dependencies.
//  • Scoring & Best persist (localStorage). Live HUD draws from authoritative state.
//  • Death only on direct meteor collision (no hidden shockwaves).
//  • Three.js owns presentation; the gameplay simulation remains renderer-agnostic.

const MELODY = {
  collect: [660, 880, 1320],
  graze: [980, 1220],
  hit: [220, 180, 140],
  start: [523, 659, 784],
  over: [392, 349, 330, 262],
};

const RENDERER_COPY = {
  loading: { status: "BOOT", action: "Calibrating volume" },
  ready: { status: "LIVE", action: "Launch run" },
  failed: { status: "FAULT", action: "Retry renderer" },
};

const createInputState = () => ({
  left: false,
  right: false,
  specialHeld: false,
  specialReleased: false,
  boostHeld: false,
  boostQueued: false,
});

const createRunState = (width, height, best) => ({
  t: 0,
  player: createPlayerState(width / 2, height - 70),
  meteors: [],
  orbs: [],
  powerUps: [],
  bullets: [],
  parts: [],
  difficulty: 1,
  lastSpawn: 0,
  score: 0,
  scoreCarry: 0,
  best,
  shake: 0,
  wave: 1,
  multiplier: 1,
  maxMultiplier: 1,
  combo: 0,
  comboTimer: 0,
  hudTimer: 0,
  kills: 0,
  orbsCollected: 0,
  grazes: 0,
});

const combatSnapshot = (state) => ({
  boostCharges: state.player.boostCharges,
  boostRecharge: state.player.boostCharges >= COMBAT_TUNING.maxBoostCharges
    ? 1
    : state.player.boostRecharge / COMBAT_TUNING.boostRechargeSeconds,
  shieldSeconds: Math.ceil(state.player.inv),
  specialCharge: state.player.specialCharge,
  specialReady: state.player.specialCooldown <= 0
    ? 1
    : 1 - state.player.specialCooldown / COMBAT_TUNING.specialCooldownSeconds,
  multiplier: state.multiplier,
  combo: state.combo,
});

/**************************** Component ****************************/
export default function AstroDodger() { return <Game/>; }

// Pointer capture prevents a touch key from staying active when a finger slides away.
function ControlButton({ aria, onDown, onUp, onCancel = onUp, children, variant = "default" }) {
  return (
    <button
      type="button"
      aria-label={aria}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onDown();
      }}
      onPointerUp={(event) => {
        event.preventDefault();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        onUp();
      }}
      onPointerCancel={(event) => { event.preventDefault(); onCancel(); }}
      onPointerLeave={(event) => { event.preventDefault(); onCancel(); }}
      className={`control-key control-key--${variant}`}
    >
      {children}
    </button>
  );
}

function Game() {
  const storage = getSafeStorage(globalThis);
  const canvasRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0); // mirrored from stateRef for sidebar
  const [high, setHigh] = useState(() => safeStoredNumber(storage, "astro-high"));
  const [gameOver, setGameOver] = useState(false);
  const [muted, setMuted] = useState(() => safeStoredBoolean(storage, "astro-muted"));
  const [rendererStatus, setRendererStatus] = useState("loading");
  const [rendererAttempt, setRendererAttempt] = useState(0);
  const [coarsePointer, setCoarsePointer] = useState(false);
  const [wave, setWave] = useState(1);
  const [combatHud, setCombatHud] = useState(() => combatSnapshot(createRunState(800, 500, 0)));
  const [runSummary, setRunSummary] = useState(null);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(500);
  const keys = useRef(createInputState());
  const audioCtxRef = useRef(null);
  const mutedRef = useRef(muted);
  const rafRef = useRef(0);
  const timeoutRefs = useRef([]);
  const rendererRef = useRef(null);
  const dimensionsRef = useRef({ width: 800, height: 500 });

  // Authoritative state
  const stateRef = useRef(createRunState(800, 500, safeStoredNumber(storage, "astro-high")));

  // Responsive sizing
  useEffect(() => {
    const onResize = () => {
      const availableWidth = window.innerWidth - 24;
      const availableHeight = window.innerHeight - 180;
      const w = Math.min(920, Math.max(300, availableWidth));
      const heightLimit = window.innerWidth <= 760 ? 760 : 640;
      const h = Math.min(heightLimit, Math.max(360, availableHeight));
      const nextWidth = Math.floor(w);
      const nextHeight = Math.floor(h);
      const previous = dimensionsRef.current;
      const scaleX = nextWidth / previous.width;
      const scaleY = nextHeight / previous.height;
      const state = stateRef.current;

      state.player.x = clamp(state.player.x * scaleX, 24, nextWidth - 24);
      state.player.y = nextHeight - 70;
      for (const collection of [state.meteors, state.orbs, state.powerUps, state.bullets, state.parts]) {
        for (const item of collection) {
          item.x *= scaleX;
          item.y *= scaleY;
        }
      }

      dimensionsRef.current = { width: nextWidth, height: nextHeight };
      setWidth(nextWidth);
      setHeight(nextHeight);
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarsePointer(media.matches);
    sync(); media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => { mutedRef.current = muted; }, [muted]);

  // Three.js is intentionally outside the entry bundle. The shell paints first,
  // then the full renderer comes online without letting an unseen run advance.
  useEffect(() => {
    let cancelled = false;
    const initializeRenderer = async () => {
      const rendererModule = await loadAstroRenderer().catch(() => null);
      if (cancelled) return;
      if (!rendererModule) {
        setRendererStatus("failed");
        return;
      }

      try {
        const dimensions = dimensionsRef.current;
        rendererRef.current = new rendererModule.AstroThreeRenderer(
          canvasRef.current,
          dimensions.width,
          dimensions.height,
        );
        setRendererStatus("ready");
      } catch {
        setRendererStatus("failed");
      }
    };

    initializeRenderer();
    return () => { cancelled = true; };
  }, [rendererAttempt]);

  // Audio (initialized on first gesture)
  const beep = (freq = 440, duration = 0.08, type = "sine", gain = 0.03) => {
    if (mutedRef.current) return;
    try {
      if (!audioCtxRef.current) {
        const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
        audioCtxRef.current = new Ctx();
      }
      const ac = audioCtxRef.current;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = gain;
      o.connect(g); g.connect(ac.destination);
      const t = ac.currentTime; o.start(t); o.stop(t + duration);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    } catch (e) { /* audio optional */ }
  };

  const playSeq = (arr, gap = 0.05, dur = 0.07, type = "sine", gain = 0.03) => {
    arr.forEach((frequency, index) => {
      const timeout = setTimeout(() => beep(frequency, dur, type, gain), (gap + dur) * 1000 * index);
      timeoutRefs.current.push(timeout);
    });
  };

  // KB controls
  useEffect(() => {
    const down = (e) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", " "].includes(e.key)) e.preventDefault();
      if (["ArrowLeft","a","A"].includes(e.key)) keys.current.left = true;
      if (["ArrowRight","d","D"].includes(e.key)) keys.current.right = true;
      if (["ArrowUp","w","W"].includes(e.key)) {
        if (!e.repeat && !keys.current.boostHeld) keys.current.boostQueued = true;
        keys.current.boostHeld = true;
      }
      if (e.key === " ") keys.current.specialHeld = true;
      if (e.key === "p" || e.key === "P") togglePause();
      if (e.key === "Enter" && (!running || gameOver)) {
        if (rendererStatus === "failed") retryRenderer(); else start();
      }
    };
    const up = (e) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", " "].includes(e.key)) e.preventDefault();
      if (["ArrowLeft","a","A"].includes(e.key)) keys.current.left = false;
      if (["ArrowRight","d","D"].includes(e.key)) keys.current.right = false;
      if (["ArrowUp","w","W"].includes(e.key)) keys.current.boostHeld = false;
      if (e.key === " ") {
        keys.current.specialHeld = false;
        keys.current.specialReleased = true;
      }
    };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [rendererStatus, gameOver, running, width, height]);

  useEffect(() => {
    const releaseInputs = () => { keys.current = createInputState(); stateRef.current.player.specialCharge = 0; };
    const pauseWhenHidden = () => { if (document.hidden && running && !gameOver) setPaused(true); };
    window.addEventListener("blur", releaseInputs);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => { window.removeEventListener("blur", releaseInputs); document.removeEventListener("visibilitychange", pauseWhenHidden); };
  }, [running, gameOver]);

  // Start/restart
  const retryRenderer = () => {
    setRendererStatus("loading");
    setRendererAttempt((attempt) => attempt + 1);
  };

  const start = () => {
    if (rendererStatus !== "ready") return;
    const best = safeStoredNumber(storage, "astro-high");
    const nextRun = createRunState(width, height, best);
    keys.current = createInputState();
    setScore(0); setHigh(best); setWave(1); setGameOver(false); setPaused(false); setRunning(true);
    setRunSummary(null); setCombatHud(combatSnapshot(nextRun));
    stateRef.current = nextRun;
    playSeq(MELODY.start, 0.06, 0.08, "triangle", 0.05);
  };
  const togglePause = () => { if (!running || gameOver) return; setPaused(p => !p); };

  // Loop
  useEffect(() => {
    if (rendererStatus !== "ready") return;
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.033, Math.max(0, (now - last)/1000)); last = now;
      if (running && !paused && !gameOver) tick(dt);
      rendererRef.current?.render(stateRef.current, width, height);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [rendererStatus, running, paused, gameOver, width, height]);

  useEffect(() => () => {
    timeoutRefs.current.forEach(clearTimeout);
    timeoutRefs.current = [];
    audioCtxRef.current?.close?.();
    rendererRef.current?.dispose();
    rendererRef.current = null;
  }, []);

  const rand = (a,b) => a + Math.random()*(b-a);
  const spawn = () => {
    const s = stateRef.current; const rate = spawnRate(s.difficulty);
    if (s.t - s.lastSpawn > rate) {
      s.lastSpawn = s.t;
      const kind = s.difficulty > 3 && Math.random() < 0.28 ? "comet" : "meteor";
      s.meteors.push({ kind, x: rand(30, width-30), y: -40, r: kind === "comet" ? rand(10, 17) : rand(14, 28)*(1+Math.random()*0.4), vy: rand(kind === "comet" ? 250 : 120, kind === "comet" ? 340 : 220)*(1+s.difficulty*0.12), vx: rand(-35,35), rot: rand(0, Math.PI*2), spin: rand(-1.5,1.5), grazed: false });
      if (Math.random() < 0.55) s.orbs.push({ x: rand(30,width-30), y: -20, r: 8, vy: rand(90,160)*(1+s.difficulty*0.08), t: 0 });
      if (s.t > 12 && Math.random() < 0.045) s.powerUps.push({ x: rand(40,width-40), y: -20, r: 11, vy: 100, t: 0 });
    }
  };
  const explode = (x,y,color="#ffdd55") => { const s = stateRef.current; for (let i=0;i<20;i++) s.parts.push({ x, y, vx: rand(-120,120), vy: rand(-140,-40), life: rand(0.4,0.9), t:0, color }); };

  const tick = (dt) => {
    const s = stateRef.current; s.t += dt; s.difficulty += dt*0.05;
    const nextWave = waveForTime(s.t);
    if (nextWave !== s.wave) { s.wave = nextWave; setWave(nextWave); }
    s.shake = Math.max(0, s.shake - dt);
    decayCombo(s, dt);
    tickPlayerCombat(s.player, dt);

    // Input & player
    const speed = 280;
    let inputDirection = 0;
    if (keys.current.left !== keys.current.right) inputDirection = keys.current.left ? -1 : 1;
    if (inputDirection) s.player.vx = inputDirection * speed; else s.player.vx *= 0.86;

    if (keys.current.boostQueued) {
      const boostDirection = inputDirection || Math.sign(s.player.vx);
      if (tryBoost(s.player, boostDirection)) beep(880, 0.06, "square", 0.05);
      keys.current.boostQueued = false;
    }

    chargeSpecial(s.player, keys.current.specialHeld, dt);
    if (keys.current.specialReleased) {
      const special = releaseSpecial(s.player);
      if (special) {
        s.bullets.push({ x: s.player.x, y: s.player.y - 20, ...special });
        beep(1080, 0.11, "sawtooth", 0.055);
      }
      keys.current.specialReleased = false;
    }

    if (s.player.shot <= 0) {
      s.bullets.push({ x: s.player.x, y: s.player.y - 20, vy: -420, r: 4, pierce: 1, charged: false, charge: 0 });
      s.player.shot = COMBAT_TUNING.autoFireSeconds;
      beep(620, 0.025, "square", 0.018);
    }

    const boostVelocity = s.player.dash > 0 ? s.player.boostDirection * 520 : 0;
    s.player.x += (s.player.vx + boostVelocity) * dt;
    s.player.x = clamp(s.player.x, 24, width - 24);

    // Spawns & updates
    spawn();
    s.meteors.forEach(m => { m.vy += 8*dt; m.x += m.vx*dt; m.y += m.vy*dt; m.rot += m.spin*dt; }); s.meteors = s.meteors.filter(m => m.y - m.r < height + 60);
    s.orbs.forEach(o => { o.t += dt; o.y += o.vy*dt; }); s.orbs = s.orbs.filter(o => o.y - o.r < height + 20);
    s.powerUps.forEach(p => { p.t += dt; p.y += p.vy*dt; }); s.powerUps = s.powerUps.filter(p => p.y - p.r < height + 20);
    s.bullets.forEach(b => { b.y += b.vy*dt; }); s.bullets = s.bullets.filter(b => b.y > -20);
    s.parts.forEach(p => { p.t += dt; p.x += p.vx*dt; p.y += p.vy*dt; p.vy += 300*dt; }); s.parts = s.parts.filter(p => p.t < p.life);

    // Protective pickups resolve before hazards so a same-frame shield is fair.
    const px = s.player.x, py = s.player.y;
    for (let i = s.powerUps.length-1; i>=0; i--) {
      const p = s.powerUps[i];
      if (circleHit(p.x,p.y,p.r, px,py,16)) {
        s.powerUps.splice(i,1); s.player.inv = 6; explode(p.x,p.y,"#b794f4"); playSeq(MELODY.collect,0.04,0.07,"sine",0.04);
      }
    }

    // Projectile collisions. Charged shots spend pierce instead of vanishing on first contact.
    for (let i = s.bullets.length-1; i>=0; i--) {
      const b = s.bullets[i];
      for (let j = s.meteors.length-1; j>=0; j--) {
        const m = s.meteors[j];
        if (circleHit(b.x,b.y,b.r ?? 4, m.x,m.y,m.r)) {
          s.meteors.splice(j,1);
          b.pierce = (b.pierce ?? 1) - 1;
          explode(m.x,m.y,"#ffbb88"); s.shake = 0.12; playSeq(MELODY.hit,0.03,0.05,"square",0.05);
          awardSkill(s, 20 + Math.floor(5*s.difficulty), b.charged ? 0.4 : 0.25);
          s.kills += 1;
          if (b.pierce <= 0) { s.bullets.splice(i,1); break; }
        }
      }
    }

    // Direct hits and the one-time near-miss ring are mutually exclusive.
    for (let i = s.meteors.length-1; i>=0; i--) {
      const m = s.meteors[i];
      if (circleHit(m.x,m.y,m.r, px,py,16)) {
        const boostParry = s.player.boostInv > 0 && s.player.inv <= 0;
        if (s.player.inv > 0 || s.player.boostInv > 0) {
          s.meteors.splice(i,1); explode(m.x,m.y, boostParry ? "#b8ff63" : "#88ffff"); s.shake = 0.2; s.kills += 1;
          if (boostParry) awardSkill(s, 30 + Math.floor(5*s.difficulty), 0.35);
        } else {
          explode(px,py,"#ff7766"); s.shake = 0.4; playSeq(MELODY.hit,0.04,0.06,"sawtooth",0.05); gameOverNow(); return;
        }
      } else if (!m.grazed && circleHit(m.x,m.y,m.r + COMBAT_TUNING.grazePadding, px,py,16)) {
        m.grazed = true; s.grazes += 1; awardSkill(s, 12 + Math.floor(2*s.difficulty), 0.2); playSeq(MELODY.graze,0.02,0.04,"triangle",0.025);
      }
    }

    for (let i = s.orbs.length-1; i>=0; i--) {
      const o = s.orbs[i];
      if (circleHit(o.x,o.y,o.r, px,py,16)) {
        s.orbs.splice(i,1); explode(o.x,o.y,"#66eeff"); playSeq(MELODY.collect,0.03,0.05,"triangle",0.04);
        awardSkill(s, 50 + Math.floor(10*s.difficulty), 0.5); s.orbsCollected += 1;
      }
    }

    // Score over time (nonnegative)
    s.scoreCarry += 12 * Math.max(0, dt) * (1 + Math.max(0, s.difficulty) * 0.2);
    const earned = Math.floor(s.scoreCarry);
    if (earned > 0) { s.score += earned; s.scoreCarry -= earned; }
    s.best = Math.max(s.best, s.score); setScore(s.score); setHigh(s.best);
    s.hudTimer += dt;
    if (s.hudTimer >= 0.08) { s.hudTimer = 0; setCombatHud(combatSnapshot(s)); }
  };

  const gameOverNow = () => {
    setGameOver(true); setRunning(false);
    const s = stateRef.current;
    const finalBest = Math.max(s.best, s.score);
    s.best = finalBest;
    safeStore(storage, "astro-high", finalBest);
    setHigh(finalBest);
    setScore(s.score);
    setCombatHud(combatSnapshot(s));
    setRunSummary({ survival: Math.floor(s.t), wave: s.wave, kills: s.kills, orbs: s.orbsCollected, grazes: s.grazes, maxMultiplier: s.maxMultiplier });
    playSeq(MELODY.over, 0.08, 0.1, "sine", 0.05);
  };

  let weaponLabel = "ARMED";
  let weaponProgress = combatHud.specialReady;
  if (combatHud.specialCharge > 0) {
    weaponLabel = `HOLD ${Math.round(combatHud.specialCharge * 100)}%`;
    weaponProgress = combatHud.specialCharge;
  } else if (combatHud.specialReady < 1) {
    weaponLabel = `COOL ${Math.round(combatHud.specialReady * 100)}%`;
  }

  let chainLabel = "GRAZE TO LINK";
  if (combatHud.combo > 0) {
    chainLabel = `${combatHud.combo} LINK${combatHud.combo === 1 ? "" : "S"}`;
  }

  return (
    <div className="flight-shell">
      <main className="safe-game-shell flight-console">
        <header className="masthead">
          <div className="brand-lockup">
            <p className="kicker">Orbital salvage node <span>//</span> AD-07</p>
            <h1><span>Astro</span> Dodger</h1>
          </div>
          <div className="system-controls">
            <div className="link-status"><i /> Local link</div>
            <button
              type="button"
              className="utility-key"
              onClick={() => { const next = !muted; setMuted(next); safeStore(storage, "astro-muted", next); }}
              aria-label={muted ? "Turn sound on" : "Mute sound"}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              SND / {muted ? "OFF" : "ON"}
            </button>
            {running && !gameOver && (
              <button type="button" className="utility-key" onClick={togglePause}>
                {paused ? <Play size={16} /> : <Pause size={16} />}
                {paused ? "Resume" : "Pause"}
              </button>
            )}
          </div>
        </header>

        <section className="instrument-frame" style={{ aspectRatio: `${width} / ${height}` }} aria-label="Astro Dodger 3D playfield">
          <div className="frame-index frame-index--left">XJ-19 / FLIGHT VOLUME</div>
          <div className="frame-index frame-index--right" role="status" aria-live="polite">WEBGL // {RENDERER_COPY[rendererStatus].status}</div>
          <canvas ref={canvasRef} width={width} height={height} className="game-canvas" aria-busy={rendererStatus === "loading"} />
          <div className="screen-wash" aria-hidden="true" />
          <div className="reticle" aria-hidden="true"><span /><span /></div>

          {rendererStatus === "failed" && <div className="renderer-alert" role="alert">3D renderer unavailable. Retry, or enable WebGL and reload.</div>}

          <div className="flight-hud" aria-label="Run status">
            <div><span>Score</span><strong>{String(score).padStart(6, "0")}</strong></div>
            <div className="flight-hud__wave"><span>Threat cycle</span><strong>W-{String(wave).padStart(2, "0")}</strong></div>
            <div><span>Record</span><strong>{String(high).padStart(6, "0")}</strong></div>
          </div>

          <div className="combat-hud" aria-label="Combat status" aria-hidden={!running}>
            <div className="combat-readout combat-readout--boost">
              <span>Boost cells</span>
              <strong aria-label={`Boost ${combatHud.boostCharges} of ${COMBAT_TUNING.maxBoostCharges}`}>{combatHud.boostCharges}/{COMBAT_TUNING.maxBoostCharges}</strong>
              <div className="boost-pips" aria-hidden="true">
                {Array.from({ length: COMBAT_TUNING.maxBoostCharges }, (_, index) => <i key={index} className={index < combatHud.boostCharges ? "is-active" : ""} />)}
              </div>
              <div className="combat-meter" role="progressbar" aria-label="Boost recharge" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(combatHud.boostRecharge * 100)}>
                <i style={{ width: `${combatHud.boostRecharge * 100}%` }} />
              </div>
            </div>
            <div className={`combat-readout combat-readout--shield ${combatHud.shieldSeconds ? "is-active" : ""}`}>
              <span>Phase shield</span>
              <strong>{combatHud.shieldSeconds ? `${combatHud.shieldSeconds}s` : "EMPTY"}</strong>
              <small>{combatHud.shieldSeconds ? "CONTACT SAFE" : "SEEK AMBER"}</small>
            </div>
            <div className={`combat-readout combat-readout--weapon ${combatHud.specialCharge ? "is-charging" : ""}`}>
              <span>Overcharge</span>
              <strong>{weaponLabel}</strong>
              <div className="combat-meter" role="progressbar" aria-label="Overcharge weapon" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(weaponProgress * 100)}>
                <i style={{ width: `${weaponProgress * 100}%` }} />
              </div>
            </div>
            <div className={`combat-readout combat-readout--combo ${combatHud.combo ? "is-active" : ""}`}>
              <span>Salvage chain</span>
              <strong>&times;{combatHud.multiplier}</strong>
              <small>{chainLabel}</small>
            </div>
          </div>

          <p className="sr-only" aria-live="polite">{gameOver ? `Run ended at score ${score}` : paused ? "Run paused" : `Threat cycle ${wave}`}</p>

          {!running && !gameOver && (
            <div className="mission-overlay mission-overlay--boot">
              <div className="boot-sequence"><span>NAV</span><span>WEAPONS</span><span>SHIELD</span></div>
              <p>Debris corridor 7 // approach vector unstable</p>
              <h2>Stay in the lane.<br />Break what won&apos;t move.</h2>
              <button type="button" className="launch-key" onClick={rendererStatus === "failed" ? retryRenderer : start} disabled={rendererStatus === "loading"}>
                <Play size={18} fill="currentColor" /> {RENDERER_COPY[rendererStatus].action}
              </button>
              <small>{coarsePointer ? "Auto-fire armed · hold Charge · tap Boost" : "A/D steer · W boost · hold Space to charge · P pause"}</small>
            </div>
          )}
          {paused && running && (
            <div className="mission-overlay mission-overlay--pause">
              <p>Flight hold // systems nominal</p>
              <h2>Suspended</h2>
              <button type="button" className="launch-key" onClick={togglePause}><Play size={18} fill="currentColor" /> Resume</button>
            </div>
          )}
          {gameOver && (
            <div className="mission-overlay mission-overlay--failure">
              <p>Hull integrity // zero</p>
              <h2>Signal lost</h2>
              <div className="run-summary">
                <span><small>Final</small><strong>{score}</strong></span>
                <span><small>Record</small><strong>{high}</strong></span>
                {runSummary && <>
                  <span><small>Survived</small><strong>{runSummary.survival}s</strong></span>
                  <span><small>Wave</small><strong>W-{String(runSummary.wave).padStart(2, "0")}</strong></span>
                  <span><small>Breaks</small><strong>{runSummary.kills}</strong></span>
                  <span><small>Orbs</small><strong>{runSummary.orbs}</strong></span>
                  <span><small>Grazes</small><strong>{runSummary.grazes}</strong></span>
                  <span><small>Peak chain</small><strong>&times;{runSummary.maxMultiplier}</strong></span>
                </>}
              </div>
              <button type="button" className="launch-key" onClick={start}><RotateCcw size={18} /> Reboot run</button>
            </div>
          )}

          {coarsePointer && (
            <div className="touch-deck touch-deck--steer">
              <ControlButton aria="Move left" onDown={() => (keys.current.left = true)} onUp={() => (keys.current.left = false)}><ChevronLeft size={30} /></ControlButton>
              <ControlButton aria="Move right" onDown={() => (keys.current.right = true)} onUp={() => (keys.current.right = false)}><ChevronRight size={30} /></ControlButton>
            </div>
          )}
          {coarsePointer && (
            <div className="touch-deck touch-deck--actions">
              <ControlButton
                aria="Charge shot"
                variant="shoot"
                onDown={() => (keys.current.specialHeld = true)}
                onUp={() => { keys.current.specialHeld = false; keys.current.specialReleased = true; }}
                onCancel={() => { keys.current.specialHeld = false; keys.current.specialReleased = false; stateRef.current.player.specialCharge = 0; }}
              ><Crosshair size={27} /><span>Charge</span></ControlButton>
              <ControlButton
                aria="Boost"
                variant="dash"
                onDown={() => { if (!keys.current.boostHeld) keys.current.boostQueued = true; keys.current.boostHeld = true; }}
                onUp={() => { keys.current.boostHeld = false; }}
              ><Gauge size={27} /><span>Boost</span></ControlButton>
            </div>
          )}
        </section>

        <footer className="telemetry-rail">
          <div><span>Render</span><strong>Perspective / 46°</strong></div>
          <div><span>Shield pickup</span><strong>Amber octahedron</strong></div>
          <div><span>Weapons</span><strong>Auto / overcharge</strong></div>
          <p>AD-07 // Local flight computer // No telemetry uplink</p>
        </footer>
      </main>
    </div>
  );
}
