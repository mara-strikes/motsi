# motsi capture contract (motsi-contract-1)

The contract for `tools/capture.ts` (converted from `tools/capture.mjs`),
quoted from the capture source. Frame capture steps an HTML scene frame by
frame in headless Chromium: one PNG per frame, motion a pure function of the
frame number.

## Scene contract

- The scene is a local HTML file. It must expose `window.setFrame(n)` as a
  function; capture checks `typeof window.setFrame === 'function'` after
  load and throws `capture: scene must expose window.setFrame(n) as a
  function` otherwise.
- Motion must be a pure function of the frame number: `setFrame(n)` alone
  determines what frame `n` looks like.

## CLI

Usage: `capture --scene path/to/scene.html --out frames-dir --frames N [--width 1280] [--height 720]`

| Option | Required | Default | Validation |
|---|---|---|---|
| `--scene <file>` | yes | none | must be an existing regular file |
| `--out <dir>` | yes | none | created recursively (`fs.mkdirSync(out, { recursive: true })`) after the scene has loaded and passed the `setFrame` check |
| `--frames <n>` | yes | none | positive safe integer: the raw value must match `/^[0-9]+$/`, `Number.isSafeInteger(Number(raw))`, and be `> 0` |
| `--width <px>` | no | `1280` | same positive safe integer rule |
| `--height <px>` | no | `720` | same positive safe integer rule |

Argument lookup is by exact `--name` token; the value is the next argv
entry. Unknown arguments are ignored.

## Exit codes and error messages

Exit code `2` (via `process.exit(2)`) on argument/scene validation failure,
with the message on stderr:

- Missing `--scene` or `--out`: `required: --scene <file> --out <dir> --frames <n>`
- Bad `--frames` / `--width` / `--height` (checked in that order, first
  failure wins): `capture: --<name> must be a positive, finite integer`
- Scene missing or not a regular file: `capture: scene must be an existing file: <scene> (<underlying error>)`

Other failures (browser launch, page load, a scene without `setFrame`)
propagate as thrown errors; the browser is still closed (see below).

## Browser launch

- Driver: `puppeteer-core` `^23.0.0` (per `tools/package.json`: name
  `motsi-tools`, version `26.10.20`, `"type": "module"`).
- Executable: `process.env.CHROME_PATH` if set, else
  `/opt/meta-chromium/chrome`.
- `headless: 'new'`.
- Launch args: `--no-sandbox`, `--disable-gpu`,
  `--force-device-scale-factor=1`, `--hide-scrollbars`,
  `--allow-file-access-from-files`.
- Viewport: `{ width, height }` from `--width` / `--height`.

## Load and per-frame sequence

1. Navigate to `pathToFileURL(path.resolve(scene)).href` with
   `waitUntil: 'load'`.
2. Settle: wait 600 ms.
3. Verify `window.setFrame` is a function (throws if not).
4. Create the output directory.
5. For each frame `f` in `0 .. frames-1`:
   - `page.evaluate`: call `window.setFrame(f)`.
   - `page.evaluate`: wait for two nested `requestAnimationFrame`
     callbacks (double-rAF).
   - Screenshot to `<out>/f<NNNN>.png`, the frame number zero-padded to
     4 digits (`f0000.png`, `f0001.png`, ...), `type: 'png'`.
   - Progress log when `f % 150 === 0` (including frame 0):
     `frame <f>/<total> <elapsedSeconds>s` on stdout.
6. The browser is closed in a `finally` block, on success and on failure.
7. Final stdout log: `capture done <total> frames in <elapsedSeconds> s`.

Elapsed seconds are whole seconds: `Math.round((Date.now() - t0) / 1000)`
with `t0` taken immediately after the browser launches.
