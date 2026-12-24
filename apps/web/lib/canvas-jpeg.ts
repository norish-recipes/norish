const QUALITY = 0.85;

/** What a canvas holds as a JPEG, which has no EXIF data; null where the browser makes none. */
export const canvasToJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
