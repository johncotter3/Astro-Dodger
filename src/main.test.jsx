import { beforeEach, describe, expect, it, vi } from 'vitest';

const rootHarness = vi.hoisted(() => ({
  createRoot: vi.fn(),
  render: vi.fn(),
}));

vi.mock('react-dom/client', () => {
  rootHarness.createRoot.mockReturnValue({ render: rootHarness.render });
  return { createRoot: rootHarness.createRoot };
});

describe('application bootstrap', () => {
  beforeEach(() => {
    rootHarness.createRoot.mockClear();
    rootHarness.render.mockClear();
    document.body.innerHTML = '<div id="root"></div>';
    vi.resetModules();
  });

  it('mounts the app into the root element', async () => {
    await import('./main.jsx');

    expect(rootHarness.createRoot).toHaveBeenCalledWith(document.getElementById('root'));
    expect(rootHarness.render).toHaveBeenCalledOnce();
    expect(rootHarness.render.mock.calls[0][0].type.name).toBe('App');
  });
});
