import { fragment } from "./shaders.js";
import { Motion, type OrbActivity } from "./motion.js";
import { orbBackground, orbPalettes, type OrbPalette } from "./palettes.js";
import { Budget, type Options, type Pace } from "./quality.js";
export * from "./palettes.js";
export type { Options, Quality } from "./quality.js";
export type { OrbActivity } from "./motion.js";
export type OrbMode = "compact" | "ready" | "interrupted";
// Size and drawing budget are independent of the two shader clock rates.
const idleSpeed = 1.02;
const workSpeed = 1.8;

// One oversized triangle covers the square without a vertex buffer.
const vertex = `#version 300 es
out vec2 vPosition;
void main() {
    vPosition = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
    gl_Position = vec4(vPosition, 0.0, 1.0);
}`;

function compile(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const colors = gl.getUniformLocation(program, "uPalette[0]");
  const clock = gl.getUniformLocation(program, "uTime");
  const energy = gl.getUniformLocation(program, "uEnergy");
  const stopped = gl.getUniformLocation(program, "uStopped");
  const scale = gl.getUniformLocation(program, "uScale");
  const press = gl.getUniformLocation(program, "uPress");
  const body = gl.getUniformLocation(program, "uBody");
  const light = gl.getUniformLocation(program, "uLight");
  let lastRipple = 0;
  let wasStopped = false;
  return {
    setPalette(key: OrbPalette) {
      const rgb = orbPalettes[key].colors.flatMap((hex) =>
        [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
      );
      gl.uniform3fv(colors, rgb);
    },
    draw(time: number, mode: OrbMode, ripple: number, motion: Motion) {
      gl.uniform1f(scale, motion.scale);
      gl.uniform1f(press, motion.press);
      gl.uniform4fv(body, motion.body);
      gl.uniform4fv(light, motion.light);
      gl.uniform1f(clock, time);
      if (lastRipple !== ripple) {
        gl.uniform1f(energy, ripple);
        lastRipple = ripple;
      }
      const isStopped = mode === "interrupted";
      if (wasStopped !== isStopped) {
        gl.uniform1f(stopped, Number(isStopped));
        wasStopped = isStopped;
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.useProgram(null);
      gl.deleteProgram(program);
    },
  };
}

function setViewport(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  scale = 1,
) {
  gl.viewport(0, 0, width, height);
  // At depth 4 and ray scale 0.275 the projected diameter is 93.89%.
  // Leave a pixel for antialiasing. A swollen circle may use the full square.
  const inset = scale > 1
    ? 0
    : Math.max(0, Math.floor(Math.min(width, height) * 0.03) - 1);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(inset, inset, width - 2 * inset, height - 2 * inset);
}

export interface OrbOptions extends Options {
  palette?: OrbPalette;
  mode?: OrbMode;
  covered?: boolean;
  working?: boolean;
  /** Conversation state. Takes precedence over `working` when set. */
  activity?: OrbActivity | null;
  /** Optional normalized signal, read only while drawing. */
  energy?: (() => number) | null;
  /** Bind multiple orbs to one WebGL context. Chosen at mount time. */
  shared?: boolean;
}

function surface(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) return;
  const context = gl;
  let program = compile(context);
  if (!program) return;
  const clients = new Set<() => void>();
  let color: OrbPalette | undefined;
  function lost(event: Event) {
    event.preventDefault();
    program = undefined;
    color = undefined;
    clients.forEach((refresh) => refresh());
  }
  function restore() {
    program = compile(context);
    setViewport(context, canvas.width, canvas.height);
    clients.forEach((refresh) => refresh());
  }
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restore);
  return {
    clients,
    available: () => !!program,
    draw(
      dest: HTMLCanvasElement,
      copy: CanvasRenderingContext2D | null,
      palette: OrbPalette,
      time: number,
      mode: OrbMode,
      energy: number,
      motion: Motion,
    ) {
      if (!program || context.isContextLost()) return false;
      const edge = dest.width;
      if (!edge) return false;
      if (copy && (canvas.width < edge || canvas.height < edge))
        canvas.width = canvas.height = edge;
      setViewport(context, edge, edge, motion.scale);
      if (color !== palette) {
        program.setPalette(palette);
        color = palette;
      }
      if (copy) {
        // A smaller viewport can reuse pixels from a previous, larger orb.
        context.disable(context.SCISSOR_TEST);
        context.clear(context.COLOR_BUFFER_BIT);
        context.enable(context.SCISSOR_TEST);
      }
      program.draw(time, mode, energy, motion);
      if (copy) {
        copy.clearRect(0, 0, edge, edge);
        copy.drawImage(
          canvas,
          0,
          canvas.height - edge,
          edge,
          edge,
          0,
          0,
          edge,
          edge,
        );
      }
      return true;
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restore);
      program?.dispose();
    },
  };
}
let shared: ReturnType<typeof surface>;

export function attachOrb(canvas: HTMLCanvasElement, initial: OrbOptions = {}) {
  const copy = initial.shared ? canvas.getContext("2d") : null;
  const gpu = initial.shared
    ? copy
      ? (shared ??= surface(document.createElement("canvas")))
      : undefined
    : surface(canvas);
  const budget = new Budget(initial);
  const motion = new Motion();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let config = { ...initial };
  let visible = true,
    disposed = false,
    phase = 0,
    ripple = 0,
    last = 0,
    due = 0,
    frame = 0,
    timer = 0,
    probe = 0;
  let calibratedAt = -Infinity;
  let dpr = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  // An interrupted orb settles, whatever the conversation was doing.
  const activity = (): OrbActivity =>
    config.mode === "interrupted" ? "idle" : (config.activity ?? "idle");
  const pace = (): Pace =>
    config.mode === "compact"
      ? "compact"
      : motion.moving ||
          ripple ||
          (config.activity
            ? activity() !== "idle"
            : config.working || config.energy)
        ? "active"
        : "idle";
  const stopped = () =>
    disposed ||
    !visible ||
    document.hidden ||
    config.covered ||
    reduced.matches;
  function pause() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    cancelAnimationFrame(probe);
    probe = 0;
    budget.reset();
  }
  function measure() {
    if (!gpu || stopped() || probe) return;
    let prior = 0;
    const gaps: number[] = [];
    function read(t: number) {
      if (prior) gaps.push(t - prior);
      prior = t;
      if (gaps.length < 9) probe = requestAnimationFrame(read);
      else {
        probe = 0;
        calibratedAt = performance.now();
        budget.calibrate(gaps);
      }
    }
    probe = requestAnimationFrame(read);
  }
  let pending: Animation | undefined;
  function resize() {
    if (disposed) return;
    const edge = budget.size(canvas.clientWidth, devicePixelRatio);
    if (!edge || (canvas.width === edge && canvas.height === edge)) return;
    const flight = canvas.parentElement?.getAnimations?.()[0];
    if (
      edge < canvas.width &&
      flight?.playState === "running" &&
      flight.effect?.getComputedTiming().endTime !== Infinity
    ) {
      if (pending !== flight) {
        pending = flight;
        flight.finished.then(onResize, () => {});
      }
      return;
    }
    canvas.width = canvas.height = edge;
  }
  function draw() {
    const ok = gpu?.draw(
      canvas,
      copy,
      config.palette ?? "citrus",
      phase,
      config.mode ?? "ready",
      ripple,
      motion,
    );
    if (ok) {
      if (canvas.dataset.renderer !== "webgl2")
        canvas.dataset.renderer = "webgl2";
    } else if (canvas.dataset.renderer) {
      delete canvas.dataset.renderer;
      copy?.clearRect(0, 0, canvas.width, canvas.height);
    }
    return ok;
  }
  function schedule(now: number) {
    const interval = 1000 / budget.fps(pace());
    // Aim just before the next eligible vsync. Never queue a burst to catch up.
    due = now - due >= interval ? now + interval : due + interval;
    // Some embedded views coalesce timers aggressively. Align busy animation
    // to the browser clock, but keep the timer wake-up for low-power idle.
    if (pace() === "active" && interval <= 50) {
      frame = requestAnimationFrame(tick);
      return;
    }
    timer = window.setTimeout(
      () => {
        frame = requestAnimationFrame(tick);
      },
      Math.max(0, due - performance.now() - 500 / budget.hz),
    );
  }
  function tick() {
    if (stopped()) return;
    const now = performance.now();
    if (now + 500 / budget.hz < due) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const seconds =
      Math.min(now - last, Math.max(150, 1000 / budget.fps(pace()) + 50)) /
      1000;
    const signal = config.energy?.() ?? null;
    motion.step(seconds, activity(), signal);
    const value = config.activity
      ? motion.outflow
      : (signal ?? Number(!!config.working));
    const target = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    ripple += (target - ripple) * (1 - Math.exp(-seconds * 9));
    if (Math.abs(target - ripple) < 0.005) ripple = target;
    phase += seconds * (idleSpeed + (workSpeed - idleSpeed) * ripple + motion.speed);
    if (budget.sample(now, now - due, 1000 / budget.fps(pace()), pace())) {
      resize();
      due = now;
    }
    if (!draw()) return;
    last = now;
    if (now - calibratedAt > 30000) measure();
    schedule(now);
  }
  function refresh() {
    pause();
    if (disposed) return;
    resize();
    // Invalidate the marker even if WebKit suspended this view before loss.
    if (!gpu?.available()) {
      delete canvas.dataset.renderer;
      copy?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    if (!visible || document.hidden) return;
    if (reduced.matches) {
      ripple = 0;
      motion.reset();
    }
    if (!draw() || stopped()) return;
    last = due = performance.now();
    if (last - calibratedAt > 30000) measure();
    schedule(last);
  }
  function onResize() {
    calibratedAt = -Infinity;
    refresh();
  }
  function density() {
    dpr.removeEventListener("change", density);
    dpr = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    dpr.addEventListener("change", density);
    onResize();
  }
  const observer = new ResizeObserver(onResize);
  const intersection = new IntersectionObserver((entries) => {
    const next = entries[entries.length - 1].isIntersecting;
    if (next !== visible) {
      visible = next;
      refresh();
    }
  });
  gpu?.clients.add(refresh);
  observer.observe(canvas);
  intersection.observe(canvas);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("resize", onResize);
  dpr.addEventListener("change", density);
  reduced.addEventListener("change", refresh);
  refresh();
  return {
    update(options: Omit<OrbOptions, "shared">) {
      if (disposed) return;
      if (
        !(Object.keys(options) as (keyof typeof options)[]).some(
          (key) => config[key] !== options[key],
        )
      )
        return;
      const prev = config;
      config = { ...config, ...options };
      if (
        prev.quality !== config.quality ||
        prev.maxFPS !== config.maxFPS ||
        prev.maxResolution !== config.maxResolution
      )
        budget.configure(config);
      refresh();
    },
    /** Play one press-and-rebound for a tap, a sent message or a result. */
    pulse(strength = 1) {
      if (stopped() || !gpu?.available()) return;
      const waiting = pace() === "idle";
      motion.pulse(strength);
      // Wake the slow idle timer. An active orb already draws soon enough.
      if (waiting && motion.moving) refresh();
    },
    stats: () => ({
      fps: stopped() || !canvas.dataset.renderer ? 0 : budget.fps(pace()),
      size: canvas.width,
      hz: budget.hz,
      level: budget.level,
      renderer: canvas.dataset.renderer ?? "css",
    }),
    destroy() {
      if (disposed) return;
      disposed = true;
      pause();
      observer.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("resize", onResize);
      dpr.removeEventListener("change", density);
      reduced.removeEventListener("change", refresh);
      gpu?.clients.delete(refresh);
      if (gpu && !gpu.clients.size) {
        gpu.dispose();
        if (gpu === shared) shared = undefined;
      }
      delete canvas.dataset.renderer;
    },
  };
}

export function createOrb(host: HTMLElement, options: OrbOptions = {}) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText =
    "display:block;width:100%;height:100%;border-radius:50%";
  canvas.setAttribute("aria-hidden", "true");
  host.append(canvas);
  let config = { ...options };
  function fallback() {
    canvas.style.background = canvas.dataset.renderer
      ? ""
      : orbBackground(config.palette ?? "citrus");
    canvas.style.filter =
      !canvas.dataset.renderer && config.mode === "interrupted"
        ? "saturate(.28)"
        : "";
  }
  const orb = attachOrb(canvas, options);
  const observer = new MutationObserver(fallback);
  observer.observe(canvas, {
    attributes: true,
    attributeFilter: ["data-renderer"],
  });
  fallback();
  return {
    update(next: Omit<OrbOptions, "shared">) {
      config = { ...config, ...next };
      orb.update(next);
      fallback();
    },
    pulse: orb.pulse,
    stats: orb.stats,
    destroy() {
      observer.disconnect();
      orb.destroy();
      canvas.remove();
    },
  };
}
