export type MicrophoneFailure = "microphoneDenied" | "microphoneFailed";

/** What to tell the visitor when the browser gives no microphone. */
export const microphoneFailure = (error: unknown): MicrophoneFailure =>
  (error as Error | undefined)?.name === "NotAllowedError"
    ? "microphoneDenied"
    : "microphoneFailed";
