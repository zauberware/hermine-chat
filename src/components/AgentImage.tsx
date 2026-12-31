import { useState, type ReactNode } from "react";

/** The picture of the agent. The children take its place until it is there, or if the page refuses it. */
export function AgentImage({
  src,
  children,
}: {
  src?: string | null;
  children: ReactNode;
}) {
  const [loaded, setLoaded] = useState<string>();
  const ready = Boolean(src) && src === loaded;
  return (
    <>
      {src && (
        <img
          src={src}
          alt=""
          onLoad={() => setLoaded(src)}
          className={ready ? "size-full object-cover" : "hidden"}
        />
      )}
      {!ready && children}
    </>
  );
}
