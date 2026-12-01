import { describe, expect, it } from "vitest";
import type { ApiStaticPage, ProblemsByEdition } from "../../../src/types/models";
import { staticPageProblems } from "../../../src/utils/apiAdapters";

describe("static page problem data", () => {
    it("parses many mocked editions, stages and files from a static page", () => {
        const problemsByEdition: ProblemsByEdition = Object.fromEntries(
            Array.from({ length: 120 }, (_, editionIndex) => [
                `edition-${editionIndex}`,
                Object.fromEntries(
                    Array.from({ length: 8 }, (_, stageIndex) => [
                        `Stage ${stageIndex}`,
                        Array.from({ length: 5 }, (_, fileIndex) => ({
                            id: `${editionIndex}-${stageIndex}-${fileIndex}`,
                            title: `Mock file ${editionIndex}-${stageIndex}-${fileIndex}`,
                            fileName: `mock-file-${editionIndex}-${stageIndex}-${fileIndex}.pdf`,
                            url: `/files/${editionIndex}-${stageIndex}-${fileIndex}.pdf`,
                        })),
                    ])
                ),
            ])
        );
        const page: ApiStaticPage = {
            id: "tasks-page",
            name: "TASKS_PAGE",
            contentJson: JSON.stringify({ problemsByEdition }),
            updatedAt: "2026-01-01T00:00:00Z",
            version: 1,
        };

        const adapted = staticPageProblems(page);
        expect(Object.keys(adapted)).toHaveLength(120);
        expect(Object.keys(adapted["edition-119"] ?? {})).toHaveLength(8);
        expect(adapted["edition-119"]?.["Stage 7"]).toHaveLength(5);
        expect(adapted["edition-119"]?.["Stage 7"]?.[4]?.title).toBe("Mock file 119-7-4");
    });

    it("returns an empty structure for invalid or missing static page data", () => {
        expect(staticPageProblems(undefined)).toEqual({});
        expect(
            staticPageProblems({
                id: "invalid",
                name: "TASKS_PAGE",
                contentJson: "not-json",
                updatedAt: "2026-01-01T00:00:00Z",
                version: 1,
            })
        ).toEqual({});
    });

    it("parses a large legacy serialized body as well as the current object field", () => {
        const editions = Object.fromEntries(
            Array.from({ length: 240 }, (_, index) => [
                `legacy-${index}`,
                {
                    Stage: [
                        {
                            id: `file-${index}`,
                            title: `Legacy mock ${index}`,
                            url: `/files/${index}.pdf`,
                        },
                    ],
                },
            ])
        );
        const adapted = staticPageProblems({
            id: "legacy-page",
            name: "TASKS_PAGE",
            contentJson: JSON.stringify({ body_pl: JSON.stringify(editions) }),
            updatedAt: "2026-01-01T00:00:00Z",
            version: 1,
        });

        expect(Object.keys(adapted)).toHaveLength(240);
        expect(adapted["legacy-239"]?.Stage?.[0]?.title).toBe("Legacy mock 239");
    });
});
