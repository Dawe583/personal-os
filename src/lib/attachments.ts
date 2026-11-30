import { clear, createStore, del, get, keys, set } from "idb-keyval";

/**
 * Attachments object-store: binary payloads (receipt photos, PDFs) kept out of
 * the main workspace JSON so snapshots and backups stay small. Keyed by a
 * generated `blobKey`; data never leaves the device.
 */

const store = createStore("personal-os-attachments", "attachments");
const newKey = () => crypto.randomUUID();

export async function putAttachment(blob: Blob): Promise<string> {
  const key = newKey();
  await set(key, blob, store);
  return key;
}

export async function getAttachment(key: string): Promise<Blob | undefined> {
  return await get<Blob>(key, store);
}

export async function removeAttachment(key: string): Promise<void> {
  await del(key, store);
}

export async function attachmentKeys(): Promise<string[]> {
  return (await keys(store)) as string[];
}

export async function clearAttachments(): Promise<void> {
  await clear(store);
}

/** A stored scan as the workspace remembers it: the key, the mime type and the name. */
export interface AttachmentRef {
  blobKey: string;
  mime: string;
  name: string;
}

/**
 * Opens a stored attachment. Only images and PDFs open inline: an HTML or
 * script-bearing file would run under the app's origin and could read the
 * workspace. Anything else is downloaded. Returns false when the blob is not on
 * this device (a restored backup, cleared storage) so the caller can say so.
 */
export async function openAttachment(file: AttachmentRef): Promise<boolean> {
  const blob = await getAttachment(file.blobKey);
  if (!blob) return false;
  const url = URL.createObjectURL(new Blob([blob], { type: file.mime }));
  if (file.mime.startsWith("image/") || file.mime === "application/pdf") {
    window.open(url, "_blank", "noopener");
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_EDGE = 1600;

const loadImage = async (file: Blob): Promise<ImageBitmap> =>
  await createImageBitmap(file, { imageOrientation: "from-image" });

const toBlob = (canvas: OffscreenCanvas, quality: number): Promise<Blob | null> =>
  canvas.convertToBlob({ type: "image/webp", quality });

/**
 * Compress a receipt image to WebP under MAX_RECEIPT_BYTES; PDFs pass through
 * unchanged. Anything else (HTML etc.) is refused — only images and PDFs are
 * safe to preview from this origin. Throws when the result exceeds the cap.
 */
export async function compressReceipt(file: File): Promise<{ blob: Blob; mime: string; name: string }> {
  const name = file.name || `receipt-${Date.now()}`;
  if (!file.type.startsWith("image/")) {
    if (file.type !== "application/pdf") throw new Error("unsupported receipt type");
    if (file.size > MAX_RECEIPT_BYTES) throw new Error("receipt too large");
    return { blob: file, mime: file.type, name };
  }
  const image = await loadImage(file);
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.82, 0.6, 0.4]) {
    const blob = await toBlob(canvas, quality);
    if (blob && blob.size <= MAX_RECEIPT_BYTES) {
      return { blob, mime: "image/webp", name: name.replace(/\.[a-zA-Z0-9]+$/, "") + ".webp" };
    }
  }
  throw new Error("receipt too large");
}
