import { describe, expect, it } from "vitest";
import type { ApiTaskPart } from "../../../src/types/models";
import { sortTaskParts } from "../../../src/utils/taskPartOrder";

const parts = (count: number): ApiTaskPart[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `part-${index}`,
        taskItemId: "task-1",
        name: `czesc ${count - index}`,
        description: "",
        maxSubmissionLength: 200,
        version: 1,
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-01T00:00:00.000Z",
        taskAnswerDtos: [],
    }));

describe("sortTaskParts for large task sets", () => {
    it("orders numbered names naturally without mutating the input", () => {
        const input = ["10", "2", "1", "12", "3"].map((name, index) => ({
            ...parts(1)[0],
            id: `part-${index}`,
            name: `Część ${name}`,
        }));
        const original = [...input];

        expect(sortTaskParts(input).map(({ name }) => name)).toEqual([
            "Część 1",
            "Część 2",
            "Część 3",
            "Część 10",
            "Część 12",
        ]);
        expect(input).toEqual(original);
    });

    it("returns every item in natural order for a large mocked task", () => {
        const result = sortTaskParts(parts(1500));

        expect(result).toHaveLength(1500);
        expect(result[0].name).toBe("czesc 1");
        expect(result[result.length - 1]?.name).toBe("czesc 1500");
        expect(sortTaskParts(null)).toEqual([]);
    });

    it("sorts labels naturally despite surrounding whitespace and case", () => {
        const input = ["  Punkt 100 ", "punkt 9", "PUNKT 12", " Punkt 2"].map((name, index) => ({
            ...parts(1)[0],
            id: `label-${index}`,
            name,
        }));

        expect(sortTaskParts(input).map(({ name }) => name)).toEqual([
            " Punkt 2",
            "punkt 9",
            "PUNKT 12",
            "  Punkt 100 ",
        ]);
    });
});
