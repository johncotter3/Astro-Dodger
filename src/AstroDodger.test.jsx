import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import AstroDodger from './AstroDodger.jsx';

const rendererHarness = vi.hoisted(() => ({
  fail: false,
  instances: [],
  latestState: null,
}));

vi.mock('./threeRenderer.js', () => ({
  AstroThreeRenderer: class MockThreeRenderer {
    constructor(canvas, width, height) {
      if (rendererHarness.fail) throw new Error('WebGL unavailable');
      this.canvas = canvas;
      this.width = width;
      this.height = height;
      this.render = vi.fn((state) => { rendererHarness.latestState = state; });
      this.dispose = vi.fn();
      rendererHarness.instances.push(this);
    }
  },
}));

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
    vy: 0, vx: 0, rot: 0, spin: 0, ...overrides,
  };
}

describe('Astro Dodger UI and simulation', () => {
  beforeEach(() => {
    rendererHarness.fail = false;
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

  it('renders the application shell, persisted score, and mute preference', () => {
    localStorage.setItem('astro-high', '321');
    const raf = installAnimationFrame();
    render(<App />);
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

  it('stays usable when browser storage access is blocked', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => { throw new Error('Storage access denied'); },
    });

    try {
      const raf = installAnimationFrame();
      expect(() => render(<AstroDodger />)).not.toThrow();
      raf.step();
      expect(screen.getByRole('heading', { name: 'Astro Dodger' })).toBeVisible();
      launch();
      expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
      else delete globalThis.localStorage;
    }
  });

  it('starts, pauses, resumes, and restarts with keyboard controls', () => {
    const raf = installAnimationFrame();
    render(<AstroDodger />);
    fireEvent.keyDown(window, { key: 'p' });
    launch();
    raf.step();

    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
    fireEvent.keyDown(window, { key: 'p' });
    expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(2);
    fireEvent.keyDown(window, { key: 'P' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();

    const state = rendererHarness.latestState;
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: ' ' });
    raf.step();
    expect(state.player.vx).toBe(-280);
    expect(state.player.dash).toBeGreaterThan(0);
    expect(state.bullets).toHaveLength(1);

    fireEvent.keyUp(window, { key: 'ArrowLeft' });
    fireEvent.keyUp(window, { key: 'ArrowUp' });
    fireEvent.keyUp(window, { key: ' ' });
    fireEvent.blur(window);
    raf.step();
    expect(state.player.vx).toBeGreaterThan(-280);

    fireEvent.keyDown(window, { key: 'd' });
    raf.step();
    expect(state.player.vx).toBe(280);
    fireEvent.keyUp(window, { key: 'D' });
  });

  it('spawns threats, advances waves, scores survival, and resolves every collision type', () => {
    const raf = installAnimationFrame();
    render(<AstroDodger />);
    launch();
    raf.step(40);
    const state = rendererHarness.latestState;

    expect(state.score).toBeGreaterThan(0);
    expect(state.meteors.length).toBeGreaterThan(0);
    expect(state.orbs.length).toBeGreaterThan(0);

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

    state.meteors = [];
    state.orbs = [{ x: state.player.x, y: state.player.y, r: 8, vy: 0, t: 0 }];
    state.powerUps = [{ x: state.player.x, y: state.player.y, r: 11, vy: 0, t: 0 }];
    raf.step();
    expect(state.orbs).toHaveLength(0);
    expect(state.powerUps).toHaveLength(0);
    expect(state.player.inv).toBeGreaterThan(0);

    state.player.inv = 0;
    state.bullets = [{ x: 40, y: 40, vy: 0 }];
    state.meteors = [baseMeteor(state, { x: 200, y: 40 })];
    state.powerUps = [{ x: 40, y: 40, r: 11, vy: 0, t: 0 }];
    raf.step();
    expect(state.bullets).toHaveLength(1);
    expect(state.meteors).toHaveLength(1);
    expect(state.powerUps).toHaveLength(1);

    state.bullets = [{ x: 50, y: 50, vy: 0 }];
    state.meteors = [baseMeteor(state, { x: 50, y: 50 })];
    raf.step();
    expect(state.bullets).toHaveLength(0);
    expect(state.meteors).toHaveLength(0);

    state.player.inv = 6;
    state.meteors = [baseMeteor(state)];
    raf.step();
    expect(state.meteors).toHaveLength(0);
    expect(screen.queryByText('Signal lost')).not.toBeInTheDocument();

    state.player.inv = 0;
    state.meteors = [baseMeteor(state)];
    raf.step();
    expect(screen.getByText('Signal lost')).toBeVisible();
    expect(localStorage.getItem('astro-high')).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Enter' });
    raf.step();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  });

  it('shows and operates coarse-pointer controls, including cancellation paths', () => {
    const media = installMatchMedia(true);
    const raf = installAnimationFrame();
    render(<AstroDodger />);
    launch();
    raf.step();

    const left = screen.getByRole('button', { name: 'Move left' });
    const right = screen.getByRole('button', { name: 'Move right' });
    const shoot = screen.getByRole('button', { name: 'Shoot' });
    expect(left).toHaveClass('control-key');
    fireEvent.pointerDown(left, { pointerId: 1 });
    fireEvent.pointerDown(shoot, { pointerId: 2 });
    raf.step();
    expect(rendererHarness.latestState.player.vx).toBe(-280);
    expect(rendererHarness.latestState.bullets).toHaveLength(1);

    fireEvent.pointerUp(left, { pointerId: 1 });
    fireEvent.pointerDown(right, { pointerId: 3 });
    raf.step();
    expect(rendererHarness.latestState.player.vx).toBe(280);
    fireEvent.pointerUp(screen.getByRole('button', { name: 'Move right' }), { pointerId: 3 });

    rendererHarness.latestState.player.vx = 0;
    rendererHarness.latestState.player.dash = 0;
    const liveDash = screen.getByRole('button', { name: 'Dash' });
    fireEvent.pointerDown(liveDash, { pointerId: 4 });
    raf.step();
    expect(rendererHarness.latestState.player.dash).toBeGreaterThan(0);
    const updatedDash = screen.getByRole('button', { name: 'Dash' });
    updatedDash.hasPointerCapture = () => false;
    fireEvent.pointerUp(updatedDash, { pointerId: 4 });
    const updatedLeft = screen.getByRole('button', { name: 'Move left' });
    const updatedShoot = screen.getByRole('button', { name: 'Shoot' });
    fireEvent.pointerCancel(updatedLeft, { pointerId: 1 });
    fireEvent.pointerLeave(updatedShoot, { pointerId: 2 });
    fireEvent.contextMenu(updatedLeft);
    act(() => media.setMatches(false));
    expect(screen.queryByRole('button', { name: 'Move left' })).not.toBeInTheDocument();
  });

  it('pauses a running game when hidden and rescales active entities on resize', () => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const raf = installAnimationFrame();
    render(<AstroDodger />);
    launch();
    raf.step();
    const state = rendererHarness.latestState;
    state.meteors.push(baseMeteor(state, { x: 100, y: 100 }));

    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    fireEvent(window, new Event('resize'));
    expect(state.player.y).toBe(570);
    expect(state.meteors[0].x).toBeCloseTo(39.78, 1);

    fireEvent(document, new Event('visibilitychange'));
    hidden = true;
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(2);
  });

  it('initializes Web Audio lazily, tolerates failures, and cleans up on unmount', () => {
    vi.useFakeTimers();
    const raf = installAnimationFrame();
    const audio = installAudioContext();
    const { unmount } = render(<AstroDodger />);
    launch();
    act(() => vi.runOnlyPendingTimers());
    raf.step();

    expect(audio.Constructor).toHaveBeenCalledTimes(1);
    expect(audio.oscillator.start).toHaveBeenCalled();
    expect(audio.gain.gain.exponentialRampToValueAtTime).toHaveBeenCalled();
    unmount();
    expect(audio.context.close).toHaveBeenCalled();
    expect(raf.callbacks.size).toBe(0);
    vi.useRealTimers();

    installMatchMedia(false);
    installAnimationFrame();
    installAudioContext({ throwOnCreate: true });
    render(<AstroDodger />);
    expect(() => launch()).not.toThrow();
  });

  it('reports a renderer startup failure without crashing the interface', () => {
    rendererHarness.fail = true;
    installAnimationFrame();
    render(<AstroDodger />);
    expect(screen.getByRole('alert')).toHaveTextContent('3D renderer unavailable');
    expect(screen.getByRole('button', { name: 'Launch run' })).toBeVisible();
  });
});
