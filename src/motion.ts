export type OrbActivity = "idle" | "listening" | "thinking" | "speaking";

// The spring swells the pigment and, more gently, the whole circle.
// The resting circle fills 93.89% of the canvas, so 1.04 still fits.
const breath = 0.6;
const maxScale = 1.04;
const maxPress = 0.1;
const stiffness = 250;
const damping = 14;
const ringSeconds = 0.75;

const clamp01 = (n: number) => (n > 0 ? Math.min(1, n) : 0);
const ease = (from: number, to: number, seconds: number, rate: number) => {
  const next = from + (to - from) * (1 - Math.exp(-seconds * rate));
  return Math.abs(to - next) < 0.002 ? to : next;
};

// Uneven syllables grouped into phrases, for speech without an audio signal.
function cadence(t: number) {
  const phrase = clamp01(0.75 + 0.7 * Math.sin(1.3 * t) + 0.4 * Math.sin(3.1 * t));
  const syllable = Math.abs(Math.sin(9.4 * t + 1.2 * Math.sin(2.3 * t)));
  return phrase * (0.2 + 0.7 * syllable);
}

/** Turns an activity and a signal into eased shader inputs. Has no DOM access. */
export class Motion {
  /** Swell of the pigment. Positive magnifies it, negative presses it in. */
  press = 0;
  /** Uniform size of the circle, 1 at rest. */
  scale = 1;
  /** Speech wave, spin, twist, inward wave. */
  readonly body = new Float32Array(4);
  /** Core glow, rim glow, ring radius, ring strength. */
  readonly light = new Float32Array(4);
  /** Outward wave strength and additional clock speed. */
  outflow = 0;
  speed = 0;
  /** False once every movement has settled and slow idle drawing can resume. */
  moving = false;

  private listen = 0;
  private think = 0;
  private speak = 0;
  private voice = 0;
  private offset = 0;
  private velocity = 0;
  private clock = 0;
  private spin = 0;
  private ring = 1;
  private strength = 0;

  pulse(strength = 1) {
    const amount = clamp01(strength);
    if (!amount) return;
    // Press in first. The spring supplies the rebound.
    this.velocity = Math.max(-1.6, this.velocity - 1.3 * amount);
    this.ring = 0;
    this.strength = amount;
    this.moving = true;
  }

  reset() {
    this.listen = this.think = this.speak = this.voice = 0;
    this.offset = this.velocity = 0;
    this.ring = 1;
    this.write();
  }

  step(seconds: number, activity: OrbActivity, signal: number | null) {
    this.clock += seconds;
    this.listen = ease(this.listen, Number(activity === "listening"), seconds, 7);
    this.think = ease(this.think, Number(activity === "thinking"), seconds, 5);
    this.speak = ease(this.speak, Number(activity === "speaking"), seconds, 7);

    let level = 0;
    if (activity === "listening" || activity === "speaking") {
      // Ignore room noise and lift quiet speech.
      if (signal !== null) level = clamp01((signal - 0.03) / 0.97) ** 0.7;
      else if (activity === "speaking") level = cadence(this.clock);
    }
    // Follow onsets quickly, then let each syllable fall away.
    this.voice = ease(this.voice, level, seconds, level > this.voice ? 24 : 8);

    const target =
      this.listen * (0.07 * this.voice - 0.04) +
      this.think * (0.012 * Math.sin(2.4 * this.clock) - 0.025) +
      this.speak * (0.075 * this.voice - 0.035);
    // Short substeps keep the spring stable at the lowest frame rates.
    const steps = Math.max(1, Math.ceil(seconds * 120));
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity +=
        (stiffness * (target - this.offset) - damping * this.velocity) * dt;
      this.offset += this.velocity * dt;
    }
    if (
      !target &&
      Math.abs(this.offset) < 0.0005 &&
      Math.abs(this.velocity) < 0.005
    )
      this.offset = this.velocity = 0;

    this.spin = (this.spin + 1.5 * this.think * seconds) % (2 * Math.PI);
    this.ring = Math.min(1, this.ring + seconds / ringSeconds);
    this.write();
  }

  private write() {
    const { listen, think, speak, voice } = this;
    this.press = Math.max(-maxPress, Math.min(maxPress, this.offset));
    this.scale = Math.min(maxScale, 1 + breath * this.press);
    this.body[0] = speak * (0.12 + 0.88 * voice);
    this.body[1] = this.spin;
    this.body[2] = think;
    this.body[3] = listen * (0.2 + 0.8 * voice);

    const fade = 1 - this.ring;
    this.light[0] = speak * voice;
    this.light[1] = listen * (0.25 + 0.75 * voice);
    this.light[2] = 1.25 * (1 - fade * fade);
    this.light[3] = this.strength * fade;

    this.outflow = speak * (0.15 + 0.85 * voice) + 0.2 * think;
    this.speed = 0.5 * think + 0.5 * speak * voice - 0.3 * listen;
    this.moving = !!(
      listen || think || speak || voice || this.offset || this.velocity || fade
    );
  }
}
