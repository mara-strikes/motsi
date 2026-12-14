// Replace only the external browser boundary; run the real capture CLI unchanged.
export async function resolve(specifier, context, nextResolve) {
  if (specifier !== 'puppeteer-core') return nextResolve(specifier, context);
  const source = `
    import fs from 'node:fs';
    const record = (event, value) => fs.appendFileSync(
      process.env.CAPTURE_TRACE, JSON.stringify({ event, value }) + '\\n');
    globalThis.window = process.env.CAPTURE_SCENE_KIND === 'no-setFrame'
      ? {} : { setFrame: n => record('frame', n) };
    globalThis.requestAnimationFrame = callback => callback();
    export default { launch: async options => {
      record('launch', { executablePath: options.executablePath, headless: options.headless });
      return {
        newPage: async () => ({
          setViewport: async size => record('viewport', size),
          evaluateOnNewDocument: async (callback, data) => {
            callback(data);
            record('envelope', globalThis.window.motsiEnvelope);
          },
          goto: async url => {
            record('url', url);
            if (process.env.CAPTURE_SCENE_KIND === 'load-error') throw new Error('stub load failed');
          },
          evaluate: async (callback, ...args) => callback(...args),
          screenshot: async options => {
            record('screenshot', options.path);
            if (process.env.CAPTURE_SCENE_KIND === 'screenshot-error') throw new Error('stub screenshot failed');
          },
        }),
        close: async () => record('close'),
      };
    }};
  `;
  return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
}
