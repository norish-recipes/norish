import type { BarcodeFormat } from "barcode-detector/ponyfill";
import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";

// The build serves the wasm from this instance, under its base path; never from a CDN.
const WASM_URL = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;

/** The ZXing reader, its wasm fetched from this instance on the first frame it reads. */
export function zxingReader(formats: BarcodeFormat[]) {
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? WASM_URL : prefix + path,
    },
  });

  return new BarcodeDetector({ formats });
}
