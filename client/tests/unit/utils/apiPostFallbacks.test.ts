import { describe, expect, it } from "vitest";
import type { ApiPost } from "../../../src/types/models";
import { adaptPost } from "../../../src/utils/apiAdapters";

const mockPost = (content: unknown, name = "Fallback title"): ApiPost => ({
    id: "post-1",
    editionId: "edition-1",
    name,
    contentJson: JSON.stringify(content),
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    isVisible: true,
    version: 1,
});

describe("adaptPost content fallback order", () => {
    it("prefers translated fields when all content representations are present", () => {
        const adapted = adaptPost(
            mockPost({ title_pl: "Polish title", body_pl: "Polish body", content: "Fallback" })
        );

        expect(adapted.title).toBe("Polish title");
        expect(adapted.markdownBody).toBe("Polish body");
    });

    it("uses markdownBody when the translated body is missing or empty", () => {
        const adapted = adaptPost(
            mockPost({ title_pl: "Mock title", body_pl: "", markdownBody: "## Mock" })
        );

        expect(adapted.title).toBe("Mock title");
        expect(adapted.markdownBody).toBe("## Mock");
    });

    it("uses generic content when both localized and Markdown bodies are absent", () => {
        const adapted = adaptPost(mockPost({ content: "Mock generic body" }));

        expect(adapted.markdownBody).toBe("Mock generic body");
    });

    it("falls back to the original API name when a translated title is not a string", () => {
        const adapted = adaptPost(mockPost({ title_pl: 42, body_pl: null }, "API fallback"));

        expect(adapted.title).toBe("API fallback");
        expect(adapted.markdownBody).toBe('{"title_pl":42,"body_pl":null}');
    });
});
