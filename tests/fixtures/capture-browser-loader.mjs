// Replace only the external browser boundary; run the real capture CLI unchanged.
export async function resolve(specifier, context, nextResolve) {
  if (specifier !== 'puppeteer-core') return nextResolve(specifier, context);
  const source = `
    import fs from 'node:fs';
    const record = (event, value) => fs.appendFileSync(
      process.env.CAPTURE_TRACE, JSON.stringify({ event, value }) + '\\n');
    globalThis.window = { setFrame: n => record('frame', n) };
    globalThis.requestAnimationFrame = callback => callback();
    export default { launch: async () => {
      record('launch');
      return {
        newPage: async () => ({
          setViewport: async size => record('viewport', size),
          goto: async url => record('url', url),
          evaluate: async (callback, ...args) => callback(...args),
          screenshot: async options => record('screenshot', options.path),
        }),
        close: async () => record('close'),
      };
    }};
  `;
  return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
}
