export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const circleHit = (ax, ay, ar, bx, by, br) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy < (ar + br) * (ar + br);
};

export const waveForTime = (seconds) => Math.floor(Math.max(0, seconds) / 20) + 1;

export const spawnRate = (difficulty) => Math.max(0.25, 1.2 - difficulty * 0.08);

export const COMBAT_TUNING = Object.freeze({
  maxBoostCharges: 2,
  boostDuration: 0.24,
  boostInvulnerability: 0.3,
  boostRechargeSeconds: 3.2,
  autoFireSeconds: 0.28,
  specialChargeSeconds: 0.9,
  specialCooldownSeconds: 2.8,
  minimumSpecialCharge: 0.12,
  comboWindowSeconds: 2.4,
  maximumMultiplier: 5,
  grazePadding: 28,
});

export const createPlayerState = (x, y) => ({
  x,
  y,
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

export const tickPlayerCombat = (player, dt) => {
  const elapsed = Math.max(0, dt);
  player.dash = Math.max(0, player.dash - elapsed);
  player.boostInv = Math.max(0, player.boostInv - elapsed);
  player.inv = Math.max(0, player.inv - elapsed);
  player.shot = Math.max(0, player.shot - elapsed);
  player.specialCooldown = Math.max(0, player.specialCooldown - elapsed);

  if (player.boostCharges >= COMBAT_TUNING.maxBoostCharges) {
    player.boostRecharge = 0;
    return false;
  }

  player.boostRecharge += elapsed;
  if (player.boostRecharge < COMBAT_TUNING.boostRechargeSeconds) return false;

  player.boostCharges += 1;
  player.boostRecharge -= COMBAT_TUNING.boostRechargeSeconds;
  if (player.boostCharges >= COMBAT_TUNING.maxBoostCharges) player.boostRecharge = 0;
  return true;
};

export const tryBoost = (player, direction) => {
  const boostDirection = Math.sign(direction);
  if (player.boostCharges <= 0 || boostDirection === 0) return false;
  player.boostCharges -= 1;
  player.dash = COMBAT_TUNING.boostDuration;
  player.boostInv = COMBAT_TUNING.boostInvulnerability;
  player.boostDirection = boostDirection;
  return true;
};

export const chargeSpecial = (player, held, dt) => {
  if (!held || player.specialCooldown > 0) return false;
  player.specialCharge = Math.min(1, player.specialCharge + Math.max(0, dt) / COMBAT_TUNING.specialChargeSeconds);
  return true;
};

export const releaseSpecial = (player) => {
  const charge = player.specialCharge;
  player.specialCharge = 0;
  if (charge < COMBAT_TUNING.minimumSpecialCharge) return null;

  player.specialCooldown = COMBAT_TUNING.specialCooldownSeconds;
  return {
    charged: true,
    charge,
    pierce: 2 + Math.floor(charge * 2),
    r: 6 + charge * 5,
    vy: -500 - charge * 140,
  };
};

export const decayCombo = (state, dt) => {
  if (state.comboTimer <= 0) return false;
  state.comboTimer = Math.max(0, state.comboTimer - Math.max(0, dt));
  if (state.comboTimer > 0) return false;
  state.combo = 0;
  state.multiplier = 1;
  return true;
};

export const awardSkill = (state, basePoints, multiplierGain = 0.25) => {
  const awarded = Math.max(0, Math.round(basePoints * state.multiplier));
  state.score += awarded;
  state.combo += 1;
  state.comboTimer = COMBAT_TUNING.comboWindowSeconds;
  state.multiplier = Math.min(COMBAT_TUNING.maximumMultiplier, Math.round((state.multiplier + multiplierGain) * 100) / 100);
  state.maxMultiplier = Math.max(state.maxMultiplier, state.multiplier);
  return awarded;
};

export const screenToWorld = (x, y, width, height) => ({
  x: (x / width - 0.5) * 12,
  z: (y / height) * 10.5 - 5.4,
});

export const getSafeStorage = (host) => {
  try {
    return host?.localStorage ?? null;
  } catch {
    return null;
  }
};

export const safeStoredNumber = (storage, key) => {
  try {
    const value = Number(storage?.getItem(key));
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
};

export const safeStoredBoolean = (storage, key) => {
  try {
    return storage?.getItem(key) === 'true';
  } catch {
    return false;
  }
};

export const safeStore = (storage, key, value) => {
  try {
    storage?.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
};
