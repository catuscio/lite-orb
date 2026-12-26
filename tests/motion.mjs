import assert from "node:assert/strict";
import test from "node:test";
import { Motion } from "../dist/motion.js";

const activities = ["idle", "listening", "thinking", "speaking"];
function run(motion, seconds, activity, signal = null, fps = 60, visit) {
  for (let i = 0; i < seconds * fps; i++) {
    motion.step(1 / fps, activity, signal);
    visit?.();
  }
}

test("an untouched orb stays exactly at rest", () => {
  const m = new Motion();
  run(m, 2, "idle", 1);
  assert.equal(m.moving, false);
  assert.equal(m.press, 0);
  assert.equal(m.scale, 1);
  assert.deepEqual([...m.body], [0, 0, 0, 0]);
  assert.equal(m.outflow, 0);
});

test("shader inputs stay finite and bounded at every cadence", () => {
  for (const fps of [7, 10, 24, 60, 120]) {
    const m = new Motion();
    for (const activity of [...activities, ...activities.toReversed()]) {
      for (const signal of [null, 0, 1, NaN]) {
        m.pulse();
        run(m, 1, activity, signal, fps, () => {
          assert.ok(Math.abs(m.press) <= 0.1);
          assert.ok(m.scale >= 0.939 && m.scale <= 1.04);
          for (const i of [0, 2, 3])
            assert.ok(m.body[i] >= 0 && m.body[i] <= 1.0001);
        });
      }
    }
  }
});

test("listening reacts only to a real signal, speaking has its own cadence", () => {
  const spread = (activity, signal) => {
    const m = new Motion();
    run(m, 2, activity, signal);
    const scales = [];
    run(m, 4, activity, signal, 60, () => scales.push(m.press));
    return Math.max(...scales) - Math.min(...scales);
  };
  assert.ok(spread("listening", null) < 0.001);
  assert.ok(spread("speaking", null) > 0.02);
  assert.ok(spread("speaking", 0) < 0.001);

  const quiet = new Motion(),
    loud = new Motion();
  run(quiet, 2, "listening", 0);
  run(loud, 2, "listening", 0.8);
  assert.ok(loud.press > quiet.press + 0.03);
  assert.ok(loud.body[3] > quiet.body[3]);
});

test("a pulse presses in, rebounds and settles", () => {
  const m = new Motion();
  m.pulse(NaN);
  assert.equal(m.moving, false);
  m.pulse();
  const scales = [];
  run(m, 2.5, "idle", null, 60, () => scales.push(m.press));
  assert.ok(Math.min(...scales) < -0.03);
  assert.ok(Math.max(...scales) > 0.005);
  assert.equal(m.moving, false);
  assert.equal(m.press, 0);
});

test("every activity returns to rest", () => {
  for (const activity of activities) {
    const m = new Motion();
    run(m, 2, activity, 0.7);
    run(m, 4, "idle");
    assert.equal(m.moving, false, activity);
  }
});
