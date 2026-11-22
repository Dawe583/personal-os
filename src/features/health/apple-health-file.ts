import { Unzip, UnzipInflate } from "fflate";
import { createAppleHealthParser, HealthImportError, MAX_HEALTH_FILE, MAX_HEALTH_XML } from "./apple-health";

/** Only export.xml is inflated; routes, ECGs and personal profile data are never retained. */
export async function readAppleHealthFile(file: File, today: string, progress?: (percent: number) => void) {
  if (file.size > MAX_HEALTH_FILE) throw new HealthImportError("size");
  const zip = /\.zip$/i.test(file.name);
  if (!zip && !/\.xml$/i.test(file.name)) throw new HealthImportError("file");
  const parser = createAppleHealthParser(today);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let expanded = 0, read = 0, found = false, complete = false;
  const decode = (chunk: Uint8Array, final: boolean) => {
    expanded += chunk.length;
    if (expanded > MAX_HEALTH_XML) throw new HealthImportError("size");
    parser.write(decoder.decode(chunk, { stream: !final }));
  };
  let unzipError: unknown;
  const unzip = zip ? new Unzip((entry) => {
    if (!/(^|\/)export\.xml$/i.test(entry.name)) return;
    if (found) throw new HealthImportError("file");
    found = true;
    if ((entry.originalSize ?? 0) > MAX_HEALTH_XML) throw new HealthImportError("size");
    entry.ondata = (error, chunk, final) => {
      if (error) { unzipError = error; return; }
      // fflate catches callback errors internally: retain and rethrow after push.
      try { decode(chunk, final); complete = final; } catch (e) { unzipError = e; }
    };
    entry.start();
  }) : null;
  unzip?.register(UnzipInflate);
  const reader = file.stream().getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      read += value.length;
      if (unzip) unzip.push(value, false);
      else decode(value, false);
      if (unzipError) throw unzipError;
      progress?.(Math.round(read / file.size * 100));
    }
    if (unzip) {
      unzip.push(new Uint8Array(), true);
      if (unzipError) throw unzipError;
      if (!found || !complete) throw new HealthImportError("file");
    } else decode(new Uint8Array(), true);
    return parser.finish();
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof HealthImportError) throw error;
    throw new HealthImportError("xml");
  } finally { reader.releaseLock(); }
}
