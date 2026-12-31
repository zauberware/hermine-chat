import { useLayoutEffect, useRef } from "react";

const BARS = 7;

/** Bars that move with the voice, so that the visitor sees whether the microphone hears something. */
export function RecordingWave({ stream }: { stream: MediaStream }) {
  const wave = useRef<HTMLSpanElement>(null);

  // Not useEffect: there could be one more frame after the bars are gone.
  useLayoutEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 128;
    try {
      context.createMediaStreamSource(stream).connect(analyser);
    } catch {
      // Firefox refuses some devices. The bars stay flat then, the recording works.
    }
    const levels = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    const draw = () => {
      analyser.getByteFrequencyData(levels);
      for (const [index, bar] of [...wave.current!.children].entries()) {
        // The lowest ones, up to about 3 kHz, are where a voice is.
        const level = levels[index + 1] / 255;
        (bar as HTMLElement).style.scale = `1 ${Math.max(0.2, level)}`;
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      context.close();
    };
  }, [stream]);

  return (
    <span ref={wave} aria-hidden className="flex h-4 items-center gap-[3px]">
      {Array.from({ length: BARS }, (_, index) => (
        <span
          key={index}
          className="h-full w-[3px] scale-y-20 rounded-pill motion-reduce:scale-y-60 bg-primary-text"
        />
      ))}
    </span>
  );
}
