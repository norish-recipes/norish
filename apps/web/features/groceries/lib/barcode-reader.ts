import type { BarcodeDetector, BarcodeFormat } from "barcode-detector/ponyfill";

/** The codes on a pack: EAN-13, EAN-8, UPC-A and UPC-E. */
const PACK_FORMATS: BarcodeFormat[] = ["ean_13", "ean_8", "upc_a", "upc_e"];

export type BarcodeReader = Pick<BarcodeDetector, "detect">;

/** The browser's own BarcodeDetector where it reads every pack format, else the wasm reader, which
 * is loaded now rather than with the page. */
export async function loadBarcodeReader(): Promise<BarcodeReader> {
  const Native = (globalThis as { BarcodeDetector?: typeof BarcodeDetector }).BarcodeDetector;
  const supported = Native ? await Native.getSupportedFormats().catch(() => []) : [];

  if (Native && PACK_FORMATS.every((format) => supported.includes(format))) {
    return new Native({ formats: PACK_FORMATS });
  }
  const { zxingReader } = await import("./zxing-reader");

  return zxingReader(PACK_FORMATS);
}
