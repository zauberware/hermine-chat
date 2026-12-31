import type { LucideIcon } from "lucide-react";
import { language } from "../translations";

export const IconButton = ({
  icon: Icon,
  label,
  onClick,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  className?: string;
}) => (
  <button
    type="button"
    lang={language()}
    aria-label={label}
    title={label}
    onClick={onClick}
    className={`grid size-9 shrink-0 cursor-pointer place-items-center rounded-md transition-colors hover:bg-accent pointer-coarse:size-11 ${className}`}
  >
    <Icon className="size-4" />
  </button>
);
