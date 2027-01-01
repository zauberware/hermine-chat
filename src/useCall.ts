import { useLayoutEffect, useRef, useState } from "react";
import { Busy } from "./api";
import { connectCall, failureOf, prepareCall } from "./api/voice";
import type { Server } from "./useMessages";
import { captureMessage, reported } from "./utils/errorReporting";
import {
  microphoneFailure,
  pageAllowsMicrophone,
  type MicrophoneFailure,
} from "./utils/microphone";

/** From the microphone until the visitor can speak. Browsers can take very long to give up. */
const GIVE_UP_MS = 45_000;
/** For the ways through the network. The most useful ones are found at once. */
const GATHERING_MS = 2000;

export const canCall = () =>
  typeof RTCPeerConnection !== "undefined" && pageAllowsMicrophone();

type State =
  | "microphoneWaiting"
  | "callConnecting"
  | "callInterrupted"
  | "listening"
  | "callThinking"
  | "callSpeaking";

type Result =
  | MicrophoneFailure
  | "callBusy"
  | "callEnded"
  | "callEndedIdle"
  | "callEndedLimit"
  | "callFailed"
  | "callLost"
  | "callRefused"
  | "microphoneLost"
  | "tooManyRequests";

/** The server also knows `idle` and `listening`. */
const TURNS: Record<string, State> = {
  thinking: "callThinking",
  speaking: "callSpeaking",
};
const ENDS: Record<string, Result> = {
  idle: "callEndedIdle",
  max_duration: "callEndedLimit",
  cost_cap: "callEndedLimit",
};

/** What the server says during a call. Anything else must not become an error in the customer's page. */
const readEvent = (data: string): { type?: string; state?: string; reason?: string } => {
  try {
    return JSON.parse(data) ?? {};
  } catch {
    return {};
  }
};

/** The server wants an offer that already names all ways to the browser. */
const gathered = (peer: RTCPeerConnection) =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (peer.iceGatheringState === "complete") resolve();
    };
    peer.onicegatheringstatechange = check;
    check();
    setTimeout(resolve, GATHERING_MS);
  });

/** A call with the assistant. The sound goes between the browser and the voice server. */
export function useCall(
  server: Server,
  /** Not for a call that never came about. Also when the chat is closed. */
  onOver: () => void,
) {
  /** Set from the click until the call is over. */
  const [state, setState] = useState<State>();
  /** Why the last call is over. */
  const [result, setResult] = useState<Result>();
  const [microphone, setMicrophone] = useState<MediaStream>();
  const [muted, setMuted] = useState(false);
  const attempt = useRef<AbortController>(undefined);

  /** Ends the call, whatever it is at. The microphone must not stay on. */
  const end = (next?: Result) => {
    attempt.current?.abort();
    setState(undefined);
    setMicrophone(undefined);
    setMuted(false);
    setResult(next);
  };
  // When the chat is closed, too.
  useLayoutEffect(() => () => end(), []);

  const start = async () => {
    end();
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    const finish = (next: Result) => {
      if (!signal.aborted) end(next);
    };
    /** For what nobody has decided. Without details, they can point to the visitor. */
    const fail = (next: Result, report: string) => {
      if (!signal.aborted) captureMessage(`Voice call: ${report}`);
      finish(next);
    };
    /** What still arrives from a call that is over does not count. */
    const become = (next: State) => {
      if (!signal.aborted) setState(next);
    };

    setState("microphoneWaiting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      return finish(microphoneFailure(error));
    }
    const release = () => stream.getTracks().forEach((track) => track.stop());
    // The chat can be closed while the browser asks the visitor.
    if (signal.aborted) return release();
    signal.addEventListener("abort", release);
    // Unplugged, or not allowed any more. A stop of our own does not count.
    stream.getTracks().forEach((track) => {
      track.onended = () => fail("microphoneLost", "microphone lost");
    });
    setMicrophone(stream);
    setState("callConnecting");

    const timer = setTimeout(
      () => fail("callFailed", "no connection in time"),
      GIVE_UP_MS,
    );
    try {
      const { id, ice_servers } = await prepareCall(...server, signal);
      const peer = new RTCPeerConnection({ iceServers: ice_servers });
      /** Whose turn it is, also during an interruption. */
      let turn: State = "listening";
      let channel: RTCDataChannel;
      const listenTo = (next: RTCDataChannel) => {
        channel = next;
        channel.onmessage = ({ data }) => {
          const { type, state, reason } = readEvent(data);
          if (type === "state") become((turn = TURNS[state!] ?? "listening"));
          else if (type === "session_end") finish(ENDS[reason!] ?? "callEnded");
        };
        // Long before the connection counts as failed.
        next.onclose = () => {
          if (channel === next) fail("callLost", "connection lost");
        };
      };
      listenTo(peer.createDataChannel("control"));
      // The server can use this one or open its own.
      peer.ondatachannel = (event) => listenTo(event.channel);
      const audio = new Audio();
      signal.addEventListener("abort", () => {
        audio.srcObject = null;
        if (channel.readyState === "open") channel.send('{"type":"bye"}');
        peer.close();
      });

      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      peer.ontrack = ({ track }) => {
        audio.srcObject = new MediaStream([track]);
        reported(audio.play()).catch(() => finish("callFailed"));
      };
      let wasConnected = false;
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "connected") {
          clearTimeout(timer);
          signal.addEventListener("abort", onOver);
          wasConnected = true;
          become(turn);
        } else if (peer.connectionState === "disconnected") {
          // Comes back on its own, or fails.
          become("callInterrupted");
        } else if (peer.connectionState === "failed") {
          if (wasConnected) fail("callLost", "connection lost");
          else fail("callFailed", "connection failed");
        }
      };

      await peer.setLocalDescription();
      await gathered(peer);
      signal.throwIfAborted();
      const sdp = await connectCall(id, peer.localDescription!.sdp, ...server, signal);
      await peer.setRemoteDescription({ type: "answer", sdp });
    } catch (error) {
      const next =
        error instanceof Busy
          ? "callBusy"
          : failureOf(error, "callRefused", "callFailed");
      if (next === "callFailed") fail(next, "could not be set up");
      else finish(next);
    }
  };

  return {
    state,
    result,
    microphone,
    muted,
    start,
    toggleMute: () => {
      microphone?.getAudioTracks().forEach((track) => (track.enabled = muted));
      setMuted(!muted);
    },
  };
}
