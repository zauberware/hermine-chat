import { useState, type ReactNode } from "react";

/** The picture of the agent or a logo. The children take its place until it is there, or if the page refuses it. */
export function AgentImage({
  src,
  className = "size-full object-cover",
  children,
}: {
  src?: string | null;
  className?: string;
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
          className={ready ? className : "hidden"}
        />
      )}
      {!ready && children}
    </>
  );
}
