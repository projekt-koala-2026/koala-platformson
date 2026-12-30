import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditPostScreen from "../../../src/screens/admin/EditPostScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/utils/authService", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../src/utils/authService")>()),
    isAdmin: () => true,
}));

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

it("filters the visible posts by the entered title", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, ({ request }) => {
            const search =
                new URL(request.url).searchParams.get("Title")?.toLocaleLowerCase() ?? "";
            return HttpResponse.json({
                data: [post(1), post(2)].filter((item) =>
                    item.contentJson.toLocaleLowerCase().includes(search)
                ),
            });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await screen.findByRole("heading", { name: "Tytuł 1" });
    const search = screen.getByRole("searchbox", { name: "Wyszukaj wpis" });
    await user.type(search, "Tytuł 2");
    expect(await screen.findByRole("heading", { name: "Tytuł 2" })).toBeInTheDocument();
    await waitFor(() =>
        expect(screen.queryByRole("heading", { name: "Tytuł 1" })).not.toBeInTheDocument()
    );
});

it("updates the edition in the editor, previews changes, and guards unsaved cancellation", async () => {
    const inactive = { ...edition, id: "edition-2", name: "Edycja nieaktywna", state: "INACTIVE" };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [edition, inactive] })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] }))
    );
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user } = renderWithRouter(<EditPostScreen />);
    await user.click(await screen.findByRole("button", { name: "Edytuj" }));
    await user.selectOptions(screen.getByLabelText("Edycja *"), "edition-2");
    await user.click(screen.getByRole("button", { name: "Podgląd" }));
    expect(screen.getByRole("article", { name: "Podgląd wpisu" })).toHaveTextContent(
        "Edycja nieaktywna"
    );
    expect(screen.getByRole("button", { name: /Wr.*edytora/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Wr/ }));

    await user.clear(screen.getByPlaceholderText("Tytuł wpisu"));
    await user.type(screen.getByPlaceholderText("Tytuł wpisu"), "Niezapisany tytuł");
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByRole("dialog", { name: "Edytuj wpis" })).toBeInTheDocument();
    confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    confirm.mockRestore();
});

it("keeps the source closed edition available while editing its post", async () => {
    const closed = { ...edition, id: "edition-closed", name: "Edycja archiwalna", state: "CLOSED" };
    const archivedPost = { ...post(7), editionId: closed.id };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [edition, closed] })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () =>
            HttpResponse.json({ data: [archivedPost] })
        )
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await user.click(await screen.findByRole("button", { name: "Edytuj" }));
    expect(screen.getByLabelText("Edycja *")).toHaveValue("edition-closed");
    expect(screen.getAllByRole("option", { name: "Edycja archiwalna" }).length).toBeGreaterThan(0);
});

it("creates a hidden copy in the chosen active edition", async () => {
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] })),
        http.post(`${apiUrl}${apiEndpoints.posts}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ data: { ...post(2), ...payload, id: "post-copy" } });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    const card = (await screen.findByRole("heading", { name: "Tytuł 1" })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: "Utwórz kopię" }));
    expect(screen.getByRole("dialog", { name: "Utwórz kopię wpisu" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Nazwa robocza/ }), {
        target: { value: "Kopia robocza" },
    });
    fireEvent.change(screen.getByPlaceholderText("Tytuł wpisu"), {
        target: { value: "Kopia publiczna" },
    });
    await user.click(screen.getByRole("button", { name: "Zapisz kopię jako ukrytą" }));
    await waitFor(() => expect(payload).toBeDefined());
    expect(payload).toMatchObject({
        name: "Kopia robocza",
        editionId: edition.id,
        isVisible: false,
    });
    expect(JSON.parse(String(payload?.contentJson)).title_pl).toBe("Kopia publiczna");
});

it("blocks publishing a hidden post in an inactive edition", async () => {
    const inactive = { ...edition, state: "INACTIVE" };
    const closed = { ...edition, id: "edition-closed", name: "Edycja zamknięta", state: "CLOSED" };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [inactive, closed] })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () =>
            HttpResponse.json({ data: [{ ...post(1), editionId: edition.id, isVisible: false }] })
        )
    );
    renderWithRouter(<EditPostScreen />);
    const card = (await screen.findByRole("heading", { name: "Tytuł 1" })).closest("article")!;
    expect(within(card).getByRole("button", { name: "Opublikuj" })).toBeDisabled();
});

it("blocks copying when all available editions are closed", async () => {
    const closed = { ...edition, state: "CLOSED" };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [closed] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] }))
    );
    renderWithRouter(<EditPostScreen />);
    const card = (await screen.findByRole("heading", { name: "Tytuł 1" })).closest("article")!;
    const copy = within(card).getByRole("button", { name: "Utwórz kopię" });
    expect(copy).toBeDisabled();
    expect(copy).toHaveAttribute(
        "title",
        "Do utworzenia kopii potrzebna jest aktywna lub nieaktywna edycja."
    );
});

it("toggles the expanded post content", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] }))
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await screen.findByRole("heading", { name: "Tytuł 1" });
    const expand = await screen.findByRole("button", { name: /Rozwiń treść/ });
    await user.click(expand);
    const collapse = await screen.findByRole("button", { name: /Zwiń treść/ });
    await user.click(collapse);
    expect(await screen.findByRole("button", { name: /Rozwiń treść/ })).toBeInTheDocument();
});

it("filters posts by the selected edition and title", async () => {
    const secondEdition = { ...edition, id: "edition-2", name: "Druga edycja", state: "INACTIVE" };
    const requests: URLSearchParams[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [edition, secondEdition] })
        ),
        http.get(`${apiUrl}${apiEndpoints.posts}`, ({ request }) => {
            const params = new URL(request.url).searchParams;
            requests.push(params);
            return HttpResponse.json({
                data: [post(params.get("EditionId") === "edition-2" ? 2 : 1)],
            });
        })
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await screen.findByRole("heading", { name: "Tytuł 1" });
    await user.click(screen.getByText("Wszystkie edycje"));
    await user.click(screen.getAllByRole("option", { name: "Druga edycja" })[0]);
    await screen.findByRole("heading", { name: "Tytuł 2" });
    expect(requests[requests.length - 1]?.get("EditionId")).toBe("edition-2");
    const titleFilter = screen.getByRole("searchbox", { name: "Tytuł wpisu" });
    await user.type(titleFilter, "Tytuł 2");
    await waitFor(() => expect(requests[requests.length - 1]?.get("Title")).toBe("Tytuł 2"));
});

it("preserves edited post values when the save request fails", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] })),
        http.put(`${apiUrl}${apiEndpoints.posts}/post-1`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await user.click(await screen.findByRole("button", { name: "Edytuj" }));
    const title = screen.getByPlaceholderText("Tytuł wpisu");
    await user.clear(title);
    await user.type(title, "Zmieniony tytuł");
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("unavailable");
    expect(screen.getByRole("dialog", { name: "Edytuj wpis" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Tytuł wpisu")).toHaveValue("Zmieniony tytuł");
});

it("reports failed visibility changes and refreshes the post list", async () => {
    let reads = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => {
            reads += 1;
            return HttpResponse.json({ data: [post(1)] });
        }),
        http.put(`${apiUrl}${apiEndpoints.posts}/post-1`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditPostScreen />);
    await user.click(await screen.findByRole("button", { name: "Ukryj" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("unavailable");
    await waitFor(() => expect(reads).toBeGreaterThan(1));
});

it("keeps a post when deletion is declined or rejected by the API", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    let deletes = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: [post(1)] })),
        http.delete(`${apiUrl}${apiEndpoints.posts}/post-1`, () => {
            deletes += 1;
            return HttpResponse.json({ detail: "unavailable" }, { status: 500 });
        })
    );
    try {
        const { user } = renderWithRouter(<EditPostScreen />);
        const title = await screen.findByRole("heading", { name: "Tytuł 1" });
        const card = title.closest("article")!;
        await user.click(within(card).getByRole("button", { name: "Usuń" }));
        expect(deletes).toBe(0);
        confirm.mockReturnValue(true);
        await user.click(within(card).getByRole("button", { name: "Usuń" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się usunąć wpisu");
        expect(screen.getByRole("heading", { name: "Tytuł 1" })).toBeInTheDocument();
        expect(deletes).toBe(1);
    } finally {
        confirm.mockRestore();
    }
});

it("updates post visibility and removes a post after confirmation", async () => {
    let current = post(1);
    let deleted = false;
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () =>
            HttpResponse.json({ data: deleted ? [] : [current] })
        ),
        http.put(`${apiUrl}${apiEndpoints.posts}/post-1`, async ({ request }) => {
            const body = (await request.json()) as typeof current;
            current = { ...current, ...body, version: current.version + 1 };
            return HttpResponse.json({ data: current });
        }),
        http.delete(`${apiUrl}${apiEndpoints.posts}/post-1`, () => {
            deleted = true;
            return new HttpResponse(null, { status: 204 });
        })
    );
    try {
        const { user } = renderWithRouter(<EditPostScreen />);
        let card = (await screen.findByRole("heading", { name: "Tytuł 1" })).closest("article")!;
        await user.click(within(card).getByRole("button", { name: "Ukryj" }));
        await screen.findByRole("button", { name: "Opublikuj" });
        expect(current.isVisible).toBe(false);
        card = screen.getByRole("heading", { name: "Tytuł 1" }).closest("article")!;
        await user.click(within(card).getByRole("button", { name: "Usuń" }));
        expect(await screen.findByRole("status")).toHaveTextContent("Wpis został usunięty");
        expect(screen.queryByRole("heading", { name: "Tytuł 1" })).not.toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});
