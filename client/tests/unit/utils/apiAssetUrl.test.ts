import { describe, expect, it } from "vitest";
import { apiUrl, resolveApiAssetUrl } from "../../../src/utils/apiFetcher";

describe("resolveApiAssetUrl", () => {
    it("normalizes leading slashes for many mocked local assets", () => {
        const paths = Array.from({ length: 500 }, (_, index) => `/content/mock-${index}.png`);
        const urls = paths.map(resolveApiAssetUrl);

        expect(urls).toHaveLength(500);
        expect(urls[0]).toBe(`${apiUrl}/content/mock-0.png`);
        expect(urls[499]).toBe(`${apiUrl}/content/mock-499.png`);
        expect(urls.every((url) => !url?.startsWith(`${apiUrl}//`))).toBe(true);
    });

    it("leaves absolute, data and blob URLs unchanged and handles empty paths", () => {
        expect(resolveApiAssetUrl("https://cdn.example.test/a.png")).toBe(
            "https://cdn.example.test/a.png"
        );
        expect(resolveApiAssetUrl("data:image/png;base64,abc")).toBe("data:image/png;base64,abc");
        expect(resolveApiAssetUrl("blob:https://example.test/mock-id")).toBe(
            "blob:https://example.test/mock-id"
        );
        expect(resolveApiAssetUrl(null)).toBe("");
        expect(resolveApiAssetUrl(undefined)).toBe("");
    });
});
