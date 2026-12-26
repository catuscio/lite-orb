import { createElement, useEffect, useRef } from "react";
import { createOrb } from "./orb.js";
export function Orb({ size = 240, className, style, shared, palette, mode, working, covered, energy, quality, maxFPS, maxResolution, }) {
    const host = useRef(null);
    const instance = useRef(null);
    useEffect(() => () => {
        instance.current?.destroy();
        instance.current = null;
    }, [shared]);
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
        if (instance.current)
            instance.current.update(props);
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
