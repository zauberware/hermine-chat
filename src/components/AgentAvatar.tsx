import { AgentImage } from "./AgentImage";

/** The picture of the agent in a circle, or the first letter of the name. */
export const AgentAvatar = ({
  image,
  name,
  className,
}: {
  image?: string | null;
  name: string;
  className: string;
}) => (
  <span
    aria-hidden
    className={`grid shrink-0 place-items-center overflow-hidden rounded-pill bg-primary-soft text-sm font-medium ${className}`}
  >
    <AgentImage src={image}>{[...name.trim()][0]?.toUpperCase()}</AgentImage>
  </span>
);
