import { describe, expect, it } from 'vitest';
import { loadAstroRenderer } from './rendererLoader.js';

describe('renderer loader', () => {
  it('loads the Three.js renderer as a separate module', async () => {
    const rendererModule = await loadAstroRenderer();

    expect(rendererModule.AstroThreeRenderer).toEqual(expect.any(Function));
  });
});
