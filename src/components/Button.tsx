import type { ComponentProps } from "react";

const LOOKS = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
  outline: "border border-border-strong text-foreground hover:bg-accent",
  destructive:
    "bg-destructive text-destructive-foreground hover:bg-destructive/90",
};

/** A button with a text. For one with only an icon there is `IconButton`. */
export const Button = ({
  look,
  className = "",
  ...props
}: ComponentProps<"button"> & { look: keyof typeof LOOKS }) => (
  <button
    type="button"
    className={`min-h-9 cursor-pointer rounded-md px-4 font-medium transition-colors aria-disabled:opacity-40 pointer-coarse:min-h-11 ${LOOKS[look]} ${className}`}
    {...props}
  />
);
