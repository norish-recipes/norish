/** The wasm reader is ready only once its wasm is: a failed fetch is no working scanner. */
import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import { describe, expect, it, vi } from "vitest";

import { zxingReader } from "../lib/zxing-reader";

vi.mock("barcode-detector/ponyfill", () => ({
  prepareZXingModule: vi.fn(),
  BarcodeDetector: vi.fn(),
}));

describe("zxingReader", () => {
  it("loads its wasm before it reads", async () => {
    vi.mocked(prepareZXingModule).mockResolvedValueOnce(undefined);

    await expect(zxingReader(["ean_13"])).resolves.toBeInstanceOf(BarcodeDetector);
    expect(prepareZXingModule).toHaveBeenCalledWith(
      expect.objectContaining({ fireImmediately: true })
    );
  });

  it("fails where its wasm can't be fetched", async () => {
    vi.mocked(prepareZXingModule).mockRejectedValueOnce(new Error("404"));

    await expect(zxingReader(["ean_13"])).rejects.toThrow("404");
  });
});
