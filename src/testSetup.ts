// jsdom knows the element, but not how to open it.
if (typeof HTMLDialogElement !== "undefined") {
  let before: Element | null;
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      before = document.activeElement;
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
      // The browser gives the focus back.
      (before as HTMLElement | null)?.focus();
    },
  });
}

// jsdom has no layout.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
/** A mouse, a wide screen, and a visitor who wants less motion: jsdom has no Web Audio. */
globalThis.matchMedia = () =>
  Object.assign(new EventTarget(), { matches: true }) as unknown as MediaQueryList;
