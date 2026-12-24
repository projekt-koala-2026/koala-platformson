import { fireEvent, screen, waitFor, within } from "@testing-library/react";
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

const bottomPagination = () =>
    within(screen.getByRole("navigation", { name: "Strony wpisów — pod wynikami" }));

it("ukrywa oba paski paginacji przy pustej liście wpisów", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [] }))
    );

    renderWithRouter(<EditPostScreen />);
    expect(await screen.findByText("Brak wpisów.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Strony wpisów/ })).not.toBeInTheDocument();
});

it("przypina i odpina wpis również przy pustej odpowiedzi endpointu", async () => {
    let current = { ...post(1), isPinned: false };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [current] })),
        http.put(`${apiUrl}${apiEndpoints.postPin(current.id, true)}`, () => {
            current = { ...current, isPinned: true, version: 2 };
            return HttpResponse.json({ data: current });
        }),
        http.put(`${apiUrl}${apiEndpoints.postPin(current.id, false)}`, () => {
            current = { ...current, isPinned: false, version: 3 };
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await user.click(await screen.findByRole("button", { name: "Przypnij" }));
    await user.click(await screen.findByRole("button", { name: "Odepnij" }));
    await screen.findByRole("button", { name: "Przypnij" });
    expect(current.isPinned).toBe(false);
    expect(current.version).toBe(3);
});

it("wyjaśnia blokadę przypięcia drugiego wpisu bez zmiany jego stanu", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] })),
        http.put(`${apiUrl}${apiEndpoints.postPin("post-1", true)}`, () =>
            HttpResponse.json({ errorCode: "KOALA_EDITION_HAS_A_PINNED_POST" }, { status: 400 })
        )
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await user.click(await screen.findByRole("button", { name: "Przypnij" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ta edycja ma już przypięty wpis");
    expect(screen.queryByRole("button", { name: "Odepnij" })).not.toBeInTheDocument();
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
    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    await screen.findByRole("heading", { name: "Tytuł 1" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Wyszukaj wpis" }), {
        target: { value: "Spotkanie" },
    });
    await screen.findByRole("heading", { name: "Tytuł 42" });
    expect(requests[requests.length - 1]?.get("Search")).toBe("Spotkanie");
    expect(requests[requests.length - 1]?.get("PageNumber")).toBe("0");
    expect(bottomPagination().getByRole("button", { name: "Następna" })).toBeDisabled();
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
    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    await screen.findByRole("heading", { name: "Tytuł 10" });
    expect(screen.queryByRole("heading", { name: "Tytuł 0" })).not.toBeInTheDocument();
    expect(bottomPagination().getByRole("button", { name: "Następna" })).toBeDisabled();
    await user.click(bottomPagination().getByRole("button", { name: "Poprzednia" }));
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

it("zmienia limit przez API, synchronizuje oba paski i zachowuje filtr nazwy", async () => {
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
            const page = Number(params.get("PageNumber"));
            const size = Number(params.get("PageSize"));
            return HttpResponse.json({
                data: Array.from(
                    { length: Math.max(0, Math.min(size, 45 - page * size)) },
                    (_, index) => post(page * size + index)
                ),
                pagination: { pageNumber: page, pageSize: size, totalNumber: 45 },
            });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await screen.findByRole("heading", { name: "Tytuł 0" });
    await user.type(screen.getByRole("searchbox", { name: "Wyszukaj wpis" }), "Wpis");
    await waitFor(() => expect(requests[requests.length - 1].get("Search")).toBe("Wpis"));
    await waitFor(() =>
        expect(bottomPagination().getByRole("button", { name: "Następna" })).toBeEnabled()
    );
    const top = () =>
        within(screen.getByRole("navigation", { name: "Strony wpisów — nad wynikami" }));
    const scroll = vi.fn();
    screen.getByRole("navigation", { name: "Strony wpisów — nad wynikami" }).scrollIntoView =
        scroll;
    expect(scroll).not.toHaveBeenCalled();
    await user.click(top().getByRole("button", { name: "Następna" }));
    await screen.findByRole("heading", { name: "Tytuł 10" });
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText(/Wyniki: 11–20 z 45/)).toHaveLength(2);
    await user.click(top().getByRole("button", { name: "Na stronie" }));
    await user.click(screen.getByRole("option", { name: "20" }));
    await screen.findByRole("heading", { name: "Tytuł 0" });
    expect(screen.getAllByRole("heading", { name: /^Tytuł \d+$/ })).toHaveLength(20);
    expect(bottomPagination().getByRole("button", { name: "Na stronie" })).toHaveTextContent("20");
    expect(screen.getByRole("searchbox", { name: "Wyszukaj wpis" })).toHaveValue("Wpis");
    expect(requests[requests.length - 1].get("PageNumber")).toBe("0");
    expect(requests[requests.length - 1].get("PageSize")).toBe("20");
    expect(requests[requests.length - 1].get("Search")).toBe("Wpis");
});
