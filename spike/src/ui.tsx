// Trimmed copies of the design system's button, dropdown menu, alert dialog and
// tooltip. Two changes: overlays go into a container of ours, rem became px.
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { AlertDialog, DropdownMenu, Tooltip } from "radix-ui";
import { createContext, useContext, useEffect, useRef, type ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const OverlayContainer = createContext<HTMLElement | null>(null);
export const OverlayProvider = OverlayContainer.Provider;

const openAndClose =
  "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring-soft disabled:pointer-events-none disabled:opacity-50 h-9 px-4 py-2 [&_svg]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        destructive: "bg-destructive text-primary-foreground hover:bg-destructive/90",
        outline: "border border-border bg-background hover:bg-accent dark:bg-border/30",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Button({
  className,
  variant,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant }), className)} {...props} />;
}

export function MenuContent({ className, ...props }: ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal container={useContext(OverlayContainer)}>
      <DropdownMenu.Content
        sideOffset={4}
        className={cn(
          "z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[128px] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-(--shadow-menu) data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2",
          openAndClose,
          className,
        )}
        {...props}
      />
    </DropdownMenu.Portal>
  );
}

export function MenuItem({ className, ...props }: ComponentProps<typeof DropdownMenu.Item>) {
  return (
    <DropdownMenu.Item
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4",
        className,
      )}
      {...props}
    />
  );
}

export function DialogContent(props: ComponentProps<typeof AlertDialog.Content>) {
  return (
    <AlertDialog.Portal container={useContext(OverlayContainer)}>
      <AlertDialog.Overlay
        data-testid="dialog-overlay"
        className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0"
      />
      <AlertDialog.Content
        className={cn(
          "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-32px)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-card border border-border bg-background p-6 shadow-(--shadow-pop) duration-200 sm:max-w-lg",
          openAndClose,
        )}
        {...props}
      />
    </AlertDialog.Portal>
  );
}

/** The way out where Radix' dialog must not touch the host page: the browser's own. */
export function NativeDialog({ open, ...props }: ComponentProps<"dialog"> & { open: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      className="m-auto w-full max-w-[calc(100%-32px)] gap-4 rounded-card border border-border bg-background p-6 text-foreground shadow-(--shadow-pop) backdrop:bg-black/50 open:grid open:animate-in open:fade-in-0 open:zoom-in-95 sm:max-w-lg"
      {...props}
    />
  );
}

export function TooltipContent(props: ComponentProps<typeof Tooltip.Content>) {
  return (
    <Tooltip.Portal container={useContext(OverlayContainer)}>
      <Tooltip.Content
        className="z-50 w-fit origin-(--radix-tooltip-content-transform-origin) animate-in rounded-md bg-foreground px-3 py-1.5 text-xs text-balance text-background fade-in-0 zoom-in-95"
        {...props}
      />
    </Tooltip.Portal>
  );
}
