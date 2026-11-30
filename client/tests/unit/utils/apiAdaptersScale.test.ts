import { describe, expect, it } from "vitest";
import type { ApiPost, ApiPublicFile } from "../../../src/types/models";
import { adaptPost, adaptPublicFile } from "../../../src/utils/apiAdapters";

describe("API adapters with large mocked datasets", () => {
    it("adapts a large collection of posts without losing titles or content", () => {
        const posts: ApiPost[] = Array.from({ length: 2000 }, (_, index) => ({
            id: `post-${index}`,
            editionId: `edition-${index % 5}`,
            name: `Fallback ${index}`,
            contentJson: JSON.stringify({
                title_pl: `Mock title ${index}`,
                body_pl: `Body ${index}`,
            }),
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            isVisible: index % 2 === 0,
            version: 1,
        }));

        const adapted = posts.map(adaptPost);
        expect(adapted).toHaveLength(2000);
        expect(adapted[1999]).toMatchObject({
            id: "post-1999",
            title: "Mock title 1999",
            markdownBody: "Body 1999",
            isVisible: false,
        });
    });

    it("normalizes paths for many mocked files and preserves optional descriptions", () => {
        const files: ApiPublicFile[] = Array.from({ length: 1500 }, (_, index) => ({
            id: `file-${index}`,
            name: `Mock file ${index}`,
            type: ".png",
            path: `nested/path-${index}.png`,
            description: index % 2 ? `Description ${index}` : null,
            createdAt: "2026-01-01T00:00:00Z",
            version: 1,
        }));

        const adapted = files.map(adaptPublicFile);
        expect(adapted).toHaveLength(1500);
        expect(adapted[1499]).toMatchObject({
            id: "file-1499",
            title: "Mock file 1499",
            filePath: "/api/koala/content/nested/path-1499.png",
            description: "Description 1499",
        });
    });
});
