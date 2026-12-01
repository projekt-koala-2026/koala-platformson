import { describe, expect, it } from "vitest";
import { decodeMultipleChoice, encodeMultipleChoice } from "../../../src/utils/competitionAnswers";

describe("multiple choice answer scaling", () => {
    it("encodes a large mocked selection deterministically and removes duplicates", () => {
        const selected = Array.from({ length: 5000 }, (_, index) => `choice-${index}`);
        const encoded = encodeMultipleChoice([...selected, "choice-25", "choice-2"]);
        const decoded = decodeMultipleChoice(encoded);

        expect(decoded).toHaveLength(5000);
        expect(decoded?.[0]).toBe("choice-0");
        expect(decoded?.[decoded.length - 1]).toBe("choice-999");
        expect(encodeMultipleChoice([...selected].reverse())).toBe(encodeMultipleChoice(selected));
    });

    it("rejects malformed or duplicate mocked values without throwing", () => {
        expect(decodeMultipleChoice("not-json")).toBeNull();
        expect(decodeMultipleChoice('{"answer":"choice-1"}')).toBeNull();
        expect(decodeMultipleChoice('["choice-1", 2]')).toBeNull();
        expect(decodeMultipleChoice('["choice-1", "choice-1"]')).toBeNull();
    });

    it("round-trips a very large answer set with stable sorting and de-duplication", () => {
        const values = Array.from({ length: 20_000 }, (_, index) => `answer-${index}`);
        const encoded = encodeMultipleChoice([...values, ...values.slice(0, 100)]);
        const decoded = decodeMultipleChoice(encoded);

        expect(decoded).toHaveLength(20_000);
        expect(decoded?.[0]).toBe("answer-0");
        expect(decoded?.[decoded.length - 1]).toBe("answer-19999");
    });

    it("preserves the order of valid decoded answers and rejects non-array JSON roots", () => {
        expect(decodeMultipleChoice('["option-c", "option-a", "option-b"]')).toEqual([
            "option-c",
            "option-a",
            "option-b",
        ]);
        expect(decodeMultipleChoice('"option-a"')).toBeNull();
        expect(decodeMultipleChoice("null")).toBeNull();
    });

    it("encodes empty and single-answer selections consistently", () => {
        expect(encodeMultipleChoice([])).toBe("[]");
        expect(decodeMultipleChoice(encodeMultipleChoice(["only-option"]))).toEqual([
            "only-option",
        ]);
    });
});
