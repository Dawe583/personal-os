"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { compressReceipt, putAttachment } from "@/lib/attachments";
import type { Expense, ExpenseReceipt } from "@/lib/expenses";
import { useToday } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { scanReceipt } from "@/lib/ocr";
import { RECEIPT_REVIEW_LIMIT } from "@/lib/receipt-parse";

/** OCR source text lives only in this dialog draft, never in the expense. */
export type ExpenseDraft = Partial<Expense> & { receiptText?: string };

export async function fileToReceipt(file: File): Promise<ExpenseReceipt> {
  const { blob, mime, name } = await compressReceipt(file);
  return { blobKey: await putAttachment(blob), mime, name };
}

/**
 * Receipt in → expense prefill out. Attaches the file, then scans it fully
 * on-device (OCR for photos, text-layer or OCR for PDFs) and returns whatever
 * the parser could read for the user to confirm in the expense dialog.
 */
export function useReceiptScan() {
  const t = useT();
  const today = useToday();
  /** 0–1 while the OCR pass runs, `null` otherwise. */
  const [progress, setProgress] = useState<number | null>(null);

  const scan = useCallback(async (file: File): Promise<ExpenseDraft | undefined> => {
    let receipt: ExpenseReceipt;
    try {
      receipt = await fileToReceipt(file);
    } catch {
      toast.error(t("exp.receipt.tooLarge"));
      return undefined;
    }
    try {
      setProgress(0);
      const { fields, text } = await scanReceipt(file, today, setProgress);
      if (fields.totalMinor !== undefined || fields.date || fields.vendorIco || fields.vendor) toast.success(t("exp.ocr.found"));
      else toast(t("exp.ocr.empty"));
      return { receipt, receiptText: text.length <= RECEIPT_REVIEW_LIMIT ? text : undefined, ...fields };
    } catch {
      toast(t("exp.ocr.empty"));
      return { receipt };
    } finally {
      setProgress(null);
    }
  }, [today, t]);

  return { scan, progress };
}
