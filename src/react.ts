import { createElement, useEffect, useRef, type CSSProperties } from "react";
import { createOrb, type OrbOptions } from "./orb.js";

export interface OrbProps extends OrbOptions {
  size?: number | string;
  className?: string;
  style?: CSSProperties;
}
export function Orb({
  size = 240,
  className,
  style,
  shared,
  palette,
  mode,
  working,
  covered,
  energy,
  quality,
  maxFPS,
  maxResolution,
}: OrbProps) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof createOrb> | null>(null);
  useEffect(
    () => () => {
      instance.current?.destroy();
      instance.current = null;
    },
    [shared],
  );
  useEffect(() => {
    const props = {
      palette,
      mode,
      working,
      covered,
      energy,
      quality,
      maxFPS,
      maxResolution,
    };
    if (instance.current) instance.current.update(props);
    else if (host.current)
      instance.current = createOrb(host.current, { ...props, shared });
  }, [
    shared,
    palette,
    mode,
    working,
    covered,
    energy,
    quality,
    maxFPS,
    maxResolution,
  ]);
  return createElement("div", {
    ref: host,
    className,
    style: { width: size, height: size, ...style },
  });
}
