export function captureRuntimeErrors(page) {
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

export function waitForAnimationFrames(page, count = 3) {
  return page.evaluate((frames) => new Promise((resolve) => {
    let remaining = frames;
    const next = () => {
      remaining -= 1;
      if (remaining === 0) resolve();
      else requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  }), count);
}

export function readWebGlSignal(canvas) {
  return canvas.evaluate((element) => new Promise((resolve) => {
    requestAnimationFrame(() => {
      const context = element.getContext('webgl2') || element.getContext('webgl');
      if (!context) {
        resolve({ available: false, opaqueSamples: 0, brightnessRange: 0 });
        return;
      }

      const pixels = new Uint8Array(context.drawingBufferWidth * context.drawingBufferHeight * 4);
      context.readPixels(
        0,
        0,
        context.drawingBufferWidth,
        context.drawingBufferHeight,
        context.RGBA,
        context.UNSIGNED_BYTE,
        pixels,
      );

      let darkest = 255;
      let brightest = 0;
      let opaqueSamples = 0;
      for (let index = 0; index < pixels.length; index += 64) {
        const brightness = (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
        darkest = Math.min(darkest, brightness);
        brightest = Math.max(brightest, brightness);
        if (pixels[index + 3] > 0) opaqueSamples += 1;
      }

      resolve({
        available: true,
        opaqueSamples,
        brightnessRange: brightest - darkest,
      });
    });
  }));
}
