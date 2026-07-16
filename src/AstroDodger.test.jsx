import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import AstroDodger from './AstroDodger.jsx';

const rendererHarness = vi.hoisted(() => ({
  failConstructor: false,
  failLoader: false,
  deferred: false,
  pending: [],
  instances: [],
  latestState: null,
}));

vi.mock('./rendererLoader.js', () => {
  class MockThreeRenderer {
    constructor(canvas, width, height) {
      if (rendererHarness.failConstructor) throw new Error('WebGL unavailable');
      this.canvas = canvas;
      this.width = width;
      this.height = height;
      this.render = vi.fn((state) => { rendererHarness.latestState = state; });
      this.dispose = vi.fn();
      rendererHarness.instances.push(this);
    }
  }

  return {
    loadAstroRenderer: vi.fn(() => {
      if (rendererHarness.failLoader) return Promise.reject(new Error('Chunk unavailable'));
      if (rendererHarness.deferred) {
        return new Promise((resolve) => rendererHarness.pending.push(() => resolve({ AstroThreeRenderer: MockThreeRenderer })));
      }
      return Promise.resolve({ AstroThreeRenderer: MockThreeRenderer });
    }),
  };
});

async function settleRenderer() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function renderReady(ui = <AstroDodger />) {
  const result = render(ui);
  await settleRenderer();
  return result;
}

function installMatchMedia(matches = false) {
  const listeners = new Set();
  const media = {
    matches,
    media: '(pointer: coarse)',
    addEventListener: vi.fn((_, listener) => listeners.add(listener)),
    removeEventListener: vi.fn((_, listener) => listeners.delete(listener)),
    setMatches(next) {
      this.matches = next;
      listeners.forEach((listener) => listener({ matches: next }));
    },
  };
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => media) });
  return media;
}

function installAnimationFrame() {
  let now = 0;
  let nextId = 0;
  const callbacks = new Map();
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.stubGlobal('requestAnimationFrame', (callback) => {
    nextId += 1;
    callbacks.set(nextId, callback);
    return nextId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id) => callbacks.delete(id));

  const step = (count = 1, milliseconds = 33) => {
    for (let index = 0; index < count; index += 1) {
      now += milliseconds;
      const current = [...callbacks.values()];
      callbacks.clear();
      act(() => current.forEach((callback) => callback(now)));
    }
  };

  return { callbacks, step };
}

function installAudioContext({ throwOnCreate = false } = {}) {
  const oscillator = {
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    frequency: { value: 0 },
    type: 'sine',
  };
  const gain = {
    connect: vi.fn(),
    gain: {
      value: 0,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
  };
  const context = {
    currentTime: 2,
    destination: {},
    createOscillator: vi.fn(() => {
      if (throwOnCreate) throw new Error('audio blocked');
      return oscillator;
    }),
    createGain: vi.fn(() => gain),
    close: vi.fn(),
  };
  const Constructor = vi.fn(function AudioContextMock() {
    Object.assign(this, context);
  });
  Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: Constructor });
  return { Constructor, context, gain, oscillator };
}

function launch() {
  fireEvent.click(screen.getByRole('button', { name: 'Launch run' }));
}

function baseMeteor(state, overrides = {}) {
  return {
    kind: 'meteor', x: state.player.x, y: state.player.y, r: 20,
    vy: 0, vx: 0, rot: 0, spin: 0, grazed: false, ...overrides,
  };
}

describe('Astro Dodger UI and simulation', () => {
  beforeEach(() => {
    rendererHarness.failConstructor = false;
    rendererHarness.failLoader = false;
    rendererHarness.deferred = false;
    rendererHarness.pending.length = 0;
    rendererHarness.instances.length = 0;
    rendererHarness.latestState = null;
    installMatchMedia(false);
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { configurable: true, writable: true, value: undefined });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  it('paints the shell before loading Three.js, waits to run, and initializes at the latest dimensions', async () => {
    rendererHarness.deferred = true;
    const raf = installAnimationFrame();
    render(<AstroDodger />);

    const launchButton = screen.getByRole('button', { name: 'Calibrating volume' });
    expect(launchButton).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('WEBGL // BOOT');
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByLabelText('Astro Dodger 3D playfield').querySelector('canvas')).toHaveAttribute('aria-busy', 'true');
    expect(rendererHarness.instances).toHaveLength(0);
    expect(raf.callbacks.size).toBe(0);

    // Keyboard launch attempts are ignored while the renderer chunk is pending.
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    fireEvent(window, new Event('resize'));
    await act(async () => {
      rendererHarness.pending.shift()();
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: 'Launch run' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('WEBGL // LIVE');
    expect(rendererHarness.instances).toHaveLength(1);
    expect(rendererHarness.instances[0]).toMatchObject({ width: 366, height: 664 });
    expect(raf.callbacks.size).toBe(1);
  });

  it('ignores a renderer chunk that resolves after unmount', async () => {
    rendererHarness.deferred = true;
    installAnimationFrame();
    const { unmount } = render(<AstroDodger />);
    unmount();

    await act(async () => {
      rendererHarness.pending.shift()();
      await Promise.resolve();
    });

    expect(rendererHarness.instances).toHaveLength(0);
  });

  it('announces a renderer chunk failure and retries successfully from the action button', async () => {
    rendererHarness.failLoader = true;
    installAnimationFrame();
    await renderReady();

    expect(screen.getByRole('alert')).toHaveTextContent('3D renderer unavailable');
    expect(screen.getByRole('status')).toHaveTextContent('WEBGL // FAULT');
    const retry = screen.getByRole('button', { name: 'Retry renderer' });
    expect(retry).toBeEnabled();

    rendererHarness.failLoader = false;
    fireEvent.click(retry);
    expect(screen.getByRole('button', { name: 'Calibrating volume' })).toBeDisabled();
    await settleRenderer();

    expect(screen.getByRole('status')).toHaveTextContent('WEBGL // LIVE');
    expect(screen.getByRole('button', { name: 'Launch run' })).toBeEnabled();
    expect(rendererHarness.instances).toHaveLength(1);
  });

  it('renders the application shell, persisted score, and mute preference', async () => {
    localStorage.setItem('astro-high', '321');
    const raf = installAnimationFrame();
    await renderReady(<App />);
    raf.step();

    expect(screen.getByRole('heading', { name: 'Astro Dodger' })).toBeVisible();
    expect(screen.getByText('000321')).toBeVisible();
    expect(rendererHarness.instances).toHaveLength(1);

    const mute = screen.getByRole('button', { name: 'Mute sound' });
    fireEvent.click(mute);
    expect(screen.getByRole('button', { name: 'Turn sound on' })).toHaveTextContent('SND / OFF');
    expect(localStorage.getItem('astro-muted')).toBe('true');
    launch();
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    raf.step();
  });

  it('stays usable when browser storage access is blocked', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => { throw new Error('Storage access denied'); },
    });

    try {
      const raf = installAnimationFrame();
      await expect(renderReady()).resolves.toBeDefined();
      raf.step();
      expect(screen.getByRole('heading', { name: 'Astro Dodger' })).toBeVisible();
      launch();
      expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
      else delete globalThis.localStorage;
    }
  });

  it('launches with Enter, preserves a live run, and handles keyboard movement, pause, and edge-triggered boost', async () => {
    const raf = installAnimationFrame();
    await renderReady();
    fireEvent.keyDown(window, { key: 'p' });
    fireEvent.keyDown(window, { key: 'Enter' });
    raf.step();

    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
    const state = rendererHarness.latestState;
    expect(state.bullets.some((bullet) => !bullet.charged)).toBe(true);

    state.score = 77;
    fireEvent.keyDown(window, { key: 'Enter' });
    raf.step();
    expect(rendererHarness.latestState).toBe(state);
    expect(state.score).toBeGreaterThanOrEqual(77);

    fireEvent.keyDown(window, { key: 'p' });
    expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(2);
    fireEvent.keyDown(window, { key: 'P' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    raf.step();
    expect(state.player.vx).toBe(-280);
    expect(state.player.dash).toBeGreaterThan(0);
    expect(state.player.boostDirection).toBe(-1);
    expect(state.player.boostCharges).toBe(1);

    fireEvent.keyDown(window, { key: 'ArrowUp', repeat: true });
    raf.step();
    expect(state.player.boostCharges).toBe(1);

    fireEvent.keyUp(window, { key: 'ArrowLeft' });
    fireEvent.keyUp(window, { key: 'ArrowUp' });
    fireEvent.blur(window);
    raf.step();
    expect(state.player.vx).toBeGreaterThan(-280);

    fireEvent.keyDown(window, { key: 'd' });
    raf.step();
    expect(state.player.vx).toBe(280);
    fireEvent.keyUp(window, { key: 'D' });
  });

  it('spawns both threat profiles, advances waves, scores survival, and culls expired entities', async () => {
    const raf = installAnimationFrame();
    await renderReady();
    launch();
    raf.step(40);
    const state = rendererHarness.latestState;

    expect(state.score).toBeGreaterThan(0);

    state.t = 19.99;
    raf.step();
    expect(screen.getByText('W-02')).toBeVisible();

    state.difficulty = 4;
    state.lastSpawn = 0;
    state.meteors = [];
    state.orbs = [];
    state.powerUps = [];
    Math.random.mockReturnValue(0);
    raf.step();
    expect(state.meteors[0].kind).toBe('comet');
    expect(state.orbs).toHaveLength(1);
    expect(state.powerUps).toHaveLength(1);

    state.lastSpawn = 0;
    state.meteors = [];
    state.orbs = [];
    state.powerUps = [];
    Math.random.mockReturnValue(0.9);
    raf.step();
    expect(state.meteors[0].kind).toBe('meteor');
    expect(state.orbs).toHaveLength(0);
    expect(state.powerUps).toHaveLength(0);
    Math.random.mockReturnValue(0.5);

    state.lastSpawn = Number.POSITIVE_INFINITY;
    state.meteors = [baseMeteor(state, { y: 700 })];
    state.orbs = [{ x: 20, y: 700, r: 8, vy: 0, t: 0 }];
    state.powerUps = [{ x: 20, y: 700, r: 11, vy: 0, t: 0 }];
    state.bullets = [{ x: 20, y: -30, r: 4, vy: 0, pierce: 1 }];
    state.parts = [{ x: 20, y: 20, vx: 0, vy: 0, t: 1, life: 0.5 }];
    raf.step();
    expect(state.meteors).toHaveLength(0);
    expect(state.orbs).toHaveLength(0);
    expect(state.powerUps).toHaveLength(0);
    expect(state.parts).toHaveLength(0);
  });

  it('resolves pickups first, supports piercing fire, and tracks grazes, chains, shields, and run summary', async () => {
    const raf = installAnimationFrame();
    await renderReady();
    launch();
    raf.step();
    const state = rendererHarness.latestState;
    state.lastSpawn = Number.POSITIVE_INFINITY;

    // A shield collected on the collision frame protects the player immediately.
    state.meteors = [];
    state.orbs = [{ x: state.player.x, y: state.player.y, r: 8, vy: 0, t: 0 }];
    state.powerUps = [{ x: state.player.x, y: state.player.y, r: 11, vy: 0, t: 0 }];
    raf.step();
    expect(state.orbs).toHaveLength(0);
    expect(state.powerUps).toHaveLength(0);
    expect(state.player.inv).toBeGreaterThan(0);
    expect(state.orbsCollected).toBe(1);
    expect(state.combo).toBe(1);

    state.meteors = [baseMeteor(state)];
    state.powerUps = [{ x: state.player.x, y: state.player.y, r: 11, vy: 0, t: 0 }];
    state.player.inv = 0;
    raf.step();
    expect(state.meteors).toHaveLength(0);
    expect(screen.queryByText('Signal lost')).not.toBeInTheDocument();

    // Miss paths leave all objects intact.
    state.player.inv = 0;
    state.player.shot = 1;
    state.bullets = [{ x: 40, y: 40, vy: 0 }];
    state.meteors = [baseMeteor(state, { x: 200, y: 40 })];
    state.powerUps = [{ x: 40, y: 40, r: 11, vy: 0, t: 0 }];
    raf.step();
    expect(state.bullets).toHaveLength(1);
    expect(state.meteors).toHaveLength(1);
    expect(state.powerUps).toHaveLength(1);

    // A charged projectile spends pierce across multiple hazards.
    state.bullets = [{ x: 50, y: 50, vy: 0, r: 8, charged: true, pierce: 2 }];
    state.meteors = [baseMeteor(state, { x: 50, y: 50 }), baseMeteor(state, { x: 50, y: 50 })];
    raf.step();
    expect(state.bullets).toHaveLength(0);
    expect(state.meteors).toHaveLength(0);
    expect(state.kills).toBe(3);

    // A near miss awards once, then the chain timer expires.
    state.meteors = [baseMeteor(state, { x: state.player.x + 55 })];
    const scoreBeforeGraze = state.score;
    raf.step();
    expect(state.meteors[0].grazed).toBe(true);
    expect(state.grazes).toBe(1);
    expect(state.score).toBeGreaterThan(scoreBeforeGraze);
    const comboAfterGraze = state.combo;
    raf.step();
    expect(state.combo).toBe(comboAfterGraze);
    state.comboTimer = 0.01;
    raf.step();
    expect(state.combo).toBe(0);
    expect(state.multiplier).toBe(1);

    // A normal projectile takes the default radius/pierce path.
    state.bullets = [{ x: 50, y: 50, vy: 0, charged: false }];
    state.meteors = [baseMeteor(state, { x: 50, y: 50 })];
    raf.step();
    expect(state.bullets).toHaveLength(0);

    state.player.inv = 6;
    state.meteors = [baseMeteor(state)];
    raf.step();
    expect(state.meteors).toHaveLength(0);
    expect(screen.queryByText('Signal lost')).not.toBeInTheDocument();

    state.player.inv = 0;
    state.meteors = [baseMeteor(state)];
    raf.step();
    expect(screen.getByText('Signal lost')).toBeVisible();
    expect(screen.getByText('Survived')).toBeVisible();
    expect(screen.getByText('Breaks')).toBeVisible();
    expect(screen.getByText('Grazes')).toBeVisible();
    expect(screen.getByText('Peak chain')).toBeVisible();
    expect(localStorage.getItem('astro-high')).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Enter' });
    raf.step();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  });

  it('auto-fires, charges on hold, releases a piercing shot, and enforces weapon cooldown', async () => {
    const raf = installAnimationFrame();
    await renderReady();
    launch();
    raf.step();
    const state = rendererHarness.latestState;
    state.lastSpawn = Number.POSITIVE_INFINITY;

    expect(state.bullets).toHaveLength(1);
    expect(state.bullets[0]).toMatchObject({ charged: false, pierce: 1, r: 4 });
    raf.step(3);
    expect(state.bullets).toHaveLength(1);
    raf.step(6);
    expect(state.bullets.filter((bullet) => !bullet.charged).length).toBeGreaterThan(1);

    fireEvent.keyDown(window, { key: ' ' });
    raf.step(5);
    expect(state.player.specialCharge).toBeGreaterThan(0.12);
    expect(screen.getByText(/HOLD/)).toBeVisible();
    fireEvent.keyUp(window, { key: ' ' });
    raf.step();

    const charged = state.bullets.find((bullet) => bullet.charged);
    expect(charged).toMatchObject({ charged: true });
    expect(charged.pierce).toBeGreaterThanOrEqual(2);
    expect(state.player.specialCooldown).toBeGreaterThan(0);

    fireEvent.keyDown(window, { key: ' ' });
    raf.step(5);
    expect(state.player.specialCharge).toBe(0);
    fireEvent.keyUp(window, { key: ' ' });
    raf.step();
    expect(state.bullets.filter((bullet) => bullet.charged)).toHaveLength(1);
    expect(screen.getByText(/COOL/)).toBeVisible();
  });

  it('spends directional boost cells, rejects empty boosts, recharges them, and parries during the protection window', async () => {
    const raf = installAnimationFrame();
    await renderReady();
    launch();
    raf.step();
    const state = rendererHarness.latestState;
    state.lastSpawn = Number.POSITIVE_INFINITY;

    fireEvent.keyDown(window, { key: 'd' });
    fireEvent.keyDown(window, { key: 'w' });
    raf.step();
    fireEvent.keyUp(window, { key: 'w' });
    expect(state.player.boostCharges).toBe(1);
    expect(state.player.boostDirection).toBe(1);

    state.meteors = [baseMeteor(state)];
    const scoreBeforeParry = state.score;
    raf.step();
    expect(state.meteors).toHaveLength(0);
    expect(state.score).toBeGreaterThan(scoreBeforeParry);
    expect(screen.queryByText('Signal lost')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'w' });
    raf.step();
    fireEvent.keyUp(window, { key: 'w' });
    expect(state.player.boostCharges).toBe(0);
    state.player.dash = 0;
    state.player.boostInv = 0;
    fireEvent.keyDown(window, { key: 'w' });
    raf.step();
    fireEvent.keyUp(window, { key: 'w' });
    expect(state.player.boostCharges).toBe(0);
    expect(state.player.dash).toBe(0);

    state.player.boostRecharge = 3.19;
    raf.step();
    expect(state.player.boostCharges).toBe(1);
    raf.step();
    expect(screen.getByLabelText('Boost 1 of 2')).toBeVisible();

    state.player.boostRecharge = 3.19;
    raf.step();
    expect(state.player.boostCharges).toBe(2);
    fireEvent.keyUp(window, { key: 'd' });
  });

  it('shows and operates coarse-pointer controls, including cancellation paths', async () => {
    const media = installMatchMedia(true);
    const raf = installAnimationFrame();
    await renderReady();
    launch();
    raf.step();

    const left = screen.getByRole('button', { name: 'Move left' });
    const right = screen.getByRole('button', { name: 'Move right' });
    const shoot = screen.getByRole('button', { name: 'Charge shot' });
    expect(left).toHaveClass('control-key');
    fireEvent.pointerDown(left, { pointerId: 1 });
    fireEvent.pointerDown(shoot, { pointerId: 2 });
    raf.step();
    expect(rendererHarness.latestState.player.vx).toBe(-280);
    expect(rendererHarness.latestState.player.specialCharge).toBeGreaterThan(0);
    fireEvent.pointerUp(shoot, { pointerId: 2 });
    const cancelledCharge = screen.getByRole('button', { name: 'Charge shot' });
    fireEvent.pointerDown(cancelledCharge, { pointerId: 5 });
    raf.step();

    fireEvent.pointerUp(left, { pointerId: 1 });
    fireEvent.pointerDown(right, { pointerId: 3 });
    raf.step();
    expect(rendererHarness.latestState.player.vx).toBe(280);
    fireEvent.pointerUp(screen.getByRole('button', { name: 'Move right' }), { pointerId: 3 });

    rendererHarness.latestState.player.vx = 120;
    rendererHarness.latestState.player.dash = 0;
    const liveDash = screen.getByRole('button', { name: 'Boost' });
    fireEvent.pointerDown(liveDash, { pointerId: 4 });
    raf.step();
    expect(rendererHarness.latestState.player.dash).toBeGreaterThan(0);
    const updatedDash = screen.getByRole('button', { name: 'Boost' });
    const cellsAfterBoost = rendererHarness.latestState.player.boostCharges;
    fireEvent.pointerDown(updatedDash, { pointerId: 6 });
    raf.step();
    expect(rendererHarness.latestState.player.boostCharges).toBe(cellsAfterBoost);
    updatedDash.hasPointerCapture = () => false;
    fireEvent.pointerUp(updatedDash, { pointerId: 6 });
    const updatedLeft = screen.getByRole('button', { name: 'Move left' });
    const updatedShoot = screen.getByRole('button', { name: 'Charge shot' });
    fireEvent.pointerCancel(updatedLeft, { pointerId: 1 });
    fireEvent.pointerLeave(updatedShoot, { pointerId: 5 });
    expect(rendererHarness.latestState.player.specialCharge).toBe(0);
    fireEvent.contextMenu(updatedLeft);
    act(() => media.setMatches(false));
    expect(screen.queryByRole('button', { name: 'Move left' })).not.toBeInTheDocument();
  });

  it('pauses a running game when hidden and rescales active entities on resize', async () => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const raf = installAnimationFrame();
    await renderReady();
    launch();
    raf.step();
    const state = rendererHarness.latestState;
    state.meteors.push(baseMeteor(state, { x: 100, y: 100 }));

    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    fireEvent(window, new Event('resize'));
    expect(state.player.y).toBe(594);
    expect(state.meteors[0].x).toBeCloseTo(39.78, 1);

    fireEvent(document, new Event('visibilitychange'));
    hidden = true;
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(2);
  });

  it('initializes Web Audio lazily, tolerates failures, and cleans up on unmount', async () => {
    vi.useFakeTimers();
    const raf = installAnimationFrame();
    const audio = installAudioContext();
    const { unmount } = await renderReady();
    const renderer = rendererHarness.instances[0];
    launch();
    act(() => vi.runOnlyPendingTimers());
    raf.step();

    expect(audio.Constructor).toHaveBeenCalledTimes(1);
    expect(audio.oscillator.start).toHaveBeenCalled();
    expect(audio.gain.gain.exponentialRampToValueAtTime).toHaveBeenCalled();
    unmount();
    expect(audio.context.close).toHaveBeenCalled();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(raf.callbacks.size).toBe(0);
    vi.useRealTimers();

    installMatchMedia(false);
    installAnimationFrame();
    installAudioContext({ throwOnCreate: true });
    await renderReady();
    expect(() => launch()).not.toThrow();
  });

  it('reports a renderer startup failure and supports keyboard retry', async () => {
    rendererHarness.failConstructor = true;
    installAnimationFrame();
    await renderReady();
    expect(screen.getByRole('alert')).toHaveTextContent('3D renderer unavailable');
    expect(screen.getByRole('button', { name: 'Retry renderer' })).toBeEnabled();

    rendererHarness.failConstructor = false;
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Calibrating volume' })).toBeDisabled();
    await settleRenderer();

    expect(screen.getByRole('button', { name: 'Launch run' })).toBeEnabled();
    expect(rendererHarness.instances).toHaveLength(1);
  });
});
