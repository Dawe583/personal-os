/** Per-device cloud access token for voice rewrites; saved from Settings → Můj styl. */
export const VOICE_CLOUD_KEY = "personal-os:voice-cloud-token:v1";

export function readVoiceCloudToken(): string {
  try { return localStorage.getItem(VOICE_CLOUD_KEY) ?? ""; } catch { return ""; }
}

export function writeVoiceCloudToken(value: string) {
  try {
    if (value.trim()) localStorage.setItem(VOICE_CLOUD_KEY, value.trim());
    else localStorage.removeItem(VOICE_CLOUD_KEY);
  } catch { /* private mode */ }
}
