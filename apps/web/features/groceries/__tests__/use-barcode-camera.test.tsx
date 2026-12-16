import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBarcodeCamera } from "@/features/groceries/hooks/use-barcode-camera";

const loadBarcodeReader = vi.fn();

vi.mock("@/features/groceries/lib/barcode-reader", () => ({
  loadBarcodeReader: () => loadBarcodeReader(),
}));

class FakeTrack extends EventTarget {
  stop = vi.fn();
}

class FakeStream {
  track = new FakeTrack();
  getTracks = () => [this.track];
  getVideoTracks = () => [this.track];
}

function Camera({ active }: { active: boolean }) {
  const { videoRef, state } = useBarcodeCamera(active, () => {});

  return (
    <>
      <video ref={videoRef} />
      <p>{state}</p>
    </>
  );
}

const settled = () => act(async () => {});
let stream: FakeStream;
let play: { resolve: () => void };

beforeEach(() => {
  stream = new FakeStream();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) },
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(
    () => new Promise<void>((resolve) => (play = { resolve }))
  );
});

afterEach(() => vi.restoreAllMocks());

describe("useBarcodeCamera", () => {
  it("stops a granted camera when the scanner closes while the reader still loads", async () => {
    loadBarcodeReader.mockReturnValue(new Promise(() => {}));
    const { rerender } = render(<Camera active />);

    await settled();
    rerender(<Camera active={false} />);

    expect(stream.track.stop).toHaveBeenCalled();
  });

  it("treats an unplugged camera as unavailable, also when the video starts playing late", async () => {
    loadBarcodeReader.mockResolvedValue({ detect: vi.fn(async () => []) });
    render(<Camera active />);

    await settled();
    act(() => void stream.track.dispatchEvent(new Event("ended")));
    await act(async () => play.resolve());

    expect(screen.getByText("unavailable")).toBeTruthy();
    expect(stream.track.stop).toHaveBeenCalled();
  });
});
