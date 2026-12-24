import { phraseCutter } from "./phrase-cutter";

const TICK_MS = 50;
/** Samples one loudness is measured over, and how many the browser keeps for a late tick. */
const BLOCK = 2_048;
const KEPT = 16_384;

/** The loudness of the newest `count` samples: that of their loudest block. */
function loudness(samples: Float32Array, count: number): number {
  let loudest = 0;

  for (let end = samples.length; end >= BLOCK && end > samples.length - count; end -= BLOCK) {
    const block = samples.subarray(end - BLOCK, end);

    loudest = Math.max(loudest, Math.sqrt(block.reduce((sum, one) => sum + one * one, 0) / BLOCK));
  }

  return loudest;
}

/** One recorder, whose clip is a complete file of its own, in the format the browser prefers. */
function recordClip(stream: MediaStream) {
  const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 });
  const parts: Blob[] = [];
  const clip = new Promise<Blob>((resolve) => {
    recorder.ondataavailable = ({ data }) => parts.push(data);
    recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType }));
  });

  recorder.start();

  return {
    recorder,
    clip,
    stop: () => {
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}

/** Records from the microphone, one clip per phrase, until `stop`, which turns the microphone off
 * at once and hands over what was still being said. A microphone granted after that is not used. */
export function openMicrophone(events: {
  started: () => void;
  /** How loud it is now, 0 to 1. */
  level: (level: number) => void;
  /** A phrase ended: its clip, as soon as the browser has written it. */
  clip: (clip: Promise<Blob>) => void;
  /** The microphone is off, or never came; said once. */
  ended: (why: "stopped" | "refused" | "unavailable") => void;
}) {
  // Made in the tap itself: Safari keeps one made later silent.
  const audio = new AudioContext();
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let open = true;
  let finish = () => {};

  const end = (why: Parameters<typeof events.ended>[0]) => {
    if (!open) return;
    open = false;
    clearInterval(timer);
    finish();
    stream?.getTracks().forEach((track) => track.stop());
    void audio.close();
    events.ended(why);
  };

  const start = async () => {
    const granted = await navigator.mediaDevices.getUserMedia({ audio: true });

    stream = granted;
    if (!open) return granted.getTracks().forEach((track) => track.stop());
    void audio.resume();
    const analyser = new AnalyserNode(audio, { fftSize: KEPT });
    const samples = new Float32Array(KEPT);
    const cutter = phraseCutter(performance.now());
    let current = recordClip(granted);
    let ending: typeof current | null = null;
    let measured = performance.now();

    audio.createMediaStreamSource(granted).connect(analyser);
    finish = () => {
      ending?.stop();
      current.stop();
      if (cutter.spoken()) events.clip(current.clip);
    };
    // Unplugged, say: a track stopped by `end` sends no event.
    granted.getAudioTracks()[0]?.addEventListener("ended", () => end("stopped"));
    timer = setInterval(() => {
      const now = performance.now();

      analyser.getFloatTimeDomainData(samples);
      const level = loudness(samples, ((now - measured) / 1000) * audio.sampleRate);

      measured = now;
      events.level(Math.min(1, Math.sqrt(level / 0.2)));
      const cut = cutter.next(level, now);

      if (!cut) return;
      const last = current;

      // The next clip records before this one stops, so no word falls between the two.
      ending = last;
      current = recordClip(granted);
      current.recorder.onstart = last.stop;
      if (cut === "clip") events.clip(last.clip);
    }, TICK_MS);
    events.started();
  };

  start().catch((error: unknown) =>
    end(
      error instanceof DOMException && error.name === "NotAllowedError" ? "refused" : "unavailable"
    )
  );

  return { stop: () => end("stopped") };
}
