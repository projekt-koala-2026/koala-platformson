import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditEditionScreen from "../../../src/screens/admin/EditEditionScreen";
import type { ApiEdition } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const editions = (count: number, state: ApiEdition["state"]): ApiEdition[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `${state}-${index}`,
        name: `Edycja konkursu ${String(index + 1).padStart(2, "0")} — test responsywności`,
        state,
        teamRegisterOpen: `2026-01-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
        teamRegisterClose: `2026-02-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    }));

it("renders many mocked editions as wrapped responsive cards and opens the create form", async () => {
    const active = editions(20, "ACTIVE");
    const closed = editions(12, "CLOSED");
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) => {
            const states = new URL(request.url).searchParams.getAll("States");
            return HttpResponse.json({ data: states.includes("CLOSED") ? closed : active });
        })
    );

    const { user } = renderWithRouter(<EditEditionScreen />);
    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(32);
    expect(cards[0]).toHaveClass("sm:p-6");
    expect(within(cards[0]).getByRole("heading")).toHaveClass("break-words");
    expect(screen.getAllByText("Aktywna")).toHaveLength(20);
    expect(screen.getAllByText("Zakończona")).toHaveLength(12);

    await user.click(screen.getByRole("button", { name: /Dodaj edycję/ }));
    expect(await screen.findByRole("dialog", { name: "Dodaj nową edycję" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Tytuł edycji/ })).toBeRequired();
});

it("keeps creation form open and marks its date fields when registration closes before opening", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] }))
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    await user.click(screen.getByRole("button", { name: /Dodaj edycję/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj nową edycję" });
    const title = dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')!;
    const dates = dialog.querySelectorAll<HTMLInputElement>('input[type="date"]');
    await user.type(title, "Edycja V");
    await user.type(dates[0], "2027-02-01");
    await user.type(dates[1], "2027-01-01");
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "data zakończenia musi być późniejsza"
    );
    expect(screen.getByRole("dialog", { name: "Dodaj nową edycję" })).toBeInTheDocument();
});

it("updates an existing edition and sends its optimistic version", async () => {
    const item = editions(1, "INACTIVE")[0];
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) => {
            const states = new URL(request.url).searchParams.getAll("States");
            return HttpResponse.json({ data: states.includes("CLOSED") ? [] : [item] });
        }),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ data: { ...item, ...payload } });
        })
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    const card = (await screen.findAllByRole("article"))[0];
    await user.click(within(card).getByRole("button", { name: /Edytuj/ }));
    const dialog = screen.getByRole("dialog", { name: "Edytuj edycję" });
    const title = dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')!;
    await user.clear(title);
    await user.type(title, "Zmieniona edycja");
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Zapisano edycję");
    expect(payload).toMatchObject({ name: "Zmieniona edycja", version: item.version });
    expect(await screen.findByRole("heading", { name: "Zmieniona edycja" })).toBeInTheDocument();
});

it("does not submit an unchanged edition", async () => {
    const item = {
        ...editions(1, "INACTIVE")[0],
        teamRegisterOpen: "2027-01-01T10:00:00Z",
        teamRegisterClose: "2027-02-01T10:00:00Z",
    };
    let writes = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) => {
            const states = new URL(request.url).searchParams.getAll("States");
            return HttpResponse.json({ data: states.includes("CLOSED") ? [] : [item] });
        }),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}`, () => {
            writes += 1;
            return HttpResponse.json({ data: item });
        })
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    const card = (await screen.findAllByRole("article"))[0];
    await user.click(within(card).getByRole("button", { name: /Edytuj/ }));
    const dialog = screen.getByRole("dialog", { name: "Edytuj edycję" });
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie wprowadzono żadnych zmian.");
    expect(writes).toBe(0);
});

it("cancels ending an active edition and sends no destructive request", async () => {
    const item = editions(1, "ACTIVE")[0];
    let closes = 0;
    vi.spyOn(window, "confirm").mockReturnValue(false);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) => {
            const states = new URL(request.url).searchParams.getAll("States");
            return HttpResponse.json({ data: states.includes("CLOSED") ? [] : [item] });
        }),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}/close`, () => {
            closes += 1;
            return HttpResponse.json({ data: item });
        })
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    const card = (await screen.findAllByRole("article"))[0];
    await user.click(within(card).getByRole("button", { name: /Zakończ/ }));
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(closes).toBe(0);
    expect(within(card).getByText("Aktywna")).toBeInTheDocument();
});

it("rejects an edition name containing emoji without submitting", async () => {
    let writes = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.editions}`, () => {
            writes += 1;
            return HttpResponse.json({ data: {} }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj edycję/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj nową edycję" });
    await user.type(
        dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')!,
        "Edycja 😀"
    );
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("emoji");
    expect(writes).toBe(0);
    expect(screen.getByRole("dialog", { name: "Dodaj nową edycję" })).toBeInTheDocument();
});

it("reports failed activation and keeps the edition inactive", async () => {
    const item = editions(1, "INACTIVE")[0];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) => {
            const states = new URL(request.url).searchParams.getAll("States");
            return HttpResponse.json({ data: states.includes("CLOSED") ? [] : [item] });
        }),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}/activate`, () =>
            HttpResponse.json({ detail: "Nie można aktywować." }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    const card = (await screen.findAllByRole("article"))[0];
    await user.click(within(card).getByRole("button", { name: /Aktywuj/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się aktywować edycji");
    expect(within(card).getByText("Nieaktywna")).toBeInTheDocument();
});

it("creates an edition with its registration window", async () => {
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.editions}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json(
                {
                    data: {
                        id: "created-edition",
                        name: payload.name,
                        state: "INACTIVE",
                        teamRegisterOpen: payload.teamRegisterOpen,
                        teamRegisterClose: payload.teamRegisterClose,
                        version: 1,
                    },
                },
                { status: 201 }
            );
        })
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj edycję/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj nową edycję" });
    await user.type(
        dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')!,
        "Edycja nowa"
    );
    const dates = dialog.querySelectorAll<HTMLInputElement>('input[type="date"]');
    await user.type(dates[0], "2027-01-01");
    await user.type(dates[1], "2027-02-01");
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Utworzono edycję");
    expect(payload).toMatchObject({ name: "Edycja nowa" });
});

it("keeps creation form open when the API rejects a valid edition", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj edycję/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj nową edycję" });
    await user.type(
        dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')!,
        "Edycja nowa"
    );
    const dates = dialog.querySelectorAll<HTMLInputElement>('input[type="date"]');
    await user.type(dates[0], "2027-01-01");
    await user.type(dates[1], "2027-02-01");
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się utworzyć edycji");
    expect(screen.getByRole("dialog", { name: "Dodaj nową edycję" })).toBeInTheDocument();
    expect(dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')).toHaveValue(
        "Edycja nowa"
    );
});

it("keeps the edit dialog open when updating the edition fails", async () => {
    const item = editions(1, "INACTIVE")[0];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) =>
            HttpResponse.json({
                data: new URL(request.url).searchParams.getAll("States").includes("CLOSED")
                    ? []
                    : [item],
            })
        ),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditEditionScreen />);
    await user.click(
        within((await screen.findAllByRole("article"))[0]).getByRole("button", { name: /Edytuj/ })
    );
    const dialog = screen.getByRole("dialog", { name: "Edytuj edycję" });
    const input = dialog.querySelector<HTMLInputElement>('input[data-field="Name"]')!;
    await user.clear(input);
    await user.type(input, "Nowa nazwa edycji");
    await user.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Nie udało się zmienić nazwy edycji"
    );
    expect(screen.getByRole("dialog", { name: "Edytuj edycję" })).toBeInTheDocument();
});

it("ends an active edition after confirmation and reports a failed close", async () => {
    const item = editions(1, "ACTIVE")[0];
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) =>
            HttpResponse.json({
                data: new URL(request.url).searchParams.getAll("States").includes("CLOSED")
                    ? []
                    : [item],
            })
        ),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}/close`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    try {
        const { user } = renderWithRouter(<EditEditionScreen />);
        const card = (await screen.findAllByRole("article"))[0];
        await user.click(within(card).getByRole("button", { name: /Zakończ/ }));
        expect(confirm).toHaveBeenCalledOnce();
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie udało się zakończyć edycji"
        );
        expect(within(card).getByText("Aktywna")).toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("closes an edition after successful confirmation", async () => {
    const item = editions(1, "ACTIVE")[0];
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) =>
            HttpResponse.json({
                data: new URL(request.url).searchParams.getAll("States").includes("CLOSED")
                    ? []
                    : [item],
            })
        ),
        http.put(`${apiUrl}${apiEndpoints.editions}/${item.id}/close`, () =>
            HttpResponse.json({
                data: { ...item, state: "CLOSED", endDate: "2027-01-01T10:00:00Z" },
            })
        )
    );
    try {
        const { user } = renderWithRouter(<EditEditionScreen />);
        const card = (await screen.findAllByRole("article"))[0];
        await user.click(within(card).getByRole("button", { name: /Zakończ/ }));
        expect(await screen.findByRole("status")).toHaveTextContent("Zakończono edycję");
        expect(await screen.findByText("Zakończona")).toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});
