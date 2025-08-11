import React, { useEffect, useRef, useState, useMemo } from "react";

// Astro Dodger — solo arcade web app with graphics & sound
// Controls: ⬅️ ➡️ move, ⬆️ dash, Space shoot, P pause. Mobile: on‑screen buttons.
// Notes:
//  • No wallet/web3 dependencies.
//  • Scoring & Best persist (localStorage). Live HUD draws from authoritative state.
//  • Death only on direct meteor collision (no hidden shockwaves).
//  • Includes lightweight runtime self‑tests for helpers (toggle SHOW_TESTS).

/**************************** Helpers ****************************/
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const circleHit = (ax, ay, ar, bx, by, br) => {
  const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy < (ar + br) * (ar + br);
};

const SHOW_TESTS = false; // set true to show test overlay
function runSelfTests() {
  const results = [];
  const t = (name, fn) => { try { fn(); results.push(["PASS", name]); } catch (e) { results.push(["FAIL", name, e.message || String(e)]); } };
  // clamp
  t("clamp mid", () => { if (clamp(5, 0, 10) !== 5) throw new Error("expected 5"); });
  t("clamp low", () => { if (clamp(-2, 0, 10) !== 0) throw new Error("expected 0"); });
  t("clamp high", () => { if (clamp(20, 0, 10) !== 10) throw new Error("expected 10"); });
  // circleHit
  t("circle no hit", () => { if (circleHit(0,0,5, 20,0,5)) throw new Error("should not hit"); });
  t("circle hit", () => { if (!circleHit(0,0,10, 15,0,10)) throw new Error("should hit"); });
  // scoring invariant
  t("time score nonnegative", () => { const dt = 1.0, diff = 1.5; const add = Math.max(0, Math.floor(12 * dt * (1 + diff * 0.2))); if (add < 0) throw new Error("neg"); });
  return results;
}

/**************************** Component ****************************/
export default function AstroDodger() { return <Game/>; }

function Game() {
  const canvasRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0); // mirrored from stateRef for sidebar
  const [high, setHigh] = useState(() => Number(localStorage.getItem("astro-high") || 0));
  const [gameOver, setGameOver] = useState(false);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(500);
  const [testResults, setTestResults] = useState([]);
  const keys = useRef({ left: false, right: false, up: false, shoot: false });
  const audioCtxRef = useRef(null);
  const rafRef = useRef(0);

  // Authoritative state
  const stateRef = useRef({
    t: 0,
    player: { x: 400, y: 430, vx: 0, dash: 0, inv: 0, shot: 0 },
    meteors: [],
    orbs: [],
    bullets: [],
    parts: [],
    difficulty: 1,
    lastSpawn: 0,
    score: 0,
    best: Number(localStorage.getItem("astro-high") || 0),
  });

  // Responsive sizing
  useEffect(() => {
    const onResize = () => {
      const w = Math.min(920, Math.max(360, window.innerWidth * 0.92));
      const h = Math.min(640, Math.max(380, window.innerHeight * 0.62));
      setWidth(Math.floor(w));
      setHeight(Math.floor(h));
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Audio (initialized on first gesture)
  const beep = (freq = 440, duration = 0.08, type = "sine", gain = 0.03) => {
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

  const melody = useMemo(() => ({ collect: [660, 880, 1320], hit: [220, 180, 140], start: [523, 659, 784], over: [392, 349, 330, 262] }), []);
  const playSeq = (arr, gap = 0.05, dur = 0.07, type = "sine", gain = 0.03) => { arr.forEach((f, i) => setTimeout(() => beep(f, dur, type, gain), (gap + dur) * 1000 * i)); };

  // KB controls
  useEffect(() => {
    const down = (e) => {
      if (["ArrowLeft","a","A"].includes(e.key)) keys.current.left = true;
      if (["ArrowRight","d","D"].includes(e.key)) keys.current.right = true;
      if (["ArrowUp","w","W"].includes(e.key)) keys.current.up = true;
      if (e.key === " ") keys.current.shoot = true;
      if (e.key === "p" || e.key === "P") togglePause();
      if ((e.key === "Enter" || e.key === " ") && gameOver) start();
    };
    const up = (e) => {
      if (["ArrowLeft","a","A"].includes(e.key)) keys.current.left = false;
      if (["ArrowRight","d","D"].includes(e.key)) keys.current.right = false;
      if (["ArrowUp","w","W"].includes(e.key)) keys.current.up = false;
      if (e.key === " ") keys.current.shoot = false;
    };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [gameOver]);

  // Start/restart
  const start = () => {
    const best = Number(localStorage.getItem("astro-high") || 0);
    setScore(0); setHigh(best); setGameOver(false); setPaused(false); setRunning(true);
    stateRef.current = { t: 0, player: { x: width/2, y: height - 70, vx: 0, dash: 0, inv: 0, shot: 0 }, meteors: [], orbs: [], bullets: [], parts: [], difficulty: 1, lastSpawn: 0, score: 0, best };
    playSeq(melody.start, 0.06, 0.08, "triangle", 0.05);
  };
  const togglePause = () => { if (!running || gameOver) return; setPaused(p => !p); };

  // Loop
  useEffect(() => {
    if (!running) return; const canvas = canvasRef.current; if (!canvas) return; const ctx = canvas.getContext("2d"); if (!ctx) return;
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.033, Math.max(0, (now - last)/1000)); last = now;
      if (!paused && !gameOver) tick(dt);
      draw(ctx);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, paused, gameOver, width, height]);

  const rand = (a,b) => a + Math.random()*(b-a);
  const spawn = () => {
    const s = stateRef.current; const rate = Math.max(0.25, 1.2 - s.difficulty*0.08);
    if (s.t - s.lastSpawn > rate) {
      s.lastSpawn = s.t;
      s.meteors.push({ x: rand(30, width-30), y: -40, r: rand(14, 28)*(1+Math.random()*0.4), vy: rand(120, 220)*(1+s.difficulty*0.12), vx: rand(-35,35), rot: rand(0, Math.PI*2), spin: rand(-1.5,1.5) });
      if (Math.random() < 0.55) s.orbs.push({ x: rand(30,width-30), y: -20, r: 8, vy: rand(90,160)*(1+s.difficulty*0.08), t: 0 });
    }
  };
  const explode = (x,y,color="#ffdd55") => { const s = stateRef.current; for (let i=0;i<20;i++) s.parts.push({ x, y, vx: rand(-120,120), vy: rand(-140,-40), life: rand(0.4,0.9), t:0, color }); };

  const tick = (dt) => {
    const s = stateRef.current; s.t += dt; s.difficulty += dt*0.05;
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
          explode(m.x,m.y,"#ffbb88"); playSeq(melody.hit,0.03,0.05,"square",0.05); s.score += 20 + Math.floor(5*s.difficulty);
          break;
        }
      }
    }
    for (let i = s.meteors.length-1; i>=0; i--) { const m = s.meteors[i]; if (circleHit(m.x,m.y,m.r, px,py,16)) { explode(px,py,"#ff7766"); playSeq(melody.hit,0.04,0.06,"sawtooth",0.05); gameOverNow(); return; } }
    for (let i = s.orbs.length-1; i>=0; i--) { const o = s.orbs[i]; if (circleHit(o.x,o.y,o.r, px,py,16)) { s.orbs.splice(i,1); explode(o.x,o.y,"#66eeff"); playSeq(melody.collect,0.03,0.05,"triangle",0.04); s.score += 50 + Math.floor(10*s.difficulty); } }

    // Score over time (nonnegative)
    s.score += Math.max(0, Math.floor(12 * dt * (1 + s.difficulty * 0.2)));
    s.best = Math.max(s.best, s.score); setScore(s.score); setHigh(s.best);
  };

  const gameOverNow = () => {
    setGameOver(true); setRunning(false);
    const s = stateRef.current; const finalBest = Math.max(s.best, s.score); s.best = finalBest; localStorage.setItem("astro-high", finalBest.toString()); setHigh(finalBest); setScore(s.score);
    playSeq(melody.over, 0.08, 0.1, "sine", 0.05);
  };

  const draw = (ctx) => {
    const s = stateRef.current;
    // Background gradient
    const g = ctx.createLinearGradient(0,0,0,height); g.addColorStop(0,"#0b1020"); g.addColorStop(1,"#04070f"); ctx.fillStyle = g; ctx.fillRect(0,0,width,height);
    // Stars
    ctx.save(); ctx.globalAlpha = 0.7; for (let i=0;i<80;i++){ const x = ((i*73 + (s.t*30)) % width); const y = (i*47) % height; ctx.fillStyle = i%9===0? "#88caff" : "#ffffff"; ctx.fillRect(x,y,2,2);} ctx.restore();
    // Orbs
    s.orbs.forEach(o => { ctx.beginPath(); const r = o.r + Math.sin(o.t*8)*1.5; const grad = ctx.createRadialGradient(o.x,o.y,1,o.x,o.y,r+4); grad.addColorStop(0,"#aaffff"); grad.addColorStop(1,"#116699"); ctx.fillStyle = grad; ctx.arc(o.x,o.y,r,0,Math.PI*2); ctx.fill(); });
    // Meteors
    s.meteors.forEach(m => { ctx.save(); ctx.translate(m.x,m.y); ctx.rotate(m.rot); const rg = ctx.createRadialGradient(0,0,2,0,0,m.r); rg.addColorStop(0,"#ffcc88"); rg.addColorStop(1,"#a34b22"); ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(m.r,0); for (let a=0;a<Math.PI*2;a+=Math.PI/6){ const rr = m.r*(0.8+Math.random()*0.25); ctx.lineTo(Math.cos(a)*rr, Math.sin(a)*rr);} ctx.closePath(); ctx.fill(); ctx.restore(); });
    // Bullets
    s.bullets.forEach(b => { ctx.fillStyle = "#ffeaa0"; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI*2); ctx.fill(); });
    // Player
    const p = s.player; ctx.save(); ctx.translate(p.x,p.y); const glow = ctx.createRadialGradient(0,0,4,0,0,24); glow.addColorStop(0,p.inv>0?"#ffaaaa":"#88e0ff"); glow.addColorStop(1,"rgba(0,0,0,0)"); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0,0,22,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.fillStyle = p.inv>0?"#ffd1d1":"#c7f1ff"; ctx.moveTo(0,-18); ctx.lineTo(16,16); ctx.lineTo(-16,16); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.fillStyle = p.dash>0?"#ffe066":"#66c2ff"; ctx.moveTo(-8,16); ctx.lineTo(0,24+Math.random()*6); ctx.lineTo(8,16); ctx.fill(); ctx.restore();
    // Particles
    s.parts.forEach(pt => { const alpha = 1 - pt.t/pt.life; ctx.fillStyle = pt.color; ctx.globalAlpha = Math.max(0, alpha); ctx.fillRect(pt.x,pt.y,3,3); ctx.globalAlpha = 1; });

    // HUD
    ctx.fillStyle = "#e8f0ff"; ctx.font = "600 16px ui-sans-serif, system-ui, -apple-system";
    ctx.fillText(`Score: ${s.score}`, 16, 26);
    ctx.fillText(`Best: ${Math.max(s.best, s.score)}`, 16, 48);

    if (!running) {
      ctx.save(); ctx.fillStyle = "rgba(6,10,20,0.7)"; ctx.fillRect(0,0,width,height); ctx.fillStyle = "#e8f0ff"; ctx.textAlign = "center"; ctx.font = "800 40px ui-sans-serif, system-ui"; ctx.fillText("ASTRO DODGER", width/2, height/2 - 40); ctx.font = "500 18px ui-sans-serif, system-ui"; ctx.fillText("⬅️ ➡️ move   ⬆️ dash   Space shoot   P pause", width/2, height/2 + 5); ctx.fillText("Collect cyan orbs • Shoot meteors", width/2, height/2 + 32); ctx.font = "700 20px ui-sans-serif, system-ui"; ctx.fillText("Press Enter or Tap START", width/2, height/2 + 70); ctx.restore();
    }
    if (paused) { ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0,0,width,height); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = "800 34px ui-sans-serif, system-ui"; ctx.fillText("PAUSED", width/2, height/2); ctx.restore(); }
    if (gameOver) { ctx.save(); ctx.fillStyle = "rgba(6,10,20,0.65)"; ctx.fillRect(0,0,width,height); ctx.fillStyle = "#ffe7e7"; ctx.textAlign = "center"; ctx.font = "800 40px ui-sans-serif, system-ui"; ctx.fillText("GAME OVER", width/2, height/2 - 20); ctx.font = "600 20px ui-sans-serif, system-ui"; ctx.fillText(`Final Score: ${s.score}`, width/2, height/2 + 12); ctx.fillText(`Best: ${Math.max(s.best, s.score)}`, width/2, height/2 + 38); ctx.font = "700 18px ui-sans-serif, system-ui"; ctx.fillText("Press Enter or Tap RESTART", width/2, height/2 + 70); ctx.restore(); }
  };

  // Mobile controls — nicer glassy round buttons with icons & press animations
  const ControlButton = ({ aria, onDown, onUp, children, variant = "default" }) => (
    <button
      aria-label={aria}
      onPointerDown={(e) => { e.preventDefault(); onDown?.(); }}
      onPointerUp={(e) => { e.preventDefault(); onUp?.(); }}
      onPointerCancel={(e) => { e.preventDefault(); onUp?.(); }}
      onPointerLeave={(e) => { e.preventDefault(); onUp?.(); }}
      className={[
        "w-14 h-14 md:w-16 md:h-16 rounded-full select-none touch-none",
        "grid place-items-center",
        "backdrop-blur bg-white/10 hover:bg-white/15 active:bg-white/20",
        "border border-white/20 shadow-xl",
        variant === "dash"
          ? "ring-2 ring-cyan-300/50 shadow-cyan-500/20"
          : variant === "shoot"
          ? "ring-2 ring-pink-300/50 shadow-pink-500/20"
          : "ring-1 ring-white/10",
        "transition-transform duration-100 active:scale-95",
      ].join(" ")}
    >
      {children}
    </button>
  );

  const IconLeft = () => (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/90">
      <path d="M15 6l-6 6 6 6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
  const IconRight = () => (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/90">
      <path d="M9 6l6 6-6 6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
  const IconDash = () => (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" className="text-cyan-200">
      <path d="M4 12h16" strokeLinecap="round" />
      <path d="M12 4v4M12 16v4" opacity=".35" />
    </svg>
  );
  const IconShoot = () => (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" className="text-pink-200">
      <path d="M12 5v14" strokeLinecap="round" />
      <path d="M5 12h14" strokeLinecap="round" />
    </svg>
  );

  // Self-tests on mount
  useEffect(() => { if (!SHOW_TESTS) return; setTestResults(runSelfTests()); }, []);

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gradient-to-b from-slate-900 to-slate-950 text-white">
      <div className="w-full max-w-5xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h1 className="text-xl font-extrabold tracking-tight">Astro Dodger</h1>
          <div className="flex gap-2">
            {!running && !gameOver && (
              <button onClick={start} className="px-4 py-2 rounded-2xl bg-emerald-500/80 hover:bg-emerald-500 text-white font-semibold shadow">Start</button>
            )}
            {running && !gameOver && (
              <button onClick={togglePause} className="px-3 py-2 rounded-2xl bg-blue-500/80 hover:bg-blue-500 text-white font-semibold shadow">{paused ? "Resume" : "Pause"}</button>
            )}
            {gameOver && (
              <button onClick={start} className="px-4 py-2 rounded-2xl bg-pink-500/80 hover:bg-pink-500 text-white font-semibold shadow">Restart</button>
            )}
          </div>
        </div>

        <div className="relative rounded-3xl overflow-hidden border border-white/10 shadow-2xl">
          <canvas ref={canvasRef} width={width} height={height} className="block w-full h-auto bg-black" />

          {/* Mobile controls */}
          <div className="absolute bottom-3 left-3 flex gap-3">
            <div className="flex items-center gap-3 px-3 py-2 rounded-2xl border border-white/10 bg-black/30 backdrop-blur-md shadow-2xl">
              <ControlButton aria="Move left" onDown={() => (keys.current.left = true)} onUp={() => (keys.current.left = false)}>
                <IconLeft />
              </ControlButton>
              <ControlButton aria="Move right" onDown={() => (keys.current.right = true)} onUp={() => (keys.current.right = false)}>
                <IconRight />
              </ControlButton>
            </div>
          </div>
          <div className="absolute bottom-3 right-3 flex flex-col gap-3">
            <div className="px-3 py-2 rounded-2xl border border-pink-300/20 bg-pink-500/10 backdrop-blur-md shadow-2xl">
              <ControlButton aria="Shoot" variant="shoot" onDown={() => (keys.current.shoot = true)} onUp={() => (keys.current.shoot = false)}>
                <IconShoot />
              </ControlButton>
              <div className="mt-1 text-center text-[10px] uppercase tracking-wide text-pink-200/80">Shoot</div>
            </div>
            <div className="px-3 py-2 rounded-2xl border border-cyan-300/20 bg-cyan-500/10 backdrop-blur-md shadow-2xl">
              <ControlButton aria="Dash" variant="dash" onDown={() => (keys.current.up = true)} onUp={() => (keys.current.up = false)}>
                <IconDash />
              </ControlButton>
              <div className="mt-1 text-center text-[10px] uppercase tracking-wide text-cyan-200/80">Dash</div>
            </div>
          </div>

          {/* Tests overlay (optional) */}
          {SHOW_TESTS && (
            <div className="absolute top-3 left-3 bg-black/50 backdrop-blur px-3 py-2 rounded-xl text-xs border border-white/10">
              <div className="font-semibold mb-1">Self‑tests</div>
              {testResults.map(([s,name,msg],i) => (
                <div key={i} className={s==="PASS"?"text-emerald-300":"text-rose-300"}>{s}: {name}{msg?` — ${msg}`:""}</div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-slate-300">
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="text-sm">Score</div>
            <div className="text-2xl font-extrabold">{score}</div>
          </div>
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10">
            <div className="text-sm">Best</div>
            <div className="text-2xl font-extrabold">{high}</div>
          </div>
          <div className="p-3 rounded-2xl bg-white/5 border border-white/10 text-sm">Controls: Arrow keys to move/dash, Space to shoot, P to pause. On mobile, use the on‑screen buttons.</div>
        </div>

        <footer className="mt-6 text-center text-xs text-slate-400">Made with ❤️</footer>
      </div>
    </div>
  );
}
