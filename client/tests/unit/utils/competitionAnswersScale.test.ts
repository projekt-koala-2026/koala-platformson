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
});
