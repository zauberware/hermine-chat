import type { LucideIcon } from "lucide-react";
import { language } from "../translations";

export const IconButton = ({
  icon: Icon,
  label,
  onClick,
  look = "rounded-md hover:bg-accent",
  disabled,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  look?: string;
  /** Only looks so and says so. A disabled button would lose the focus. */
  disabled?: boolean;
  className?: string;
}) => (
  <button
    type="button"
    lang={language()}
    aria-label={label}
    title={label}
    aria-disabled={disabled}
    onClick={onClick}
    className={`grid size-9 shrink-0 cursor-pointer place-items-center transition-colors aria-disabled:opacity-40 pointer-coarse:size-11 ${look} ${className}`}
  >
    <Icon className="size-4" />
  </button>
);
