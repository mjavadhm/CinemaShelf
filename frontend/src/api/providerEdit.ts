import type { LLMProvider } from "../types/api";

function parseProviderUrl(value: string) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[?#\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

export function providerEdit(
  provider: Pick<LLMProvider, "base_url" | "api_key_masked">,
  url: string,
  key: string,
  reuseKey: boolean,
) {
  const baseUrl = url.trim().replace(/\/+$/, "");
  const target = parseProviderUrl(baseUrl);
  const newKey = key.trim();
  const needsConsent = Boolean(
    target && provider.api_key_masked && !newKey &&
    target.origin !== parseProviderUrl(provider.base_url)?.origin,
  );
  const payload = target && (!needsConsent || reuseKey)
    ? { base_url: baseUrl, ...(newKey ? { api_key: newKey } : {}) }
    : null;
  return { target, needsConsent, payload };
}
