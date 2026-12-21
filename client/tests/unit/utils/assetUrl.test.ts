import { expect, it } from "vitest";
import { isValidAssetUrl } from "../../../src/utils/assetUrl";

it("przyjmuje biblioteczne ścieżki względne i zewnętrzne adresy HTTP(S)", () => {
    for (const url of [
        "/api/koala/content/logo.svg",
        "http://localhost:8080/api/koala/content/logo.png",
        "https://example.org/logo.svg",
    ])
        expect(isValidAssetUrl(url)).toBe(true);
    for (const url of [
        "logo.png",
        "javascript:alert(1)",
        "//example.org/logo.png",
        "/api/koala/content/../../../outside",
        "/api/koala/content/a\\b",
        "/api/koala/content/a b",
    ])
        expect(isValidAssetUrl(url)).toBe(false);
});
