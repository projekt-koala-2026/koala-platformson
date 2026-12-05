import { describe, expect, it } from "vitest";
import type { ApiKoalicjant, ApiPost, ApiSponsor, ApiStaticPage } from "../../../src/types/models";
import {
    adaptKoalicjant,
    adaptPost,
    adaptSponsor,
    staticPageMarkdown,
} from "../../../src/utils/apiAdapters";

const staticPage = (contentJson: string): ApiStaticPage => ({
    id: "page-1",
    name: "RULES_PAGE",
    contentJson,
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
});

describe("API adapter fallback fields", () => {
    it("uses static page Markdown fields in priority order and handles malformed data", () => {
        expect(
            staticPageMarkdown(staticPage(JSON.stringify({ body_pl: "body", content: "other" })))
        ).toBe("body");
        expect(staticPageMarkdown(staticPage(JSON.stringify({ markdownBody: "markdown" })))).toBe(
            "markdown"
        );
        expect(staticPageMarkdown(staticPage("invalid-json"))).toBe("");
        expect(staticPageMarkdown(undefined)).toBe("");
    });

    it("falls back to the API post name and original body when content JSON is malformed", () => {
        const post: ApiPost = {
            id: "post-1",
            editionId: "edition-1",
            name: "Fallback headline",
            contentJson: "not-json",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            isVisible: true,
            version: 1,
        };

        expect(adaptPost(post)).toMatchObject({
            title: "Fallback headline",
            markdownBody: "not-json",
            isVisible: true,
        });
    });

    it("accepts alternate sponsor content field names and defaults unknown sponsor types", () => {
        const sponsor: ApiSponsor = {
            id: "sponsor-1",
            name: "Mock sponsor",
            contentJson: JSON.stringify({
                websiteUrl: "https://sponsor.example.org",
                logoUrl: "/logo.png",
                description: "Mock description",
                sponsor_type: "unexpected",
            }),
            isVisible: true,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            version: 1,
        };

        expect(adaptSponsor(sponsor)).toMatchObject({
            websiteUrl: "https://sponsor.example.org",
            logoUrl: "/logo.png",
            description: "Mock description",
            type: "sponsor",
        });
    });

    it("uses alternate profile fields and trims names for mocked coalition members", () => {
        const person: ApiKoalicjant = {
            id: "person-1",
            nameFirst: "  Ada",
            nameLast: "Nowak  ",
            email: "ada@example.org",
            contentJson: JSON.stringify({
                profilePicture: "/people/ada.png",
                description: "Mock bio",
            }),
            isVisible: true,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            version: 1,
        };

        expect(adaptKoalicjant(person)).toMatchObject({
            name: "Ada Nowak",
            profilePicture: "/people/ada.png",
            description: "Mock bio",
        });
    });
});
