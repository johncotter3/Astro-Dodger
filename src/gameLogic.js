export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const circleHit = (ax, ay, ar, bx, by, br) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy < (ar + br) * (ar + br);
};

export const waveForTime = (seconds) => Math.floor(Math.max(0, seconds) / 20) + 1;

export const spawnRate = (difficulty) => Math.max(0.25, 1.2 - difficulty * 0.08);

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
