let configuration: Promise<boolean> | undefined;

export function isAssistantConfigured(): Promise<boolean> {
  if (!configuration) {
    configuration = fetch("/api/assistant", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("configuration_unavailable");
        const data = await res.json() as { configured?: boolean };
        return data.configured === true;
      })
      .catch(() => {
        configuration = undefined;
        return false;
      });
  }
  return configuration;
}
