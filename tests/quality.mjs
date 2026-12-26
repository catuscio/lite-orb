import test from "node:test";
import assert from "node:assert/strict";
import { Budget } from "../dist/quality.js";
import { audioEnergy } from "../dist/audio.js";
import { orbPalettes, orbBackground } from "../dist/orb.js";

test("SSR import and all five CSS fallbacks", () => {
  assert.equal(Object.keys(orbPalettes).length, 5);
  for (const name of Object.keys(orbPalettes))
    assert.match(orbBackground(name), /radial-gradient/);
});
test("short rAF burst rejects stalls, rounding noise and throttling", () => {
  const b = new Budget();
  b.calibrate([16, 17, 17, 16, 33, 16, 17, 17, 240]);
  assert.equal(b.hz, 60);
  assert.equal(b.fps("active"), 30);
  b.calibrate([0, 1, 1, 900]);
  assert.equal(b.hz, 60);
  b.calibrate(Array(9).fill(8.25));
  assert.equal(b.hz, 120);
});
test("configurations respect size, FPS and refresh divisors", () => {
  for (const quality of [
    "auto",
    "eco",
    "balanced",
    "performance",
    "cinematic",
  ]) {
    for (const hz of [24, 30, 60, 75, 90, 120, 144, 165, 240]) {
      const b = new Budget({ quality, maxFPS: 52, maxResolution: 410 });
      b.calibrate(Array(9).fill(1000 / hz));
      for (const pace of ["active", "idle", "compact"]) {
        const fps = b.fps(pace);
        assert.ok(fps <= 52 && fps <= hz && fps > 0);
        assert.ok(Math.abs(hz / fps - Math.round(hz / fps)) < 1e-6);
      }
      assert.ok(b.size(500, 3) <= 410);
      assert.equal(b.size(30, 2), 60);
    }
  }
});
test("sustained misses lower resolution and cadence, recovery requires five good windows", () => {
  const b = new Budget();
  let now = 0;
  function window(delay) {
    for (let i = 0; i < 11; i++)
      b.sample((now += 100), delay, 1000 / b.fps("active"), "active");
  }
  window(17);
  assert.equal(b.level, 0);
  assert.equal(b.size(280, 2), 256);
  for (let i = 0; i < 4; i++) window(0);
  assert.equal(b.level, 0);
  window(0);
  assert.equal(b.level, 1);
  for (let i = 0; i < 5; i++) window(0);
  assert.equal(b.level, 2);
  assert.equal(b.fps("active"), 60);
  window(16.67);
  assert.equal(b.level, 1);
  b.configure({ quality: "eco" });
  for (let i = 0; i < 10; i++) window(0);
  assert.equal(b.level, 0);
});
test("audio adapter clamps RMS and tracks FFT size changes", () => {
  const node = {
    fftSize: 128,
    getFloatTimeDomainData(a) {
      assert.equal(a.length, this.fftSize);
      a.fill(this.level);
    },
    level: 0.25,
  };
  const energy = audioEnergy(node);
  assert.equal(energy(), 0.5);
  node.fftSize = 256;
  node.level = 0.9;
  assert.equal(energy(), 1);
});

test("high refresh, compact controls and cinematic detail have separate ceilings", () => {
  const b = new Budget({ quality: "performance" });
  b.calibrate(Array(9).fill(1000 / 123));
  assert.equal(b.fps("active"), 120);
  assert.equal(b.size(800, 2), 1024);
  b.configure({ quality: "cinematic" });
  assert.equal(b.fps("active"), 60);
  assert.equal(b.size(800, 2), 1536);
  assert.equal(b.fps("compact"), 30);
});
