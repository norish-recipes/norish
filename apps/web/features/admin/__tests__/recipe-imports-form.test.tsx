/** Recipe imports form: the video block and the AI block's importing switch, saved apart. */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { setConfigs } from "./admin-config-fake";

const saveVideo = vi.fn();
const saveAI = vi.fn();

vi.mock("@norish/shared-react/admin", async () => ({
  useAdminConfig: (await import("./admin-config-fake")).useAdminConfig,
  useVideoConfigMutation: () => saveVideo,
  useAIConfigMutations: () => ({ save: saveAI }),
  useYtDlpVersionQuery: () => ({ version: "2026.12.12", error: null, isLoading: false }),
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const { default: RecipeImportsForm } =
  await import("@/features/admin/components/ai/recipe-imports-form");

const VIDEO = {
  enabled: true,
  maxLengthSeconds: 120,
  maxVideoFileSize: 100 * 1024 * 1024,
  selectThumbnail: true,
};
const AI = { enabled: true, provider: "openai", apiKey: "••••", alwaysUseAI: false };

function show(transcription: object) {
  setConfigs({ video_config: VIDEO, ai_config: AI, transcription_config: transcription });
  render(<RecipeImportsForm />);
}

const saveButton = () => screen.getByRole("button", { name: "save" });
const changeLength = () =>
  fireEvent.change(screen.getByLabelText("maxLength"), { target: { value: "121" } });

beforeEach(() => {
  saveVideo.mockReset().mockResolvedValue({ success: true });
  saveAI.mockReset().mockResolvedValue({ success: true });
});

describe("RecipeImportsForm", () => {
  it("saves a video setting without touching the AI block", async () => {
    show({ provider: "openai", model: "whisper-1" });
    changeLength();
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(saveVideo).toHaveBeenCalledWith({ ...VIDEO, maxLengthSeconds: 121 })
    );
    expect(saveAI).not.toHaveBeenCalled();
  });

  it("saves AI importing while videos lack their transcription, which keeps them unsaved", async () => {
    show({ provider: "disabled" });
    // The section's own note above the form says why.
    expect(screen.queryByText("configureWarning")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "alwaysUseAI" }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(saveAI).toHaveBeenCalledWith({ ...AI, alwaysUseAI: true }));
    expect(saveVideo).not.toHaveBeenCalled();

    changeLength();
    expect(saveButton()).toBeDisabled();
  });
});
