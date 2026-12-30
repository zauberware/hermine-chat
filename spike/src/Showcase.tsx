import { Copy, Shield, Trash2 } from "lucide-react";
import { AlertDialog, DropdownMenu, Tooltip } from "radix-ui";
import { useRef, useState } from "react";
import {
  Button,
  DialogContent,
  MenuContent,
  MenuItem,
  NativeDialog,
  OverlayProvider,
  TooltipContent,
} from "./ui";

const box = "grid h-14 w-full place-items-center rounded-md bg-popover text-xs";

/** One sample per group of utilities that Tailwind builds on @property variables. */
const samples: Record<string, string> = {
  shadow: "shadow-lg",
  ring: "ring-2 ring-primary",
  "shadow and ring": "shadow-md ring-1 ring-border inset-ring-2",
  transform: "translate-x-1 rotate-3 scale-90",
  skew: "skew-x-6 rotate-x-12",
  gradient: "bg-linear-to-r from-primary via-accent to-popover",
  blur: "blur-[1px] saturate-50",
  "backdrop blur": "backdrop-blur-sm bg-primary/20",
  "dashed border": "border-2 border-dashed border-primary",
  typography: "font-semibold tracking-wide leading-8 tabular-nums",
  before: "before:content-['•'] before:text-primary",
  divide: "divide-y-2 divide-primary",
};

export function Showcase({ overlays }: { overlays: HTMLElement }) {
  const [radixOpen, setRadixOpen] = useState(false);
  const [nativeOpen, setNativeOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState("Noch nichts gelöscht");

  return (
    <OverlayProvider value={overlays}>
      <Tooltip.Provider delayDuration={0}>
        <section
          data-testid="panel"
          className="fixed right-4 bottom-4 max-h-[calc(100dvh-32px)] w-[min(400px,calc(100vw-32px))] overflow-y-auto rounded-card border border-border bg-background p-4 shadow-(--shadow-pop)"
        >
          <h2 className="font-[Onest_Variable] text-lg font-medium">Chat-Widget v2, Vorab-Test</h2>
          <div data-testid="samples" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.entries(samples).map(([name, classes]) => (
              <div key={name} data-testid={name} className={`${box} ${classes}`}>
                <span>{name}</span>
                <span className="size-2 rounded-sm shadow-sm" />
              </div>
            ))}
          </div>
          <textarea
            aria-label="Nachricht"
            placeholder="Ihre Frage"
            className="mt-4 block w-full resize-none rounded-md border border-border p-2 text-sm"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger ref={menuTrigger} asChild>
                <Button variant="outline">
                  <Shield /> Datenschutz
                </Button>
              </DropdownMenu.Trigger>
              <MenuContent align="start" side="top" className="w-64">
                <MenuItem onSelect={() => setStatus("Kennung kopiert")}>
                  <Copy /> Chat-Kennung kopieren
                </MenuItem>
                <MenuItem disabled>Meine Daten herunterladen</MenuItem>
                <MenuItem onSelect={() => setRadixOpen(true)}>
                  <Trash2 /> Löschen mit Radix-Dialog
                </MenuItem>
                <MenuItem onSelect={() => setNativeOpen(true)}>
                  <Trash2 /> Löschen mit Browser-Dialog
                </MenuItem>
              </MenuContent>
            </DropdownMenu.Root>
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <Button>Hinweis</Button>
              </Tooltip.Trigger>
              <TooltipContent>Antworten kommen von einer KI</TooltipContent>
            </Tooltip.Root>
          </div>
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            {status}
          </p>
        </section>
        <AlertDialog.Root open={radixOpen} onOpenChange={setRadixOpen}>
          <DialogContent
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              menuTrigger.current?.focus();
            }}
          >
            <AlertDialog.Title className="text-lg font-semibold">Chat endgültig löschen?</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              Das lässt sich nicht rückgängig machen.
            </AlertDialog.Description>
            <ul data-testid="dialog-list" className="h-24 overflow-y-auto rounded-md border border-border p-2">
              {Array.from({ length: 20 }, (_, index) => (
                <li key={index}>Nachricht {index + 1}</li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline">Abbrechen</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button variant="destructive" onClick={() => setStatus("Chat gelöscht")}>
                  Endgültig löschen
                </Button>
              </AlertDialog.Action>
            </div>
          </DialogContent>
        </AlertDialog.Root>
        <NativeDialog
          open={nativeOpen}
          onClose={() => {
            setNativeOpen(false);
            menuTrigger.current?.focus();
          }}
          aria-labelledby="native-title"
        >
          <h2 id="native-title" className="text-lg font-semibold">
            Chat endgültig löschen?
          </h2>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setNativeOpen(false)}>
              Abbrechen
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setStatus("Chat gelöscht");
                setNativeOpen(false);
              }}
            >
              Endgültig löschen
            </Button>
          </div>
        </NativeDialog>
      </Tooltip.Provider>
    </OverlayProvider>
  );
}
