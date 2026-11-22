import { HealthImportError } from "./apple-health";
import { readAppleHealthFile } from "./apple-health-file";

self.onmessage = async ({ data }: MessageEvent<{ file: File; today: string }>) => {
  try {
    const result = await readAppleHealthFile(data.file, data.today, (progress) => self.postMessage({ progress }));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof HealthImportError ? error.code : "xml" });
  }
};
