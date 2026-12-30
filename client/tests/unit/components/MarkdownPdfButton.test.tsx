import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MarkdownPdfButton from "../../../src/components/MarkdownPdfButton";
import { renderWithRouter } from "../../helpers/renderWithRouter";

vi.mock("../../../src/utils/markdownPdf", () => ({
    downloadMarkdownPdf: vi.fn().mockRejectedValue(new Error("PDF unavailable")),
}));

it("obsługuje puste/wyłączone dane, a błąd eksportu przekazuje do powiadomień", async () => {
    const empty = renderWithRouter(<MarkdownPdfButton markdown="  " />);
    expect(screen.getByRole("button", { name: "Pobierz PDF" })).toBeDisabled();
    empty.unmount();

    renderWithRouter(<MarkdownPdfButton markdown="# Regulamin" disabled draft />);
    expect(screen.getByRole("button", { name: "Pobierz PDF" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pobierz PDF" })).toHaveAttribute(
        "title",
        expect.stringContaining("roboczą")
    );
});

it("pokazuje komunikat błędu i odzyskuje przycisk po odrzuceniu eksportu", async () => {
    const { user } = renderWithRouter(<MarkdownPdfButton markdown="# Treść" />);
    await user.click(screen.getByRole("button", { name: "Pobierz PDF" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się utworzyć PDF");
    expect(screen.getByRole("button", { name: "Pobierz PDF" })).toBeEnabled();
});
