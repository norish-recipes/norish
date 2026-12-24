import { canvasToJpeg } from "@/lib/canvas-jpeg";

/** The longest side sent: at 1024 px the sizes on small labels were lost. */
const EDGE_PX = 1568;

/** `source` as a small JPEG; what it shows is taken before this first waits. */
async function asJpeg(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, EDGE_PX / Math.max(width, height));
  const canvas = document.createElement("canvas");

  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const paper = canvas.getContext("2d");

  if (paper) {
    // A JPEG has no clear parts: they would come out black.
    paper.fillStyle = "white";
    paper.fillRect(0, 0, canvas.width, canvas.height);
    paper.drawImage(source, 0, 0, canvas.width, canvas.height);
  }

  const photo = await canvasToJpeg(canvas);

  if (!photo) throw new Error("No photo came of the canvas");

  return photo;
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
