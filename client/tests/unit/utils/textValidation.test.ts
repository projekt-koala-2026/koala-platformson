import { describe, expect, it } from "vitest";
import {
    containsEmoji,
    isValidEntityName,
    isValidPersonName,
    NAME_MAX_LENGTH,
} from "../../../src/utils/textValidation";

describe("validacja nazw", () => {
    it("accepts Polish letters, numbers, spaces and punctuation up to the field limit", () => {
        expect(isValidEntityName("KOALA 2026 — edycja 1!")).toBe(true);
        expect(isValidEntityName("ą".repeat(NAME_MAX_LENGTH))).toBe(true);
        expect(isValidEntityName("ą".repeat(NAME_MAX_LENGTH + 1))).toBe(false);
    });

    it("rejects blank names, emoji and unsupported control characters", () => {
        expect(isValidEntityName("   ")).toBe(false);
        expect(isValidEntityName("Koala 🐨")).toBe(false);
        expect(isValidEntityName("Nazwa\nnowa")).toBe(false);
        expect(containsEmoji("Koala 🐨")).toBe(true);
        expect(containsEmoji("KOALA 2026")).toBe(false);
    });

    it("allows person names with hyphens and apostrophes but rejects digits", () => {
        expect(isValidPersonName("Jean-Luc O’Connor")).toBe(true);
        expect(isValidPersonName("Jan Nowak2")).toBe(false);
        expect(isValidPersonName(" ")).toBe(false);
    });
});
