# Lite Orb

An adaptive WebGL2 status indicator for the web. Give it a square, a palette and a state. The core has no runtime dependencies. React and audio input are optional.

[**Try the playground**](https://catuscio.github.io/lite-orb/) · [Download v0.1.1](https://github.com/catuscio/lite-orb/releases/tag/v0.1.1) · [한국어](README.ko.md)

![Five moving Lite Orb palettes on a dark background](media/demo.gif)

The preview uses the actual fragment shader with a looping clock. In the playground, switch palettes, pause motion and watch the target frame rate and drawing resolution change.

## Quick start

Install the prebuilt package directly from GitHub Releases with npm.

```sh
npm install https://github.com/catuscio/lite-orb/releases/download/v0.1.1/catuscio-lite-orb-0.1.1.tgz
```

```html
<div id="status" style="width: 240px; aspect-ratio: 1"></div>
```

```js
import { createOrb } from "@catuscio/lite-orb";

const orb = createOrb(document.querySelector("#status"), {
  palette: "ocean",
  quality: "auto",
});

orb.update({ working: true });
console.log(orb.stats());
// When the view unmounts
// orb.destroy();
```

The canvas fills its host. Keep the host square. The orb is decorative and hidden from assistive technology. Provide a text label for any status it represents.

## How adaptation works

A short burst of animation callbacks estimates the browser's refresh cadence. A 60 Hz display can show a 30 fps orb every other refresh. At 144 Hz the same cap yields 28.8 fps, one draw every five refreshes. Coarse timestamps near common rates are rounded. The renderer resamples after resizing, pixel density changes and periodically during animation.

Late frames in at least 20% of a sampling window lower quality one step. Recovery takes five consecutive healthy windows. Each window spans at least one second and six draws. Animation time advances independently of the drawing rate. This measures callback delays across the browser and device, not GPU time, battery usage or physical display specifications.

| Profile | Maximum edge | Idle | Working | Compact |
| --- | ---: | ---: | ---: | ---: |
| `eco` | 256 px | 10 fps | 24 fps | 12 fps |
| `balanced` | 512 px | 12 fps | 30 fps | 20 fps |
| `auto` (default) | 1024 px | 15 fps | 60 fps | 24 fps |
| `performance` | 1024 px | 20 fps | 120 fps | 30 fps |
| `cinematic` | 1536 px | 20 fps | 60 fps | 30 fps |

These are ceilings. Auto starts at balanced and can step up after sustained headroom. Backing resolution is limited by CSS width, pixel density up to 3×, the profile and any explicit cap. Hidden and offscreen orbs pause. Reduced motion and covered views hold a still frame. If WebGL2 is unavailable, the default component uses a CSS gradient.

## Controls

- `palette` selects `lilac` (제비꽃, Jebikkot), `sorbet` (봄빛, Bombit), `sunset` (노을, Noeul), `citrus` (유자, Yuja, default) or `ocean` (바다, Bada). `orbPalettes[key].ko` and `.en` hold the display names.
- `mode` selects `ready` (default), `compact` for smaller controls or `interrupted` for muted colors. Size the host separately.
- `working` eases into faster movement. `covered` pauses animation under your own overlays.
- `quality`, `maxFPS` and `maxResolution` set upper limits. Resolution is the square's backing width in pixels.
- `shared: true` at creation uses a shared WebGL context and a 2D copy per orb. Useful for grids. A single orb defaults to direct rendering.
- `update(partial)` changes any option except `shared`. `stats()` returns the target `fps`, backing `size`, estimated `hz`, quality `level` (0–3) and `renderer`. Call `destroy()` to release listeners and remove the canvas.

For an existing canvas, use `attachOrb(canvas, options)` with explicit CSS dimensions. It leaves the canvas in place. Supply a fallback behind it and hide it while the canvas has `data-renderer="webgl2"`.

## Activity and pulses

```js
orb.update({ activity: "listening", energy: audioEnergy(micAnalyser, 5) });
orb.update({ activity: "thinking", energy: null });
orb.update({ activity: "speaking", energy: audioEnergy(voiceAnalyser, 3) });
orb.update({ activity: "idle", energy: null });
orb.pulse(); // A tap, a sent message or a result. Optional strength from 0 to 1.
```

| Activity | Movement |
| --- | --- |
| `listening` | Rings and light travel from the rim to the centre, growing with the voice. |
| `thinking` | Pigment swirls about a tilted axis. |
| `speaking` | Waves run across the interior with each syllable while the core lights up. |

Pigment slowly convects in every state, welling up from the depth, spreading across the front and sinking back, and activity makes it livelier. Without `energy`, speaking follows a synthetic cadence and listening stays quiet. Set `energy: null` to clear a previous signal. `activity` takes precedence over `working`; set it to `null` to return to the `working` flag. Transitions are eased and the circle never distorts. Its size breathes by a few percent within the canvas. Interrupted mode settles the activity. Pulses are ignored while the orb is paused or motion is reduced.

## React

```tsx
import { Orb } from "@catuscio/lite-orb/react";

export function Status({ busy }: { busy: boolean }) {
  return <Orb size={216} palette="lilac" working={busy} maxFPS={60} />;
}
```

The adapter accepts the same options plus `className`, `style`, `size` and `pulseKey`. Changing `pulseKey` plays one pulse, for example `pulseKey={messages.length}`. It mounts after hydration and cleans up on unmount.

## Vue and Svelte

Use the same core with a template ref or a DOM action. No framework plugin is needed.

```vue
<script setup>
import { ref, onMounted, onBeforeUnmount } from "vue";
import { createOrb } from "@catuscio/lite-orb";
const host = ref(null);
let orb;
onMounted(() => { orb = createOrb(host.value, { palette: "sunset" }); });
onBeforeUnmount(() => orb?.destroy());
</script>
<template><div ref="host" style="width: 12rem; aspect-ratio: 1"></div></template>
```

```svelte
<script>
  import { createOrb } from "@catuscio/lite-orb";
  function orb(node) {
    const view = createOrb(node, { palette: "sorbet" });
    return { destroy: view.destroy };
  }
</script>
<div use:orb style="width: 12rem; aspect-ratio: 1"></div>
```

## Optional audio input

Pass an existing Web Audio `AnalyserNode`. The adapter computes RMS amplitude and never requests microphone access, starts playback or sends data.

```js
import { audioEnergy } from "@catuscio/lite-orb/audio";

orb.update({ energy: audioEnergy(analyser, 2) });
// To return to the working flag
orb.update({ energy: null });
```

Any function returning a signal from 0 to 1 also works.

## Develop

Use Node.js 22 or newer.

```sh
npm ci
npm test
npm run demo
```

Open [localhost](http://127.0.0.1:4173/). The demo runs locally. Every push to `main` builds the Dockerfile, which runs the tests, and deploys the playground to [orb.catuscio.dev](https://orb.catuscio.dev/). Tests cover frame budgets, resolution, sharing, context recovery, fallback, teardown and synthetic audio input.

## Credits

Extracted from [BakTune](https://github.com/catuscio/baktune). The visual direction was inspired by [Voice Orb by UV](https://github.com/imuvrays1/voice-orb). Lite Orb uses a procedural sphere shader with fixed grain and a time-driven surface. No fluid simulation or audio library is required.

[MIT](LICENSE) © 2026 catuscio
