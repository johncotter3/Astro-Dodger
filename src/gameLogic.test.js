import { describe, expect, it, vi } from 'vitest';
import {
  awardSkill,
  chargeSpecial,
  circleHit,
  clamp,
  COMBAT_TUNING,
  createPlayerState,
  decayCombo,
  getSafeStorage,
  releaseSpecial,
  safeStore,
  safeStoredBoolean,
  safeStoredNumber,
  screenToWorld,
  spawnRate,
  tickPlayerCombat,
  tryBoost,
  waveForTime,
} from './gameLogic.js';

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

describe('combat rules', () => {
  it('creates a fully charged player at the requested position', () => {
    expect(createPlayerState(120, 430)).toEqual({
      x: 120,
      y: 430,
      vx: 0,
      dash: 0,
      boostDirection: 0,
      boostInv: 0,
      boostCharges: COMBAT_TUNING.maxBoostCharges,
      boostRecharge: 0,
      inv: 0,
      shot: 0,
      specialCharge: 0,
      specialCooldown: 0,
    });
  });

  it('ticks combat timers down and leaves a full boost rack unchanged', () => {
    const player = {
      ...createPlayerState(0, 0),
      dash: 0.1,
      boostInv: 0.1,
      boostRecharge: 2,
      inv: 0.1,
      shot: 0.1,
      specialCooldown: 0.1,
    };

    expect(tickPlayerCombat(player, -1)).toBe(false);
    expect(player).toMatchObject({
      dash: 0.1,
      boostInv: 0.1,
      boostRecharge: 0,
      inv: 0.1,
      shot: 0.1,
      specialCooldown: 0.1,
    });

    expect(tickPlayerCombat(player, 0.2)).toBe(false);
    expect(player).toMatchObject({
      dash: 0,
      boostInv: 0,
      inv: 0,
      shot: 0,
      specialCooldown: 0,
    });
  });

  it('recharges spent boosts one at a time and clears overflow when full', () => {
    const player = {
      ...createPlayerState(0, 0),
      boostCharges: 0,
      boostRecharge: COMBAT_TUNING.boostRechargeSeconds - 0.1,
    };

    expect(tickPlayerCombat(player, 0.05)).toBe(false);
    expect(player.boostCharges).toBe(0);
    expect(player.boostRecharge).toBeCloseTo(COMBAT_TUNING.boostRechargeSeconds - 0.05);

    expect(tickPlayerCombat(player, 0.1)).toBe(true);
    expect(player.boostCharges).toBe(1);
    expect(player.boostRecharge).toBeCloseTo(0.05);

    player.boostRecharge = COMBAT_TUNING.boostRechargeSeconds;
    expect(tickPlayerCombat(player, 0)).toBe(true);
    expect(player.boostCharges).toBe(COMBAT_TUNING.maxBoostCharges);
    expect(player.boostRecharge).toBe(0);
  });

  it('spends a boost only when a charged rack has a direction', () => {
    const player = createPlayerState(0, 0);

    expect(tryBoost(player, 0)).toBe(false);
    expect(player.boostCharges).toBe(COMBAT_TUNING.maxBoostCharges);

    expect(tryBoost(player, -8)).toBe(true);
    expect(player).toMatchObject({
      boostCharges: COMBAT_TUNING.maxBoostCharges - 1,
      dash: COMBAT_TUNING.boostDuration,
      boostInv: COMBAT_TUNING.boostInvulnerability,
      boostDirection: -1,
    });

    player.boostCharges = 0;
    expect(tryBoost(player, 1)).toBe(false);
  });

  it('charges the special only while held and off cooldown', () => {
    const player = createPlayerState(0, 0);

    expect(chargeSpecial(player, false, 0.5)).toBe(false);
    expect(player.specialCharge).toBe(0);

    player.specialCooldown = 0.2;
    expect(chargeSpecial(player, true, 0.5)).toBe(false);
    expect(player.specialCharge).toBe(0);

    player.specialCooldown = 0;
    expect(chargeSpecial(player, true, -1)).toBe(true);
    expect(player.specialCharge).toBe(0);
    expect(chargeSpecial(player, true, COMBAT_TUNING.specialChargeSeconds * 2)).toBe(true);
    expect(player.specialCharge).toBe(1);
  });

  it('drops undercharged specials and releases a scaled piercing shot when ready', () => {
    const player = createPlayerState(0, 0);
    player.specialCharge = COMBAT_TUNING.minimumSpecialCharge - 0.01;

    expect(releaseSpecial(player)).toBeNull();
    expect(player.specialCharge).toBe(0);
    expect(player.specialCooldown).toBe(0);

    player.specialCharge = 0.75;
    expect(releaseSpecial(player)).toEqual({
      charged: true,
      charge: 0.75,
      pierce: 3,
      r: 9.75,
      vy: -605,
    });
    expect(player.specialCharge).toBe(0);
    expect(player.specialCooldown).toBe(COMBAT_TUNING.specialCooldownSeconds);
  });

  it('preserves an active combo until its timer expires', () => {
    const state = { combo: 4, comboTimer: 0, multiplier: 2 };

    expect(decayCombo(state, 1)).toBe(false);
    expect(state).toEqual({ combo: 4, comboTimer: 0, multiplier: 2 });

    state.comboTimer = 0.5;
    expect(decayCombo(state, -1)).toBe(false);
    expect(state.comboTimer).toBe(0.5);
    expect(decayCombo(state, 0.25)).toBe(false);
    expect(state.comboTimer).toBe(0.25);
    expect(decayCombo(state, 0.25)).toBe(true);
    expect(state).toEqual({ combo: 0, comboTimer: 0, multiplier: 1 });
  });

  it('awards multiplied skill points, advances combos, and caps the multiplier', () => {
    const state = {
      score: 10,
      combo: 0,
      comboTimer: 0,
      multiplier: 1.5,
      maxMultiplier: 1.5,
    };

    expect(awardSkill(state, 20)).toBe(30);
    expect(state).toEqual({
      score: 40,
      combo: 1,
      comboTimer: COMBAT_TUNING.comboWindowSeconds,
      multiplier: 1.75,
      maxMultiplier: 1.75,
    });

    state.multiplier = COMBAT_TUNING.maximumMultiplier - 0.1;
    expect(awardSkill(state, -20, 0.5)).toBe(0);
    expect(state).toMatchObject({
      score: 40,
      combo: 2,
      comboTimer: COMBAT_TUNING.comboWindowSeconds,
      multiplier: COMBAT_TUNING.maximumMultiplier,
      maxMultiplier: COMBAT_TUNING.maximumMultiplier,
    });
  });
});
