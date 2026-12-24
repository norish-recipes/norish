/** The longest side and JPEG quality sent: at 1024 px the sizes on small labels were lost. */
const EDGE_PX = 1568;
const QUALITY = 0.85;

/** `source` as a small JPEG without its EXIF data; what it shows is taken before this returns. */
function asJpeg(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, EDGE_PX / Math.max(width, height));
  const canvas = document.createElement("canvas");

  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No photo came of the canvas"))),
      "image/jpeg",
      QUALITY
    )
  );
}

/** The frame a camera's video shows now. */
export const framePhoto = (video: HTMLVideoElement) =>
  asJpeg(video, video.videoWidth, video.videoHeight);

/** A picked file, turned the way up its EXIF data says; rejects where the browser can't open it. */
export async function pickedPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);

  try {
    const image = new Image();

    image.src = url;
    await image.decode();

    return await asJpeg(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}
