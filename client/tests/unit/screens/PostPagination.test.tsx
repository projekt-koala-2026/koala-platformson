import { fireEvent, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditPostScreen from "../../../src/screens/admin/EditPostScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/MarkdownEditor", () => ({
    default: ({ onChange }: { onChange?: (value: string) => void }) => (
        <textarea
            aria-label="Treść Markdown"
            onChange={(event) => onChange?.(event.target.value)}
        />
    ),
}));

const edition = {
    id: "edition-1",
    name: "Edycja",
    state: "ACTIVE",
    teamRegisterOpen: "2026-01-01T00:00:00Z",
    teamRegisterClose: "2027-01-01T00:00:00Z",
    version: 1,
};
const post = (i: number) => ({
    id: `post-${i}`,
    name: `Wpis ${i}`,
    editionId: edition.id,
    contentJson: JSON.stringify({ version: "1", title_pl: `Tytuł ${i}`, body_pl: `Treść ${i}` }),
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    isVisible: true,
    version: 1,
});

it("wymaga osobnej nazwy roboczej i zapisuje niezależny tytuł publiczny", async () => {
    let payload: { name: string; contentJson: string } | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) =>
            HttpResponse.json({
                data: new URL(request.url).searchParams.getAll("States").includes("ACTIVE")
                    ? [edition]
                    : [],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.posts}`, async ({ request }) => {
            payload = (await request.json()) as typeof payload;
            return HttpResponse.json({ data: { ...post(1), ...payload } });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    const title = "Ważny komunikat 2026/2027: termin przesyłania zgłoszeń — przypomnienie!";
    await user.click(await screen.findByRole("button", { name: "Dodaj wpis" }));
    fireEvent.change(await screen.findByPlaceholderText("Tytuł wpisu"), {
        target: { value: title },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Treść Markdown" }), {
        target: { value: "Treść wpisu" },
    });
    await user.click(screen.getByRole("button", { name: "Zapisz jako ukryty" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nazwa robocza");
    expect(screen.getByRole("textbox", { name: /Nazwa robocza/ })).toHaveAttribute(
        "aria-invalid",
        "true"
    );
    expect(payload).toBeUndefined();
    const nameInput = screen.getByRole("textbox", { name: /Nazwa robocza/ });
    expect(nameInput).toHaveAttribute("maxlength", "100");
    fireEvent.change(nameInput, { target: { value: "x".repeat(101) } });
    await user.click(screen.getByRole("button", { name: "Zapisz jako ukryty" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("100 znaków");
    expect(payload).toBeUndefined();
    fireEvent.change(nameInput, {
        target: { value: "Termin zgłoszeń 2026/27" },
    });
    expect(nameInput).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: "Zapisz jako ukryty" }));
    await waitFor(() => expect(payload).toBeDefined());
    expect(payload!.name).toBe("Termin zgłoszeń 2026/27");
    expect(JSON.parse(payload!.contentJson).title_pl).toBe(title);
});

it("wyszukuje przez API na wszystkich stronach i wraca do pierwszej strony wyników", async () => {
    const requests: URLSearchParams[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) =>
            HttpResponse.json({
                data: new URL(request.url).searchParams.getAll("States").includes("ACTIVE")
                    ? [edition]
                    : [],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, ({ request }) => {
            const params = new URL(request.url).searchParams;
            requests.push(params);
            return HttpResponse.json({
                data: [post(params.get("Search") ? 42 : Number(params.get("PageNumber")))],
                pagination: {
                    pageNumber: Number(params.get("PageNumber")),
                    pageSize: 10,
                    totalNumber: params.get("Search") ? 1 : 21,
                },
            });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await screen.findByRole("heading", { name: "Tytuł 0" });
    await user.click(screen.getByRole("button", { name: "Następna" }));
    await screen.findByRole("heading", { name: "Tytuł 1" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Wyszukaj wpis" }), {
        target: { value: "Spotkanie" },
    });
    await screen.findByRole("heading", { name: "Tytuł 42" });
    expect(requests[requests.length - 1]?.get("Search")).toBe("Spotkanie");
    expect(requests[requests.length - 1]?.get("PageNumber")).toBe("0");
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled();
});

it("pobiera tylko wybraną stronę wpisów", async () => {
    const requests: number[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) =>
            HttpResponse.json({
                data: new URL(request.url).searchParams.getAll("States").includes("ACTIVE")
                    ? [edition]
                    : [],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, ({ request }) => {
            const params = new URL(request.url).searchParams;
            const page = Number(params.get("PageNumber"));
            expect(params.get("PageSize")).toBe("10");
            requests.push(page);
            return HttpResponse.json({
                data: Array.from({ length: page === 0 ? 10 : 1 }, (_, i) => post(page * 10 + i)),
                pagination: { pageNumber: page, pageSize: 10, totalNumber: 11 },
            });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await screen.findByRole("heading", { name: "Tytuł 0" });
    expect(requests).toEqual([0]);
    expect(screen.queryByRole("heading", { name: "Tytuł 10" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Następna" }));
    await screen.findByRole("heading", { name: "Tytuł 10" });
    expect(screen.queryByRole("heading", { name: "Tytuł 0" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Poprzednia" }));
    await screen.findByRole("heading", { name: "Tytuł 0" });
    await waitFor(() => expect(requests).toEqual([0, 1, 0]));
});

it("po błędzie pobrania pozwala ponowić wybraną stronę", async () => {
    let fail = true;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () =>
            fail
                ? new HttpResponse(null, { status: 500 })
                : HttpResponse.json({
                      data: [post(0)],
                      pagination: { pageNumber: 0, pageSize: 10, totalNumber: 1 },
                  })
        )
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać wpisów");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await screen.findByRole("heading", { name: "Tytuł 0" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
