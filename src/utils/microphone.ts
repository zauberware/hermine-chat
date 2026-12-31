let told = false;
/** The browser has no microphone for a page without HTTPS. Only Chromium says whether the page forbids it. */
export const pageAllowsMicrophone = () => {
  if (!navigator.mediaDevices) return false;
  const { featurePolicy } = document as {
    featurePolicy?: { allowsFeature: (name: string) => boolean };
  };
  if (!featurePolicy || featurePolicy.allowsFeature("microphone")) return true;
  if (!told) {
    console.warn(
      "HermineChat: this page forbids the microphone, so visitors can neither dictate nor call. " +
        "Its Permissions-Policy has to allow microphone=(self), and an iframe around it needs allow=\"microphone\".",
    );
  }
  told = true;
  return false;
};

export type MicrophoneFailure = "microphoneDenied" | "microphoneFailed";

/** What to tell the visitor when the browser gives no microphone. */
export const microphoneFailure = (error: unknown): MicrophoneFailure =>
  (error as Error | undefined)?.name === "NotAllowedError"
    ? "microphoneDenied"
    : "microphoneFailed";
