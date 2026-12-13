import assert from "node:assert/strict";
import test from "node:test";
import { providerEdit } from "../src/api/providerEdit.ts";

const provider = { base_url: "https://example.org/api", api_key_masked: "••••1234" };

test("editing a path keeps the saved key out of the PATCH payload", () => {
  const { payload } = providerEdit(provider, " https://example.org/v1/ ", "", false);
  assert.deepEqual(payload, { base_url: "https://example.org/v1" });
});

test("a new origin requires confirmation or a replacement key", () => {
  const url = "http://localhost:11434/v1";
  assert.equal(providerEdit(provider, url, "", false).payload, null);
  assert.deepEqual(providerEdit(provider, url, "", true).payload, { base_url: url });
  assert.deepEqual(providerEdit(provider, url, " new ", false).payload, {
    base_url: url, api_key: "new",
  });
  assert.deepEqual(providerEdit({base_url: provider.base_url}, url, "", false).payload, {base_url: url});
});

test("invalid addresses cannot be saved", () => {
  for (const url of ["", "ftp://example.org", "https://a:b@example.org", "http://", "https://a/?key=x", "https://a/#fragment"]) {
    assert.equal(providerEdit(provider, url, "", true).payload, null);
  }
});
