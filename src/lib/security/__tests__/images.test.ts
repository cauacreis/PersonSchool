import { describe, expect, it } from "vitest";
import { isSafeImageUrl, normalizeSafeImageUrl } from "../images";

describe("question image URL validation", () => {
  it("accepts https URLs and safe raster data URIs", () => {
    expect(isSafeImageUrl("https://upload.wikimedia.org/test.png")).toBe(true);
    expect(isSafeImageUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
  });

  it("rejects javascript, http, and svg data URIs", () => {
    expect(isSafeImageUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeImageUrl("http://example.com/img.png")).toBe(false);
    expect(isSafeImageUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(normalizeSafeImageUrl("javascript:alert(1)")).toBeNull();
  });
});
