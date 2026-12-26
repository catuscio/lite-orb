/** Read an existing AnalyserNode. Never opens a microphone or starts playback. */
export function audioEnergy(analyser, gain = 2) {
    let data = new Float32Array(analyser.fftSize);
    return () => {
        if (data.length !== analyser.fftSize)
            data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        let total = 0;
        for (const x of data)
            total += x * x;
        return Math.max(0, Math.min(1, gain * Math.sqrt(total / data.length)));
    };
}
