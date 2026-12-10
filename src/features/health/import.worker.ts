import type { ColumnMap } from "@/lib/types";
import { HealthImportError, type HealthImportSource } from "./import";
import { readAppleHealthFile } from "./apple-health-file";
import { readCsvHealthFile } from "./csv-import";
import { readHuaweiHealthFile } from "./huawei-health";

self.onmessage = async ({ data }: MessageEvent<{ file: File; today: string; source: HealthImportSource; mapping?: ColumnMap; saved?: Record<string, ColumnMap> }>) => {
  try {
    if (data.source === "csv") {
      const outcome = await readCsvHealthFile(data.file, data.today, {
        mapping: data.mapping,
        saved: data.saved,
        progress: (progress) => self.postMessage({ progress }),
      });
      if ("needsMapping" in outcome) self.postMessage({ needsMapping: outcome.needsMapping });
      else self.postMessage({ result: outcome.result, signature: outcome.signature });
      return;
    }
    const result = data.source === "huawei"
      ? await readHuaweiHealthFile(data.file, data.today)
      : await readAppleHealthFile(data.file, data.today, (progress) => self.postMessage({ progress }));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof HealthImportError ? error.code : "format" });
  }
};
