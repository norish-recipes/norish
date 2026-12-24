/**
 * Video processing form: transcription is a block of its own, set with video imports off, and it
 * reuses the AI key only for the same provider.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { setConfigs } from "./admin-config-fake";

const saveVideo = vi.fn();
const saveTranscription = vi.fn();

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
  useVideoConfigMutation: () => saveVideo,
  useTranscriptionConfigMutation: () => saveTranscription,
  useConfigSecret: () => () => Promise.resolve(null),
  useAvailableTranscriptionModelsQuery: () => ({ models: [], refusal: null, isLoading: false }),
  useYtDlpVersionQuery: () => ({ version: "2026.12.12", error: null, isLoading: false }),
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const { default: VideoProcessingForm } =
  await import("@/features/admin/components/ai/video-processing-form");

const VIDEO = {
  enabled: false,
  maxLengthSeconds: 120,
  maxVideoFileSize: 100 * 1024 * 1024,
  selectThumbnail: true,
};

function show(video: Partial<typeof VIDEO>, aiProvider: string) {
  setConfigs({
    video_config: { ...VIDEO, ...video },
    transcription_config: { provider: "groq", model: "whisper-large-v3" },
    ai_config: { enabled: true, provider: aiProvider, apiKey: "••••" },
  });
  render(<VideoProcessingForm />);
}

const save = () => fireEvent.click(screen.getByRole("button", { name: "save" }));

beforeEach(() => {
  saveVideo.mockReset().mockResolvedValue({ success: true });
  saveTranscription.mockReset().mockResolvedValue({ success: true });
});

describe("VideoProcessingForm", () => {
  it("saves a transcription key with video imports off, and leaves the video block alone", async () => {
    show({}, "openai");
    fireEvent.change(screen.getByLabelText("transcriptionApiKey"), { target: { value: "key" } });
    save();

    await waitFor(() =>
      expect(saveTranscription).toHaveBeenCalledWith({
        provider: "groq",
        model: "whisper-large-v3",
        apiKey: "key",
      })
    );
    expect(saveVideo).not.toHaveBeenCalled();
  });

  it("saves a video setting alone", async () => {
    show({ enabled: true }, "groq");
    fireEvent.change(screen.getByLabelText("maxLength"), { target: { value: "121" } });
    save();

    await waitFor(() =>
      expect(saveVideo).toHaveBeenCalledWith({ ...VIDEO, enabled: true, maxLengthSeconds: 121 })
    );
    expect(saveTranscription).not.toHaveBeenCalled();
  });

  it("does not save the video block when the transcription it needs was refused", async () => {
    saveTranscription.mockResolvedValue(null);
    show({ enabled: true }, "groq");
    fireEvent.change(screen.getByLabelText("transcriptionApiKey"), { target: { value: "key" } });
    fireEvent.change(screen.getByLabelText("maxLength"), { target: { value: "121" } });
    save();

    await waitFor(() => expect(saveTranscription).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "save" })).toBeEnabled());
    expect(saveVideo).not.toHaveBeenCalled();
  });

  it.each([
    ["groq", false],
    ["openai", true],
  ])("with an AI key from %s, asks for a key of its own: %s", (aiProvider, asks) => {
    show({ enabled: true }, aiProvider);

    expect(screen.queryByText("configureWarning") !== null).toBe(asks);
    expect(screen.queryByText("transcriptionApiKeyDescription") !== null).toBe(!asks);
  });
});
