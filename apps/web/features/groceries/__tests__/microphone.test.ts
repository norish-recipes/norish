/** The microphone between a tap and the clips it hands over. */
import { openMicrophone } from "@/features/groceries/lib/microphone";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settled = () => vi.advanceTimersByTimeAsync(0);
/** What happened to the recorders and the microphone, in order. */
let log: string[];
let recorders: FakeRecorder[];
let level: number;
let track: EventTarget & { stop: () => void };
/** What the browser does with the start of a recorder, by its number. */
let starting: (number: number) => "runs" | "slow" | "throws" | "hangs";
let ask: () => Promise<unknown>;

class FakeRecorder {
  state = "inactive";
  mimeType = "audio/webm";
  number = recorders.push(this);
  onstart: (() => void) | null = null;
  onstop: (() => void) | null = null;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  start() {
    const how = starting(this.number);

    if (how === "throws") throw new DOMException("One at a time", "NotSupportedError");
    this.state = "recording";
    log.push(`start ${this.number}`);
    if (how !== "hangs") setTimeout(() => this.onstart?.(), how === "slow" ? 700 : 10);
  }
  stop() {
    this.state = "inactive";
    log.push(`stop ${this.number}`);
    setTimeout(() => {
      this.ondataavailable?.({ data: new Blob([`clip ${this.number}`]) });
      this.onstop?.();
    }, 0);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  log = [];
  recorders = [];
  level = 0;
  starting = () => "runs";
  track = Object.assign(new EventTarget(), { stop: () => void log.push("microphone off") });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };

  ask = async () => stream;
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal(
    "AudioContext",
    class {
      sampleRate = 48_000;
      resume = async () => {};
      close = async () => {};
      createMediaStreamSource = () => ({ connect: () => {} });
    }
  );
  vi.stubGlobal(
    "AnalyserNode",
    class {
      getFloatTimeDomainData = (samples: Float32Array) => samples.fill(level);
    }
  );
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: () => ask() },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open() {
  const clips: Array<Promise<Blob>> = [];
  const ended = vi.fn();
  const microphone = openMicrophone({
    started: () => log.push("started"),
    level: () => {},
    clip: (clip) => void clips.push(clip),
    ended,
  });

  return {
    ended,
    stop: microphone.stop,
    /** Phrases of half a second, each with its pause. */
    phrases: async (count: number) => {
      for (let said = 0; said < count; said++)
        for (const [ms, loudness] of [
          [100, 0.001],
          [500, 0.1],
          [800, 0.001],
        ] as const) {
          level = loudness;
          await vi.advanceTimersByTimeAsync(ms);
        }
    },
    say: async (ms: number, loudness: number) => {
      level = loudness;
      await vi.advanceTimersByTimeAsync(ms);
    },
    texts: async () => {
      await vi.advanceTimersByTimeAsync(20);

      return Promise.all(clips.map(async (clip) => (await clip).text()));
    },
  };
}

describe("openMicrophone", () => {
  it("records the next clip before it ends the last, so none of the talk falls between", async () => {
    const talk = open();

    await talk.say(100, 0.001);
    await talk.say(500, 0.1);
    await talk.say(800, 0.001);
    await talk.say(500, 0.1);
    talk.stop();

    expect(log).toEqual(["start 1", "started", "start 2", "stop 1", "stop 2", "microphone off"]);
    expect(await talk.texts()).toEqual(["clip 1", "clip 2"]);
  });

  it("ends both clips where it stops as the next one starts", async () => {
    const talk = open();

    await talk.say(100, 0.001);
    await talk.say(500, 0.1);
    for (level = 0; recorders.length < 2;) await vi.advanceTimersByTimeAsync(1);
    talk.stop();

    expect(log.slice(-3)).toEqual(["stop 1", "stop 2", "microphone off"]);
    expect(await talk.texts()).toEqual(["clip 1"]);
  });

  it("ends the last clip first where two recorders can't run at once", async () => {
    starting = (number) => (number % 2 === 0 ? "throws" : "runs");
    const talk = open();

    await talk.phrases(3);
    talk.stop();
    expect(log.slice(0, 5)).toEqual(["start 1", "started", "stop 1", "start 3", "stop 3"]);
    expect(await talk.texts()).toEqual(["clip 1", "clip 3", "clip 5"]);
    expect(talk.ended).toHaveBeenCalledExactlyOnceWith("stopped");
  });

  it("records on until a recorder slow to start runs, so nothing said meanwhile is lost", async () => {
    starting = () => "slow";
    const talk = open();

    await talk.say(800, 0.001);
    await talk.phrases(1);
    expect(log).toEqual(["start 1", "started", "start 2"]);
    await talk.say(500, 0.1);
    expect(log).not.toContain("stop 1");
    await talk.say(300, 0.1);
    expect(log.slice(3)).toEqual(["stop 1"]);
    talk.stop();
    expect(await talk.texts()).toEqual(["clip 1", "clip 2"]);
  });

  it("hands over nothing of a recorder that had not started at a stop", async () => {
    starting = (number) => (number === 1 ? "runs" : "slow");
    const talk = open();

    await talk.phrases(1);
    await talk.say(300, 0.1);
    talk.stop();
    expect(log.slice(2)).toEqual(["start 2", "stop 1", "stop 2", "microphone off"]);
    expect(await talk.texts()).toEqual(["clip 1"]);
  });

  it("hands over a silent clip in which talk began before the next one ran", async () => {
    starting = (number) => (number === 1 ? "runs" : "slow");
    const talk = open();

    await talk.say(5_100, 0.001);
    expect(log.at(-1)).toBe("start 2");
    await talk.say(400, 0.1);
    await talk.say(600, 0.001);
    talk.stop();
    expect(await talk.texts()).toEqual(["clip 1"]);
  });

  it("ends a clip before the server's limit where the next recorder never runs", async () => {
    starting = (number) => (number === 2 ? "hangs" : "runs");
    const talk = open();

    await talk.phrases(21);
    expect(log.slice(0, 6)).toEqual([
      "start 1",
      "started",
      "start 2",
      "stop 2",
      "stop 1",
      "start 3",
    ]);
    await talk.phrases(1);
    talk.stop();
    expect((await talk.texts()).slice(0, 2)).toEqual(["clip 1", "clip 3"]);
  });

  it("hands over what was said, once, and says so where no recorder starts any more", async () => {
    starting = (number) => (number === 1 ? "runs" : "throws");
    const talk = open();

    await talk.phrases(2);
    expect(talk.ended).toHaveBeenCalledExactlyOnceWith("unavailable");
    expect(log.at(-1)).toBe("microphone off");
    expect(await talk.texts()).toEqual(["clip 1"]);
  });

  it("takes no silence from before the sound runs for the room's", async () => {
    const talk = open();

    await talk.say(300, 0);
    await talk.say(300, 0.02);
    await talk.say(500, 0.1);
    await talk.say(800, 0.02);
    expect(log.at(-1)).toBe("stop 1");
    talk.stop();
    expect(await talk.texts()).toEqual(["clip 1"]);
  });

  it("hands over nothing where nothing was said", async () => {
    const talk = open();

    await talk.say(12_000, 0);
    talk.stop();
    expect(log.at(-1)).toBe("microphone off");
    expect(await talk.texts()).toEqual([]);
  });

  it("turns off a microphone granted after it was stopped", async () => {
    let grant = () => {};
    const stream = await ask();

    ask = () => new Promise((resolve) => (grant = () => resolve(stream)));
    const talk = open();

    talk.stop();
    grant();
    await settled();
    expect(log).toEqual(["microphone off"]);
    expect(talk.ended).toHaveBeenCalledExactlyOnceWith("stopped");
  });

  it.each([
    ["refused", new DOMException("No", "NotAllowedError")],
    ["unavailable", new DOMException("None", "NotFoundError")],
  ])("says it was %s", async (why, error) => {
    ask = () => Promise.reject(error);
    const talk = open();

    await settled();
    expect(talk.ended).toHaveBeenCalledExactlyOnceWith(why);
  });

  it("hands over what was said before the microphone was unplugged", async () => {
    const talk = open();

    await talk.say(100, 0.001);
    await talk.say(500, 0.1);
    track.dispatchEvent(new Event("ended"));
    expect(talk.ended).toHaveBeenCalledExactlyOnceWith("stopped");
    expect(await talk.texts()).toEqual(["clip 1"]);
  });
});
