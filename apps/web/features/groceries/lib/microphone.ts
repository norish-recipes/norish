import { phraseCutter } from "./phrase-cutter";

const TICK_MS = 50;
/** Samples one loudness is measured over: about 40 ms, a syllable's length. */
const BLOCK = 2_048;
/** Samples the browser keeps, a third of a second: a late tick still measures all since the last. */
const HISTORY = 16_384;
/** Speech is as clear to a transcriber at this rate as at more, and a long clip stays small. */
const BITS_PER_SECOND = 64_000;
/** The loudness (RMS) of a voice close by, at which the bars are full. */
const FULL_LEVEL = 0.2;
/** The audio graph reads silence until it runs, which is not the room's; past this it is. */
const WARM_UP_MS = 1_000;
/** How long a recorder may take to start over the last one, and to write its clip once stopped. */
const START_MS = 500;
const WRITE_MS = 2_000;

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
  const recorder = new MediaRecorder(stream, { audioBitsPerSecond: BITS_PER_SECOND });
  const parts: Blob[] = [];
  let written = () => {};
  const clip = new Promise<Blob>((resolve) => {
    written = () => resolve(new Blob(parts, { type: recorder.mimeType }));
  });

  recorder.ondataavailable = ({ data }) => parts.push(data);
  recorder.onstop = written;

  recorder.start();

  return {
    recorder,
    clip,
    stop: () => {
      if (recorder.state === "inactive") return;
      recorder.stop();
      // One that never ran may never say it stopped, and the next clip waits for this one.
      setTimeout(written, WRITE_MS);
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
    const analyser = new AnalyserNode(audio, { fftSize: HISTORY });
    const samples = new Float32Array(HISTORY);
    const opened = performance.now();
    const cutter = phraseCutter(opened);
    let current = recordClip(granted);
    let ending: typeof current | null = null;
    let measured = opened;

    /** The next clip records before the last one stops, so no word falls between the two. */
    const recordNext = () => {
      const last = current;
      // Where two can't record at once, as Safari may refuse, the last one ends first.
      const inTurn = () => {
        last.stop();
        try {
          current = recordClip(granted);
        } catch {
          current = last;
          end("unavailable");
        }
      };

      ending = last;
      try {
        current = recordClip(granted);
      } catch {
        return inTurn();
      }
      const { recorder, stop } = current;
      const late = setTimeout(() => {
        recorder.onstart = null;
        stop();
        if (open) inTurn();
      }, START_MS);

      recorder.onstart = () => {
        clearTimeout(late);
        last.stop();
      };
    };

    audio.createMediaStreamSource(granted).connect(analyser);
    finish = () => {
      ending?.stop();
      current.stop();
      if (cutter.spoken() && current !== ending) events.clip(current.clip);
    };
    // Unplugged, say: a track stopped by `end` sends no event.
    granted.getAudioTracks()[0]?.addEventListener("ended", () => end("stopped"));
    timer = setInterval(() => {
      const now = performance.now();

      analyser.getFloatTimeDomainData(samples);
      const level = loudness(samples, ((now - measured) / 1000) * audio.sampleRate);

      measured = now;
      events.level(Math.min(1, Math.sqrt(level / FULL_LEVEL)));
      if (now - opened < WARM_UP_MS && samples[HISTORY - 2 * BLOCK] === 0) return;
      const cut = cutter.next(level, now);

      if (cut === "clip") events.clip(current.clip);
      if (cut) recordNext();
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
