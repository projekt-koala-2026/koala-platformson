import { describe, expect, it } from "vitest";
import type {
    ApiEdition,
    ApiPublicFile,
    ApiSchool,
    ApiStaticPage,
} from "../../../src/types/models";
import {
    adaptEdition,
    adaptPublicFile,
    adaptSchool,
    staticPageMarkdown,
    staticPageProblems,
} from "../../../src/utils/apiAdapters";

describe("other API adapter paths", () => {
    it("maps edition names, states, dates and versions for frontend views", () => {
        const edition: ApiEdition = {
            id: "edition-2026",
            name: "Mock edition 2026",
            state: "CLOSED",
            teamRegisterOpen: "2026-01-01T00:00:00Z",
            teamRegisterClose: "2026-06-01T00:00:00Z",
            createdAt: "2025-12-01T00:00:00Z",
            updatedAt: "2026-02-01T00:00:00Z",
            version: 4,
        };

        expect(adaptEdition(edition)).toMatchObject({
            id: "edition-2026",
            title: "Mock edition 2026",
            state: "CLOSED",
            startDate: edition.teamRegisterOpen,
            endDate: edition.teamRegisterClose,
            version: 4,
        });
    });

    it("joins school address parts and converts RSPO values to numbers", () => {
        const school: ApiSchool = {
            id: "school-1",
            nameFull: "Mock School",
            nameShort: "MS",
            state: "Mazowieckie",
            city: "Warszawa",
            road: "Testowa",
            building: "12A",
            rspo: "123456",
            type: "Podstawowa",
            tier: "TIER_1",
            email: "school@example.org",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            version: 1,
        };

        expect(adaptSchool(school)).toMatchObject({
            id: "school-1",
            name: "Mock School",
            rspo: 123456,
            tier: "TIER_1",
            addres: "Testowa 12A",
        });
    });

    it("keeps public-file metadata and turns a missing description into undefined", () => {
        const file: ApiPublicFile = {
            id: "file-1",
            name: "Mock PDF",
            path: "rules/guide.pdf",
            type: ".pdf",
            createdAt: "2026-01-01T00:00:00Z",
            version: 2,
        };

        expect(adaptPublicFile(file)).toEqual({
            id: "file-1",
            title: "Mock PDF",
            filePath: "/api/koala/content/rules/guide.pdf",
            description: undefined,
            createdAt: "2026-01-01T00:00:00Z",
        });
    });

    it("reads problem files from legacy serialized Markdown fields", () => {
        const problems = {
            "edition-1": {
                Stage: [{ id: "file-1", title: "Mock task", url: "/mock.pdf" }],
            },
        };
        const page: ApiStaticPage = {
            id: "tasks-page",
            name: "TASKS_PAGE",
            contentJson: JSON.stringify({ content: JSON.stringify(problems) }),
            updatedAt: "2026-01-01T00:00:00Z",
            version: 1,
        };

        expect(staticPageProblems(page)).toEqual(problems);
    });

    it("joins only the available part of an incomplete school address", () => {
        const school: ApiSchool = {
            id: "school-2",
            nameFull: "Mock School Without Street",
            nameShort: "MSW",
            state: "Wielkopolskie",
            city: "Poznań",
            road: "",
            building: "7",
            rspo: "654321",
            type: "Liceum",
            tier: "TIER_2",
            email: "school@example.org",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            version: 1,
        };

        expect(adaptSchool(school).addres).toBe("7");
    });

    it("uses the generic content field when a static page has no Polish body", () => {
        const page: ApiStaticPage = {
            id: "history-page",
            name: "HISTORY_PAGE",
            contentJson: JSON.stringify({ content: "# Mock history\n\nFallback body" }),
            updatedAt: "2026-01-01T00:00:00Z",
            version: 1,
        };

        expect(staticPageMarkdown(page)).toBe("# Mock history\n\nFallback body");
    });
});
