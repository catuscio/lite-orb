/** Read an existing AnalyserNode. Never opens a microphone or starts playback. */
export declare function audioEnergy(analyser: AnalyserNode, gain?: number): () => number;
