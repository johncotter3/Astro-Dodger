import { describe, expect, it, vi } from 'vitest';
import { circleHit, clamp, getSafeStorage, safeStore, safeStoredBoolean, safeStoredNumber, screenToWorld, spawnRate, waveForTime } from './gameLogic.js';

describe('game rules', () => {
  it('clamps player movement to the playfield', () => {
    expect(clamp(-2, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(20, 0, 10)).toBe(10);
  });

  it('detects overlapping circles without counting touching edges', () => {
    expect(circleHit(0, 0, 10, 15, 0, 10)).toBe(true);
    expect(circleHit(0, 0, 5, 10, 0, 5)).toBe(false);
  });

  it('advances waves every twenty seconds', () => {
    expect(waveForTime(0)).toBe(1);
    expect(waveForTime(20)).toBe(2);
    expect(waveForTime(61)).toBe(4);
  });

  it('keeps spawn intervals within the playable range', () => {
    expect(spawnRate(1)).toBeCloseTo(1.12);
    expect(spawnRate(100)).toBe(0.25);
  });

  it('rejects corrupt persisted scores', () => {
    expect(safeStoredNumber({ getItem: () => '42' }, 'score')).toBe(42);
    expect(safeStoredNumber({ getItem: () => 'not-a-number' }, 'score')).toBe(0);
    expect(safeStoredNumber({ getItem: () => '-1' }, 'score')).toBe(0);
    expect(safeStoredNumber({ getItem: () => 'Infinity' }, 'score')).toBe(0);
    expect(safeStoredNumber({ getItem: () => { throw new Error('blocked'); } }, 'score')).toBe(0);
  });

  it('acquires browser storage without leaking access errors', () => {
    const storage = { getItem: vi.fn() };
    const blocked = {};
    Object.defineProperty(blocked, 'localStorage', { get: () => { throw new Error('denied'); } });

    expect(getSafeStorage({ localStorage: storage })).toBe(storage);
    expect(getSafeStorage(blocked)).toBeNull();
    expect(getSafeStorage(null)).toBeNull();
  });

  it('reads and writes optional preferences without trusting storage', () => {
    const storage = { getItem: () => 'true', setItem: vi.fn() };
    expect(safeStoredBoolean(storage, 'muted')).toBe(true);
    expect(safeStoredBoolean({ getItem: () => 'false' }, 'muted')).toBe(false);
    expect(safeStoredBoolean({ getItem: () => { throw new Error('blocked'); } }, 'muted')).toBe(false);
    expect(safeStore(storage, 'muted', false)).toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith('muted', 'false');
    expect(safeStore({ setItem: () => { throw new Error('blocked'); } }, 'muted', true)).toBe(false);
  });

  it('maps the logical playfield into the 3D collision volume', () => {
    const center = screenToWorld(400, 250, 800, 500);
    expect(center.x).toBe(0);
    expect(center.z).toBeCloseTo(-0.15);
    expect(screenToWorld(0, 0, 800, 500)).toEqual({ x: -6, z: -5.4 });
  });
});
