#!/usr/bin/env python3
"""Streaming regressions for tools/envelope.py.

The envelope must be byte-identical to the whole-file reference for every
rate/frame shape, while working memory stays bounded as duration grows.
Run from the repo root: python3 tests/test_envelope_stream.py -v
(envelope.py confines paths to the cwd tree, so scratch lives under it.)
"""
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENVELOPE = ROOT / "tools" / "envelope.py"


def samples(n, seed=12345):
    """Deterministic pseudo-random int16 samples (LCG, no fixtures)."""
    out, x = [], seed
    for _ in range(n):
        x = (1103515245 * x + 12345) % (1 << 31)
        out.append(x % 65536 - 32768)
    return out


def reference(data, sr, fps):
    env = []
    for f in range(-(-len(data) * fps // sr)):
        seg = data[f * sr // fps:(f + 1) * sr // fps]
        env.append({
            "rms": round(math.sqrt(sum(v * v for v in seg) / len(seg)) / 32768, 4),
            "peak": round(max(abs(v) for v in seg) / 32768, 4),
        })
    return env


class EnvelopeStreamTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix=".envelope-stream-test.", dir=ROOT))
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def write_wav(self, name, data, sr):
        path = self.tmp / name
        with wave.open(str(path), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(sr)
            w.writeframes(struct.pack(f"<{len(data)}h", *data))
        return path

    def run_envelope(self, wav_path, fps):
        out = self.tmp / "out.json"
        out.unlink(missing_ok=True)
        proc = subprocess.run(
            [sys.executable, str(ENVELOPE), str(wav_path), str(out), "--fps", str(fps)],
            cwd=ROOT, capture_output=True, text=True)
        return proc, out

    def test_exact_output_across_shapes(self):
        # (sample rate, fps, sample count): divisible and non-divisible
        # rates, chunk-boundary crossings (8192-sample reads), partial
        # tails, shorter-than-one-frame, fps == sr, fps == 1, empty.
        cases = [
            (48000, 30, 96000), (44100, 24, 89200), (16000, 30, 32001),
            (16000, 30, 8192), (16000, 30, 8193), (22050, 30, 16385),
            (16000, 30, 200), (16000, 16000, 5000), (16000, 1, 40000),
            (8000, 30, 1), (16000, 30, 0),
        ]
        for sr, fps, n in cases:
            with self.subTest(sr=sr, fps=fps, n=n):
                data = samples(n, seed=sr + fps + n)
                wav_path = self.write_wav("a.wav", data, sr)
                proc, out = self.run_envelope(wav_path, fps)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                # Byte-identical to the whole-file reference, format included.
                self.assertEqual(out.read_text(), json.dumps(reference(data, sr, fps)))

    def test_memory_bounded_on_long_input(self):
        # 60 s at 48 kHz = 2.88M samples (~5.8 MB WAV). The old
        # whole-file implementation held every sample as a Python int
        # (tens of MB traced); streaming must stay in low MB.
        sr, seconds = 48000, 60
        wav_path = self.tmp / "long.wav"
        block = struct.pack("<8192h", *samples(8192, seed=7))
        with wave.open(str(wav_path), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(sr)
            remaining = sr * seconds
            while remaining:
                take = min(8192, remaining)
                w.writeframesraw(block[:take * 2])
                remaining -= take
        out = self.tmp / "long.json"
        wrapper = (
            "import runpy, sys, tracemalloc\n"
            "tracemalloc.start()\n"
            f"sys.argv = ['envelope.py', {str(wav_path)!r}, {str(out)!r}, '--fps', '30']\n"
            f"runpy.run_path({str(ENVELOPE)!r}, run_name='__main__')\n"
            "print(tracemalloc.get_traced_memory()[1])\n"
        )
        proc = subprocess.run([sys.executable, "-c", wrapper],
                              cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        peak = int(proc.stdout.strip().splitlines()[-1])
        self.assertLess(peak, 8 * 1024 * 1024, f"traced peak {peak} bytes")
        self.assertEqual(len(json.loads(out.read_text())), 1800)

    def test_truncated_input_fails_clean(self):
        wav_path = self.write_wav("t.wav", samples(32000), 16000)
        raw = wav_path.read_bytes()
        wav_path.write_bytes(raw[:len(raw) // 2])  # header still claims 32000
        proc, _ = self.run_envelope(wav_path, 30)
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("envelope: truncated WAV input", proc.stderr)
        self.assertNotIn("Traceback", proc.stderr)


if __name__ == "__main__":
    unittest.main()
