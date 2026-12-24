/**
 * Transcription form: a block with its own save, set with AI and video imports off, reusing the AI
 * provider's key only for the same provider.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { setConfigs } from "./admin-config-fake";

const save = vi.fn();
const listModels = vi.fn();

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
  useTranscriptionConfigMutation: () => save,
  useConfigSecret: () => () => Promise.resolve(null),
  useAvailableTranscriptionModelsQuery: (query: unknown) => {
    listModels(query);

    return { models: [], refusal: null, isLoading: false };
  },
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const { default: TranscriptionForm } =
  await import("@/features/admin/components/ai/transcription-form");

function show(aiProvider: string) {
  setConfigs({
    transcription_config: { provider: "groq", model: "whisper-large-v3" },
    ai_config: { enabled: false, provider: aiProvider, apiKey: "••••" },
  });
  render(<TranscriptionForm />);
}

const typeKey = () =>
  fireEvent.change(screen.getByLabelText("transcriptionApiKey"), { target: { value: "key" } });

beforeEach(() => {
  save.mockReset().mockResolvedValue({ success: true });
});

describe("TranscriptionForm", () => {
  it("asks another provider for its own key, and saves it", async () => {
    show("openai");
    expect(screen.getByText("ownKey")).toBeInTheDocument();
    typeKey();
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        provider: "groq",
        model: "whisper-large-v3",
        apiKey: "key",
      })
    );
  });

  it("says the AI provider's own provider uses that key, until another is asked for", async () => {
    show("groq");
    expect(screen.getByText("sharedKey")).toBeInTheDocument();
    expect(screen.queryByLabelText("transcriptionApiKey")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "useAnotherKey" }));
    typeKey();
    fireEvent.click(screen.getByRole("button", { name: "save" }));

    await waitFor(() => expect(save).toHaveBeenCalled());
  });

  it("says a generic endpoint on the AI provider's own provider uses that key and endpoint", () => {
    setConfigs({
      transcription_config: { provider: "generic-openai", model: "whisper-1" },
      ai_config: { provider: "generic-openai", apiKey: "••••", endpoint: "http://a:1" },
    });
    render(<TranscriptionForm />);

    expect(screen.getByText("sharedKey")).toBeInTheDocument();
    expect(screen.getByText("sharedEndpoint")).toBeInTheDocument();
  });

  it.each([
    ["the AI provider's address", { provider: "ollama", endpoint: "http://a:1" }, "http://a:1"],
    ["none, where Ollama has its default", { provider: "openai" }, undefined],
  ])("asks for the models at %s", (_, ai_config, endpoint) => {
    setConfigs({ transcription_config: { provider: "ollama" }, ai_config });
    render(<TranscriptionForm />);

    expect(listModels).toHaveBeenLastCalledWith({ provider: "ollama", endpoint });
  });

  it("says what turning transcription off does while videos are on, and still saves it", () => {
    setConfigs({
      transcription_config: { provider: "groq" },
      ai_config: { enabled: true },
      video_config: { enabled: true },
    });
    render(<TranscriptionForm />);

    expect(screen.getByText("videosNeedTranscription")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("transcriptionApiKey"), { target: { value: "key" } });
    expect(screen.getByRole("button", { name: "save" })).toBeEnabled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("warns about videos only while imports are on: AI %s", (enabled, warnings) => {
    setConfigs({
      transcription_config: { provider: "disabled" },
      ai_config: { enabled, provider: "openai", apiKey: "••••" },
      video_config: { enabled: true },
    });
    render(<TranscriptionForm />);

    expect(screen.queryAllByText("videosNeedTranscription")).toHaveLength(warnings);
  });
});
