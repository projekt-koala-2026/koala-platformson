import { fireEvent, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import StaticPageEditor from "../../../src/components/StaticPageEditor";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/MarkdownEditor", () => ({
    default: ({
        initialValue,
        onChange,
    }: {
        initialValue: string;
        onChange: (value: string) => void;
    }) => (
        <>
            <textarea
                aria-label="Treść Markdown"
                defaultValue={initialValue}
                onChange={(event) => onChange(event.target.value)}
            />
            <div data-validation="required-content" data-validation-empty="false" />
            <button type="button" onClick={() => onChange("")}>
                Wyczyść Markdown
            </button>
        </>
    ),
}));

const page = {
    id: "page-1",
    name: "RULES_PAGE",
    contentJson: JSON.stringify({ version: "1", body_pl: "Treść początkowa" }),
    version: 3,
    updatedAt: "2026-01-02T03:04:05Z",
};

it("pokazuje błąd, gdy lista nie zawiera żądanej strony", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () => HttpResponse.json({ data: [] }))
    );
    renderWithRouter(
        <StaticPageEditor title="Regulamin" description="Opis" pageName="RULES_PAGE" />
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
        "Nie udało się pobrać aktualnej treści strony"
    );
    expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeDisabled();
    expect(screen.getByText("Strona nie zawiera jeszcze treści.")).toBeInTheDocument();
});

it("odrzuca pustą treść i obsługuje błąd zapisu API", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () => HttpResponse.json({ data: [page] })),
        http.put(`${apiUrl}${apiEndpoints.staticPages}/${page.id}`, () =>
            HttpResponse.json({ message: "Brak dostępu" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(
        <StaticPageEditor title="Regulamin" description="Opis" pageName="RULES_PAGE" />
    );
    const editor = await screen.findByRole("textbox", { name: "Treść Markdown" });
    const save = screen.getByRole("button", { name: "Zapisz zmiany" });

    await user.click(screen.getByRole("button", { name: "Wyczyść Markdown" }));
    await user.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("Treść strony nie może być pusta");

    await user.clear(editor);
    await user.type(editor, "Treść do zapisania");
    await user.click(save);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("BłądHTTP 500"));
    expect(screen.getByRole("textbox", { name: "Treść Markdown" })).toHaveValue(
        "Treść do zapisania"
    );
});

it("pokazuje przycisk PDF tylko dla regulaminu i oznacza szkic po edycji", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () => HttpResponse.json({ data: [page] }))
    );
    const { rerender } = renderWithRouter(
        <StaticPageEditor title="Regulamin" description="Opis" pageName="RULES_PAGE" />
    );
    const editor = await screen.findByRole("textbox", { name: "Treść Markdown" });
    const pdf = screen.getByRole("button", { name: "Pobierz PDF" });
    expect(pdf).toBeEnabled();
    expect(pdf).not.toHaveAttribute("title", expect.stringContaining("roboczą"));

    fireEvent.change(editor, { target: { value: "Zmieniony regulamin" } });
    expect(screen.getByRole("button", { name: "Pobierz PDF" })).toHaveAttribute(
        "title",
        expect.stringContaining("roboczą")
    );

    rerender(<StaticPageEditor title="Historia" description="Opis" pageName="HISTORY_PAGE" />);
    expect(screen.queryByRole("button", { name: "Pobierz PDF" })).not.toBeInTheDocument();
});
