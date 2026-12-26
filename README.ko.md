# Lite Orb

[데모 열기](https://catuscio.github.io/lite-orb/) · [English](README.md)

박튠에서 분리한 WebGL2 상태 표시 컴포넌트입니다. 기본 렌더러는 외부 라이브러리 없이 동작하고 React와 오디오 입력은 선택해서 사용합니다.

![다섯 가지 팔레트의 움직임](media/demo.gif)

## 설치와 사용

```sh
npm install https://github.com/catuscio/lite-orb/releases/download/v0.1.0/catuscio-lite-orb-0.1.0.tgz
```

가로와 세로가 같은 요소를 준비합니다. 오브는 장식용이므로 상태를 설명하는 텍스트도 제공하세요.

```js
import { createOrb } from "@catuscio/lite-orb";
const orb = createOrb(document.querySelector("#status"), { palette: "ocean" });
orb.update({ working: true });
console.log(orb.stats());
// 화면에서 제거할 때 orb.destroy() 호출
```

## 자동 조절

브라우저의 화면 갱신 간격을 짧게 측정하고 일정한 간격으로 그릴 수 있는 프레임 수를 선택합니다. 1초 이상, 6프레임 이상 측정한 구간에서 지연이 20% 이상이면 품질을 한 단계 낮춥니다. 안정적인 구간이 다섯 번 이어지면 한 단계 높입니다. 기본 auto는 balanced에서 시작합니다.

| 설정 | 최대 한 변 | 대기 | 작업 | 소형 |
| --- | ---: | ---: | ---: | ---: |
| eco | 256px | 10fps | 24fps | 12fps |
| balanced | 512px | 12fps | 30fps | 20fps |
| auto | 1024px | 15fps | 60fps | 24fps |
| performance | 1024px | 20fps | 120fps | 30fps |
| cinematic | 1536px | 20fps | 60fps | 30fps |

실제 해상도는 요소 너비와 픽셀 밀도(최대 3배)에 맞춰 제한됩니다. 화면 밖이나 숨은 탭에서는 정지하며 동작 줄이기 설정과 가려진 상태에서는 정지 화면을 유지합니다. WebGL2를 사용할 수 없으면 CSS 그라데이션을 표시합니다. 표시하는 fps는 목표값이며 GPU 사용 시간이나 전력 소모를 측정하지 않습니다.

## 선택 기능

- 생성 시 `shared: true`로 여러 오브가 하나의 WebGL 컨텍스트를 공유합니다. 프레임마다 캔버스 복사가 추가됩니다.
- React는 `@catuscio/lite-orb/react`의 `Orb`를 사용합니다. Vue와 Svelte는 [사용 예시](README.md#vue-and-svelte)를 참고하세요.
- `@catuscio/lite-orb/audio`의 `audioEnergy`는 이미 연결된 분석 노드의 음량을 읽습니다. 마이크를 켜거나 소리를 전송하지 않습니다.
- [전체 옵션](README.md#controls)과 [개발 방법](README.md#develop)을 참고하세요.

시각 디자인은 [UV의 Voice Orb](https://github.com/imuvrays1/voice-orb)에서 영감을 받았습니다. [MIT](LICENSE) © 2026 catuscio
