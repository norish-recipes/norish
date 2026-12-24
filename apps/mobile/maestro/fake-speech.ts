// The recogniser in a build made with NORISH_FAKE_SPEECH=1: it hears what a flow posts to `/say` on
// the runner's control port. French has no dictation files here.
const CONTROL_URL = "http://localhost:3997";
const POLL_MS = 200;
const LOCALES = ["de-DE", "en-GB", "en-US", "es-ES", "fr-FR", "it-IT", "ja-JP", "nl-NL"];

const listeners = new Map<string, Set<(event: unknown) => void>>();
const emit = (name: string, event: unknown = null) =>
  [...(listeners.get(name) ?? [])].forEach((listener) => listener(event));
let listening = false;

async function hear() {
  if (!listening) return;
  const said: Array<{ text: string; final: boolean }> = await fetch(`${CONTROL_URL}/said`)
    .then((response) => response.json())
    .catch(() => []);

  for (const { text, final } of said)
    emit("result", {
      isFinal: final,
      results: [{ transcript: text, confidence: 1, segments: [] }],
    });
  emit("volumechange", { value: said.length > 0 ? 8 : 3 });
  setTimeout(() => void hear(), POLL_MS);
}

const end = () => {
  listening = false;
  setTimeout(() => emit("end"), 0);
};

export const ExpoSpeechRecognitionModule = {
  addListener(name: string, listener: (event: unknown) => void) {
    const set = listeners.get(name) ?? new Set();

    listeners.set(name, set.add(listener));

    return { remove: () => set.delete(listener) };
  },
  start({ lang }: { lang: string }) {
    if (lang.startsWith("fr")) {
      // One timer for both: React Native may swap two that are set at the same moment.
      setTimeout(() => {
        emit("error", { error: "language-not-supported", message: "" });
        emit("end");
      }, 0);

      return;
    }
    listening = true;
    setTimeout(() => {
      emit("start");
      void hear();
    }, 0);
  },
  stop: end,
  abort: end,
  // A flow can give it others at `/speech-locales`.
  getSupportedLocales: async () => ({
    locales: await fetch(`${CONTROL_URL}/speech-locales`)
      .then(async (response) => (await response.json()) ?? LOCALES)
      .catch(() => LOCALES),
  }),
  requestPermissionsAsync: async () => ({ granted: true }),
  getPermissionsAsync: async () => ({ granted: true }),
  getAudioSessionCategoryAndOptionsIOS: () => ({}),
  setCategoryIOS: () => {},
  setAudioSessionActiveIOS: () => {},
};
