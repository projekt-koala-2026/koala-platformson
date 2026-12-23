import { describe, expect, it } from "vitest";
import { markdownPdfDefinition } from "../../../src/utils/markdownPdf";

describe("generowanie definicji PDF z Markdown", () => {
    it("keeps headings, tables, links and image references in the PDF document", () => {
        const definition = markdownPdfDefinition({
            markdown:
                "# Nagłówek\n\n| Wynik |\n| --- |\n| **5** |\n\n[Link](https://example.test)\n\n![Koala](/images/koala.png)",
        });
        const serialized = JSON.stringify(definition);

        expect(definition.pageSize).toBe("A4");
        expect(definition.info?.title).toBe("Regulamin konkursu KOALA");
        expect(serialized).toContain("Nagłówek");
        expect(serialized).toContain("https://example.test/");
        expect(serialized).toContain("http://localhost:8080/images/koala.png");
    });

    it("labels draft exports and tolerates invalid update dates", () => {
        const draft = markdownPdfDefinition({ markdown: "Treść", draft: true, updatedAt: "bad" });
        const regular = markdownPdfDefinition({ markdown: "Treść", updatedAt: "bad" });

        expect(JSON.stringify(draft.content)).toContain("Wersja robocza");
        expect(JSON.stringify(regular.content)).not.toContain("Ostatnia aktualizacja");
        expect(typeof regular.pageBreakBefore).toBe("function");
    });
});
