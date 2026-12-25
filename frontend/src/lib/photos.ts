/** Photo helpers for the admin uploaders. */

/** For file inputs. HEIC is listed by extension because many browsers give it no MIME type. */
export const PHOTO_ACCEPT = "image/*,.heic,.heif";

const HEIC_NAME = /\.(heic|heif)$/i;

// Bytes 4-11 of a HEIC/HEIF file.
const HEIC_HEADER = /^ftyp(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/;

/** Checks the contents too: phones and chat apps sometimes hand over a HEIC named .jpg. */
async function isHeic(f: File) {
  if (/^image\/hei[cf]/.test(f.type) || HEIC_NAME.test(f.name)) return true;
  if (!f.type.startsWith("image/") || f.type === "image/avif") return false;
  return HEIC_HEADER.test(await f.slice(4, 12).text());
}

export const isPhoto = (f: File) => f.type.startsWith("image/") || HEIC_NAME.test(f.name);

/** A problem with the photo itself, as opposed to the upload. Its message is shown to the user. */
export class PhotoError extends Error {}

export const uploadErrorMessage = (err: unknown, fallback: string) => (err instanceof PhotoError ? err.message : fallback);

// One conversion at a time: decoding several large HEICs together can run a phone out of memory.
let queue: Promise<unknown> = Promise.resolve();

/** Most browsers can't display HEIC, so convert it to JPEG before upload. Other files pass through. */
export async function toWebPhoto(file: File): Promise<File> {
  if (!(await isHeic(file))) return file;
  const job = queue.then(async () => {
    try {
      // Loaded on demand: the decoder is large and only needed for HEIC.
      const { heicTo } = await import("heic-to");
      const blob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.9 });
      return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
    } catch {
      throw new PhotoError(`Couldn't convert ${file.name}. Try saving it as JPEG first.`);
    }
  });
  queue = job.catch(() => {});
  return job;
}

/** Real pixel size of a local image file (empty if the browser can't read it). */
export function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({});
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

/** Portrait and square photos need a landscape crop before they work as a cover. */
export async function needsCoverCrop(file: File) {
  const { width, height } = await imageSize(file);
  return !!width && !!height && height >= width;
}
