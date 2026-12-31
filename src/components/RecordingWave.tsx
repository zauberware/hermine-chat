import { useEffect, useRef } from "react";

const BARS = 7;

/** Bars that move with the voice, so that the visitor sees whether the microphone hears something. */
export function RecordingWave({ stream }: { stream: MediaStream }) {
  const wave = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 64;
    context.createMediaStreamSource(stream).connect(analyser);
    const levels = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    const draw = () => {
      analyser.getByteFrequencyData(levels);
      for (const [index, bar] of [...wave.current!.children].entries()) {
        // A voice is in the lower half of what a microphone hears.
        const level = levels[index * 2 + 1] / 255;
        (bar as HTMLElement).style.transform = `scaleY(${Math.max(0.2, level)})`;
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
          className="h-full w-[3px] scale-y-20 rounded-pill bg-primary-text"
        />
      ))}
    </span>
  );
}
