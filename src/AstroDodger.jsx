import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Crosshair, Gauge, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { circleHit, clamp, getSafeStorage, safeStore, safeStoredBoolean, safeStoredNumber, spawnRate, waveForTime } from "./gameLogic.js";
import { AstroThreeRenderer } from "./threeRenderer.js";

// Astro Dodger — solo 3D arcade web app with procedural graphics and sound.
// Controls: ⬅️ ➡️ move, ⬆️ dash, Space shoot, P pause. Mobile: on‑screen buttons.
// Notes:
//  • No wallet/web3 dependencies.
//  • Scoring & Best persist (localStorage). Live HUD draws from authoritative state.
//  • Death only on direct meteor collision (no hidden shockwaves).
//  • Three.js owns presentation; the gameplay simulation remains renderer-agnostic.

const MELODY = {
  collect: [660, 880, 1320],
  hit: [220, 180, 140],
  start: [523, 659, 784],
  over: [392, 349, 330, 262],
};

/**************************** Component ****************************/
export default function AstroDodger() { return <Game/>; }

// Pointer capture prevents a touch key from staying active when a finger slides away.
function ControlButton({ aria, onDown, onUp, children, variant = "default" }) {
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
      onPointerCancel={(event) => { event.preventDefault(); onUp(); }}
      onPointerLeave={(event) => { event.preventDefault(); onUp(); }}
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
  const [rendererFailed, setRendererFailed] = useState(false);
  const [coarsePointer, setCoarsePointer] = useState(false);
  const [wave, setWave] = useState(1);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(500);
  const keys = useRef({ left: false, right: false, up: false, shoot: false });
  const audioCtxRef = useRef(null);
  const mutedRef = useRef(muted);
  const rafRef = useRef(0);
  const timeoutRefs = useRef([]);
  const rendererRef = useRef(null);
  const dimensionsRef = useRef({ width: 800, height: 500 });

  // Authoritative state
  const stateRef = useRef({
    t: 0,
    player: { x: 400, y: 430, vx: 0, dash: 0, inv: 0, shot: 0 },
    meteors: [],
    orbs: [],
    powerUps: [],
    bullets: [],
    parts: [],
    difficulty: 1,
    lastSpawn: 0,
    score: 0,
    scoreCarry: 0,
    best: safeStoredNumber(storage, "astro-high"),
    shake: 0,
    wave: 1,
  });

  // Responsive sizing
  useEffect(() => {
    const onResize = () => {
      const availableWidth = window.innerWidth - 24;
      const availableHeight = window.innerHeight - 180;
      const w = Math.min(920, Math.max(300, availableWidth));
      const h = Math.min(640, Math.max(360, availableHeight));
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
      if (["ArrowUp","w","W"].includes(e.key)) keys.current.up = true;
      if (e.key === " ") keys.current.shoot = true;
      if (e.key === "p" || e.key === "P") togglePause();
      if (e.key === "Enter" && gameOver) start();
    };
    const up = (e) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", " "].includes(e.key)) e.preventDefault();
      if (["ArrowLeft","a","A"].includes(e.key)) keys.current.left = false;
      if (["ArrowRight","d","D"].includes(e.key)) keys.current.right = false;
      if (["ArrowUp","w","W"].includes(e.key)) keys.current.up = false;
      if (e.key === " ") keys.current.shoot = false;
    };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [gameOver, running, width, height]);

  useEffect(() => {
    const releaseInputs = () => { keys.current = { left: false, right: false, up: false, shoot: false }; };
    const pauseWhenHidden = () => { if (document.hidden && running && !gameOver) setPaused(true); };
    window.addEventListener("blur", releaseInputs);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => { window.removeEventListener("blur", releaseInputs); document.removeEventListener("visibilitychange", pauseWhenHidden); };
  }, [running, gameOver]);

  // Start/restart
  const start = () => {
    const best = safeStoredNumber(storage, "astro-high");
    keys.current = { left: false, right: false, up: false, shoot: false };
    setScore(0); setHigh(best); setWave(1); setGameOver(false); setPaused(false); setRunning(true);
    stateRef.current = { t: 0, player: { x: width/2, y: height - 70, vx: 0, dash: 0, inv: 0, shot: 0 }, meteors: [], orbs: [], powerUps: [], bullets: [], parts: [], difficulty: 1, lastSpawn: 0, score: 0, scoreCarry: 0, best, shake: 0, wave: 1 };
    playSeq(MELODY.start, 0.06, 0.08, "triangle", 0.05);
  };
  const togglePause = () => { if (!running || gameOver) return; setPaused(p => !p); };

  // Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!rendererRef.current) {
      try {
        rendererRef.current = new AstroThreeRenderer(canvas, width, height);
      } catch {
        setRendererFailed(true);
        return;
      }
    }
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.033, Math.max(0, (now - last)/1000)); last = now;
      if (running && !paused && !gameOver) tick(dt);
      rendererRef.current?.render(stateRef.current, width, height);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, paused, gameOver, width, height]);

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
      s.meteors.push({ kind, x: rand(30, width-30), y: -40, r: kind === "comet" ? rand(10, 17) : rand(14, 28)*(1+Math.random()*0.4), vy: rand(kind === "comet" ? 250 : 120, kind === "comet" ? 340 : 220)*(1+s.difficulty*0.12), vx: rand(-35,35), rot: rand(0, Math.PI*2), spin: rand(-1.5,1.5) });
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
    // Input & player
    const speed = 280; if (keys.current.left) s.player.vx = -speed; else if (keys.current.right) s.player.vx = speed; else s.player.vx *= 0.86;
    if (keys.current.up && s.player.dash <= 0) { s.player.dash = 0.22; beep(880, 0.06, "square", 0.05); }
    if (keys.current.shoot && s.player.shot <= 0) { s.bullets.push({ x: s.player.x, y: s.player.y - 20, vy: -420 }); s.player.shot = 0.25; beep(720, 0.05, "square", 0.04); }
    s.player.x += (s.player.vx + (s.player.dash>0 ? Math.sign(s.player.vx || 1)*220 : 0)) * dt;
    s.player.x = clamp(s.player.x, 24, width - 24);
    if (s.player.dash>0) s.player.dash -= dt; if (s.player.inv>0) s.player.inv -= dt; if (s.player.shot>0) s.player.shot -= dt;

    // Spawns & updates
    spawn();
    s.meteors.forEach(m => { m.vy += 8*dt; m.x += m.vx*dt; m.y += m.vy*dt; m.rot += m.spin*dt; }); s.meteors = s.meteors.filter(m => m.y - m.r < height + 60);
    s.orbs.forEach(o => { o.t += dt; o.y += o.vy*dt; }); s.orbs = s.orbs.filter(o => o.y - o.r < height + 20);
    s.powerUps.forEach(p => { p.t += dt; p.y += p.vy*dt; }); s.powerUps = s.powerUps.filter(p => p.y - p.r < height + 20);
    s.bullets.forEach(b => { b.y += b.vy*dt; }); s.bullets = s.bullets.filter(b => b.y > -20);
    s.parts.forEach(p => { p.t += dt; p.x += p.vx*dt; p.y += p.vy*dt; p.vy += 300*dt; }); s.parts = s.parts.filter(p => p.t < p.life);

    // Collisions (direct only)
    const px = s.player.x, py = s.player.y;
    for (let i = s.bullets.length-1; i>=0; i--) {
      const b = s.bullets[i];
      for (let j = s.meteors.length-1; j>=0; j--) {
        const m = s.meteors[j];
        if (circleHit(b.x,b.y,4, m.x,m.y,m.r)) {
          s.bullets.splice(i,1); s.meteors.splice(j,1);
          explode(m.x,m.y,"#ffbb88"); s.shake = 0.12; playSeq(MELODY.hit,0.03,0.05,"square",0.05); s.score += 20 + Math.floor(5*s.difficulty);
          break;
        }
      }
    }
    for (let i = s.meteors.length-1; i>=0; i--) { const m = s.meteors[i]; if (circleHit(m.x,m.y,m.r, px,py,16)) { if (s.player.inv > 0) { s.meteors.splice(i,1); explode(m.x,m.y,"#88ffff"); s.shake = 0.2; } else { explode(px,py,"#ff7766"); s.shake = 0.4; playSeq(MELODY.hit,0.04,0.06,"sawtooth",0.05); gameOverNow(); return; } } }
    for (let i = s.orbs.length-1; i>=0; i--) { const o = s.orbs[i]; if (circleHit(o.x,o.y,o.r, px,py,16)) { s.orbs.splice(i,1); explode(o.x,o.y,"#66eeff"); playSeq(MELODY.collect,0.03,0.05,"triangle",0.04); s.score += 50 + Math.floor(10*s.difficulty); } }
    for (let i = s.powerUps.length-1; i>=0; i--) { const p = s.powerUps[i]; if (circleHit(p.x,p.y,p.r, px,py,16)) { s.powerUps.splice(i,1); s.player.inv = 6; explode(p.x,p.y,"#b794f4"); playSeq(MELODY.collect,0.04,0.07,"sine",0.04); } }

    // Score over time (nonnegative)
    s.scoreCarry += 12 * Math.max(0, dt) * (1 + Math.max(0, s.difficulty) * 0.2);
    const earned = Math.floor(s.scoreCarry);
    if (earned > 0) { s.score += earned; s.scoreCarry -= earned; }
    s.best = Math.max(s.best, s.score); setScore(s.score); setHigh(s.best);
  };

  const gameOverNow = () => {
    setGameOver(true); setRunning(false);
    const s = stateRef.current; const finalBest = Math.max(s.best, s.score); s.best = finalBest; safeStore(storage, "astro-high", finalBest); setHigh(finalBest); setScore(s.score);
    playSeq(MELODY.over, 0.08, 0.1, "sine", 0.05);
  };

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
          <div className="frame-index frame-index--right">WEBGL // LIVE</div>
          <canvas ref={canvasRef} width={width} height={height} className="game-canvas" />
          <div className="screen-wash" aria-hidden="true" />
          <div className="reticle" aria-hidden="true"><span /><span /></div>

          {rendererFailed && <div className="renderer-alert" role="alert">3D renderer unavailable. Enable WebGL and reload.</div>}

          <div className="flight-hud" aria-live="polite">
            <div><span>Score</span><strong>{String(score).padStart(6, "0")}</strong></div>
            <div className="flight-hud__wave"><span>Threat cycle</span><strong>W-{String(wave).padStart(2, "0")}</strong></div>
            <div><span>Record</span><strong>{String(high).padStart(6, "0")}</strong></div>
          </div>

          {!running && !gameOver && (
            <div className="mission-overlay mission-overlay--boot">
              <div className="boot-sequence"><span>NAV</span><span>WEAPONS</span><span>SHIELD</span></div>
              <p>Debris corridor 7 // approach vector unstable</p>
              <h2>Stay in the lane.<br />Break what won&apos;t move.</h2>
              <button type="button" className="launch-key" onClick={start}><Play size={18} fill="currentColor" /> Launch run</button>
              <small>{coarsePointer ? "Touch deck armed" : "A/D steer · W dash · Space fire · P pause"}</small>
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
              <div className="run-summary"><span>Final {score}</span><span>Record {high}</span></div>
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
              <ControlButton aria="Shoot" variant="shoot" onDown={() => (keys.current.shoot = true)} onUp={() => (keys.current.shoot = false)}><Crosshair size={27} /></ControlButton>
              <ControlButton aria="Dash" variant="dash" onDown={() => (keys.current.up = true)} onUp={() => (keys.current.up = false)}><Gauge size={27} /></ControlButton>
            </div>
          )}
        </section>

        <footer className="telemetry-rail">
          <div><span>Render</span><strong>Perspective / 46°</strong></div>
          <div><span>Shield pickup</span><strong>Amber octahedron</strong></div>
          <div><span>Input</span><strong>{coarsePointer ? "Touch deck" : "Keyboard"}</strong></div>
          <p>AD-07 // Local flight computer // No telemetry uplink</p>
        </footer>
      </main>
    </div>
  );
}
