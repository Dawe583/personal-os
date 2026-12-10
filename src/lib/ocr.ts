"use client";

import { proposeReceiptFields, type ReceiptParse } from "./receipt-parse";
import type { DayKey } from "./types";

/**
 * On-device receipt scanning. Everything runs in the browser: Tesseract.js
 * from local /ocr assets (worker, wasm core, eng+ces traineddata) and pdf.js
 * for PDF text. No image or text ever leaves the device — this is the OCR
 * half of the "My AI stays local" policy.
 */

export interface ReceiptScan {
  fields: ReceiptParse;
  /** Raw text the parser worked on, kept for a possible "show text" UI. */
  text: string;
}

const OCR_BASE = "/ocr";

async function ocrBlob(blob: Blob, onProgress?: (ratio: number) => void): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["ces", "eng"], undefined, {
    workerPath: `${OCR_BASE}/worker.min.js`,
    corePath: OCR_BASE,
    langPath: OCR_BASE,
    gzip: false,
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(blob);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

async function pdfText(file: Blob): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${OCR_BASE}/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    let text = "";
    for (let p = 1; p <= Math.min(doc.numPages, 3); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      text += content.items.map((i) => ("str" in i ? i.str : "")).join("\n") + "\n";
    }
    return text;
  } finally {
    await task.destroy();
  }
}

async function pdfFirstPage(file: Blob): Promise<Blob> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${OCR_BASE}/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 2.5 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("pdf render failed"))), "image/png"));
  } finally {
    await task.destroy();
  }
}

/**
 * Scan a receipt photo or PDF on-device and pre-fill what the parser can find.
 * PDFs go through their embedded text first (exact, fast); scanned PDFs fall
 * back to rasterizing the first page through the same OCR path as photos.
 */
export async function scanReceipt(file: Blob & { type: string }, today: DayKey, onProgress?: (ratio: number) => void): Promise<ReceiptScan> {
  let text = "";
  if (file.type === "application/pdf") {
    text = await pdfText(file);
    if (text.trim().length < 12) {
      onProgress?.(0);
      text = await ocrBlob(await pdfFirstPage(file), onProgress);
    }
  } else {
    text = await ocrBlob(file, onProgress);
  }
  return { fields: proposeReceiptFields(text, today), text };
}
