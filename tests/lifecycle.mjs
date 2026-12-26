import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { attachOrb, createOrb } from "../dist/orb.js";

// A synthetic browser for resource lifetime and scheduling, not pixel tests.
function browser(t, webgl = true) {
  const surfaces = [],
    observers = new Set(),
    work = new Set(),
    orbs = [];
  let id = 0;
  const enqueue = () => {
    work.add(++id);
    return id;
  };
  const cancel = (handle) => work.delete(handle);
  const noop = () => {};
  class Observer {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  }
  class Canvas extends EventTarget {
    width = 300;
    height = 150;
    clientWidth = 240;
    style = {};
    dataset = {};
    painted = false;
    deleted = 0;
    setAttribute() {}
    remove() {
      this.removed = true;
    }
    getContext(kind) {
      if (kind === "2d")
        return {
          clearRect: () => {
            this.painted = false;
          },
          drawImage: (src, x, y, w, h) => {
            // A 240px square exceeds a new canvas's default *height* only.
            assert.ok(
              x >= 0 && y >= 0 && x + w <= src.width && y + h <= src.height,
            );
            assert.equal(w, this.width);
            assert.equal(h, this.height);
            this.painted = true;
          },
        };
      assert.equal(kind, "webgl2");
      if (!webgl) return null;
      surfaces.push(this);
      return new Proxy(
        {
          createProgram: () => ({}),
          createShader: () => ({}),
          getProgramParameter: () => true,
          isContextLost: () => false,
          deleteProgram: () => {
            this.deleted++;
          },
        },
        { get: (gl, key) => gl[key] ?? noop },
      );
    }
  }
  const reduced = new EventTarget();
  const globals = {
    document: Object.assign(new EventTarget(), {
      createElement: () => new Canvas(),
    }),
    window: Object.assign(new EventTarget(), { setTimeout: enqueue }),
    matchMedia: (query) =>
      query.includes("reduced-motion") ? reduced : new EventTarget(),
    devicePixelRatio: 1,
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    MutationObserver: Observer,
    clearTimeout: cancel,
    requestAnimationFrame: enqueue,
    cancelAnimationFrame: cancel,
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  t.after(() => {
    try {
      for (const orb of orbs) orb.destroy();
      assert.equal(work.size, 0);
      assert.equal(observers.size, 0);
      for (const [target, event] of [
        [window, "resize"],
        [document, "visibilitychange"],
        [reduced, "change"],
      ]) {
        assert.equal(getEventListeners(target, event).length, 0);
      }
    } finally {
      for (const name of Object.keys(globals)) {
        if (saved[name]) Object.defineProperty(globalThis, name, saved[name]);
        else delete globalThis[name];
      }
    }
  });
  const track = (orb) => {
    orbs.push(orb);
    return orb;
  };
  return { Canvas, surfaces, track, reduced, work };
}

test("shared surfaces fit 240px at DPR 1 and survive loss with one client removed", (t) => {
  const { Canvas, surfaces, track, work } = browser(t);
  const a = new Canvas(),
    b = new Canvas();
  b.clientWidth = 88;
  const one = track(attachOrb(a, { shared: true }));
  const two = track(attachOrb(b, { shared: true }));
  assert.equal(surfaces.length, 1);
  assert.ok(a.painted && b.painted);
  const [surface] = surfaces;
  const loss = new Event("webglcontextlost", { cancelable: true });
  surface.dispatchEvent(loss);
  assert.ok(loss.defaultPrevented);
  assert.equal(work.size, 0);
  for (const canvas of [a, b]) {
    assert.equal(canvas.dataset.renderer, undefined);
    assert.equal(canvas.painted, false);
  }
  one.destroy();
  surface.dispatchEvent(new Event("webglcontextrestored"));
  assert.equal(a.dataset.renderer, undefined);
  assert.equal(b.dataset.renderer, "webgl2");
  assert.ok(b.painted);
  two.destroy();
  assert.equal(surface.deleted, 1);
  assert.equal(getEventListeners(surface, "webglcontextrestored").length, 0);
});

test("covered and reduced-motion states freeze the orb without losing its marker", (t) => {
  const { Canvas, track, reduced, work } = browser(t);
  const canvas = new Canvas();
  const orb = track(attachOrb(canvas, { covered: true }));
  assert.equal(canvas.dataset.renderer, "webgl2");
  assert.equal(work.size, 0);
  orb.update({ covered: false, working: true });
  assert.ok(work.size > 0);
  reduced.matches = true;
  reduced.dispatchEvent(new Event("change"));
  assert.equal(orb.stats().fps, 0);
  assert.equal(work.size, 0);
  assert.equal(canvas.dataset.renderer, "webgl2");
  orb.destroy();
  assert.equal(canvas.dataset.renderer, undefined);
  assert.equal(canvas.deleted, 1);
});

test("CSS fallback updates its palette without scheduling a draw", (t) => {
  const { track, work } = browser(t, false);
  let child;
  const orb = track(
    createOrb(
      {
        append: (node) => {
          child = node;
        },
      },
      { palette: "ocean" },
    ),
  );
  assert.equal(orb.stats().renderer, "css");
  const first = child.style.background;
  assert.match(first, /gradient/);
  orb.update({ palette: "citrus" });
  assert.notEqual(child.style.background, first);
  assert.equal(work.size, 0);
  orb.destroy();
  assert.ok(child.removed);
});

test("hidden context loss invalidates the renderer before visibility resumes", (t) => {
  const { Canvas, track, work } = browser(t);
  const canvas = new Canvas();
  track(attachOrb(canvas, { working: true }));
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
  assert.equal(canvas.dataset.renderer, undefined);
  assert.equal(work.size, 0);
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  assert.equal(work.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(canvas.dataset.renderer, "webgl2");
});

test("a pulse wakes a visible orb and is ignored while paused or destroyed", (t) => {
  const { Canvas, track, reduced, work } = browser(t);
  const orb = track(attachOrb(new Canvas()));
  const idle = orb.stats().fps;
  orb.pulse();
  assert.ok(orb.stats().fps > idle);
  reduced.matches = true;
  reduced.dispatchEvent(new Event("change"));
  orb.pulse();
  assert.equal(work.size, 0);
  reduced.matches = false;
  reduced.dispatchEvent(new Event("change"));
  assert.equal(orb.stats().fps, idle);
  orb.destroy();
  orb.pulse();
  assert.equal(work.size, 0);
});

test("activity overrides working and interruption settles it", (t) => {
  const { Canvas, track } = browser(t);
  const orb = track(attachOrb(new Canvas()));
  const idle = orb.stats().fps;
  orb.update({ working: true, activity: "idle" });
  assert.equal(orb.stats().fps, idle);
  orb.update({ activity: "listening" });
  assert.ok(orb.stats().fps > idle);
  orb.update({ mode: "interrupted" });
  assert.equal(orb.stats().fps, idle);
});
