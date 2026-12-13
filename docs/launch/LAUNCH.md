# Launch package (staged, not launched)

Everything in this folder is prep for the public flip. The flip itself is a separate, owner-gated step; nothing here changes repo visibility.

## Copy

One line: Motsi is a code-driven video engine that turns an audio track into directed motion-graphics and limited-animation video.

Short blurb: Write a scene as an HTML page whose every frame is a pure function of the frame number. Motsi extracts a timing and loudness spine from your audio, captures the scene frame by frame in headless Chromium, then grades and masters the render with FFmpeg. MIT licensed.

Repo description (for the GitHub About field): Code-driven video engine: audio spine in, directed motion graphics out. HTML scenes, headless Chromium capture, FFmpeg grade + master.

Topics: motion-graphics, video, ffmpeg, puppeteer, animation, typescript

## Assets

- `icon.svg` — launch icon: equalizer bars and a bouncing ball on the hello scene's palette and background.
- `screenshots/hello-frame-30.png` — frame 30 of the `examples/hello` scene, captured by `tools/capture.ts` from the real build.
- `screenshots/hello-contact-sheet.jpg` — contact sheet of the finished hello video, produced by `tools/contact.sh` from the real build.

## Flip checklist (owner only, in order)

1. Confirm the release tag `v26.12.12` exists on `main` and the release notes match `CHANGELOG.md`.
2. Set repo visibility to Public (Settings → General → Danger Zone → Change visibility).
3. Set the About description and topics from the copy above.
4. Pin the release: Releases → v26.12.12 → mark as latest.
5. Post-flip check: open the repo signed out; README renders, quickstart commands copy clean, icon and screenshots load.
