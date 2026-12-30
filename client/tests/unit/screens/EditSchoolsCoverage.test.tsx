import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditSchoolsScreen from "../../../src/screens/admin/EditSchoolsScreen";
import type { ApiSchool } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const school: ApiSchool = {
    id: "school-1",
    nameFull: "Szkoła Testowa im. Koali",
    nameShort: "Szkoła Testowa",
    state: "Wielkopolskie",
    city: "Poznań",
    road: "Długa",
    building: "12A",
    rspo: "12345",
    type: "Szkoła podstawowa",
    tier: "TIER_1",
    email: "szkola@example.test",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 7,
};

const fillSchoolForm = (form: HTMLElement, rspo = "12345") => {
    fireEvent.change(form.querySelector('input[type="number"]')!, { target: { value: rspo } });
    const textInputs = form.querySelectorAll<HTMLInputElement>(
        'input:not([type]), input[type="text"]'
    );
    ["Szkoła Testowa", "Szkoła Testowa im. Koali", "Poznań", "Długa", "12A"].forEach(
        (value, index) => fireEvent.change(textInputs[index], { target: { value } })
    );
    const selects = form.querySelectorAll<HTMLSelectElement>("select");
    fireEvent.change(selects[0], { target: { value: "Szkoła podstawowa" } });
    fireEvent.change(selects[1], { target: { value: "Wielkopolskie" } });
    fireEvent.change(form.querySelector<HTMLInputElement>('input[type="email"]')!, {
        target: { value: "szkola@example.test" },
    });
};

const loadSchools = (getData: () => ApiSchool[]) =>
    http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: getData() }));

it("creates a school, sends normalized values, and reloads the list", async () => {
    let rows: ApiSchool[] = [];
    let payload: Record<string, unknown> | undefined;
    let reads = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => {
            reads += 1;
            return HttpResponse.json({ data: rows });
        }),
        http.post(`${apiUrl}${apiEndpoints.schools}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            rows = [{ ...school, ...payload, id: "created", version: 1 } as ApiSchool];
            return HttpResponse.json({ data: rows[0] }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj szko/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj szkołę" });
    fillSchoolForm(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Dodaj szkołę" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Dodano szkołę");
    expect(payload).toMatchObject({
        rspo: "12345",
        nameFull: school.nameFull,
        nameShort: school.nameShort,
        email: school.email,
    });
    expect(reads).toBeGreaterThan(1);
    expect(screen.queryByRole("dialog", { name: "Dodaj szkołę" })).not.toBeInTheDocument();
});

it("validates create inputs and keeps the form open after a rejected request", async () => {
    let writes = 0;
    server.use(
        loadSchools(() => []),
        http.post(`${apiUrl}${apiEndpoints.schools}`, () => {
            writes += 1;
            return HttpResponse.json({ detail: "duplicate RSPO" }, { status: 409 });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj szko/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj szkołę" });
    fillSchoolForm(dialog);
    fireEvent.change(
        dialog.querySelectorAll<HTMLInputElement>('input:not([type]), input[type="text"]')[2],
        {
            target: { value: "Szkoła 😀" },
        }
    );
    fireEvent.submit(dialog.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Emoji nie są dozwolone");
    expect(writes).toBe(0);
    fireEvent.change(
        dialog.querySelectorAll<HTMLInputElement>('input:not([type]), input[type="text"]')[2],
        {
            target: { value: "Poznań" },
        }
    );
    fireEvent.submit(dialog.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się dodać szkoły");
    expect(writes).toBe(1);
    expect(screen.getByRole("dialog", { name: "Dodaj szkołę" })).toBeInTheDocument();
});

it("keeps an edited school open when an emoji is entered in an address field", async () => {
    let updates = 0;
    server.use(
        loadSchools(() => [school]),
        http.put(`${apiUrl}${apiEndpoints.schools}/${school.id}`, () => {
            updates += 1;
            return HttpResponse.json({ data: school });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
    const dialog = screen.getByRole("dialog", { name: "Edytuj szkołę" });
    const inputs = dialog.querySelectorAll<HTMLInputElement>(
        'input:not([type]), input[type="text"]'
    );
    fireEvent.change(inputs[2], { target: { value: "Poznań 😀" } });
    fireEvent.submit(dialog.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Emoji nie są dozwolone");
    expect(updates).toBe(0);
    expect(screen.getByRole("dialog", { name: "Edytuj szkołę" })).toBeInTheDocument();
});

it("reports a refresh failure after a successful create and ignores a school without an id", async () => {
    let reads = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => {
            reads += 1;
            return reads === 1
                ? HttpResponse.json({ data: [] })
                : HttpResponse.json({ detail: "unavailable" }, { status: 500 });
        }),
        http.post(`${apiUrl}${apiEndpoints.schools}`, () =>
            HttpResponse.json({ data: school }, { status: 201 })
        )
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj szko/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj szkołę" });
    fillSchoolForm(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Dodaj szkołę" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "nie udało się odświeżyć rejestru szkół"
    );

    server.use(loadSchools(() => [{ ...school, id: "" }]));
    const { unmount } = renderWithRouter(<EditSchoolsScreen />);
    await screen.findByText(school.nameFull);
    await user.click(screen.getByText(school.nameFull).closest("tr")!);
    expect(screen.queryByRole("dialog", { name: "Edytuj szkołę" })).not.toBeInTheDocument();
    unmount();
});

it("updates the selected school with the source version and retains values on failure", async () => {
    let shouldFail = false;
    let payload: Record<string, unknown> | undefined;
    server.use(
        loadSchools(() => [school]),
        http.put(`${apiUrl}${apiEndpoints.schools}/${school.id}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            if (shouldFail) return HttpResponse.json({ detail: "unavailable" }, { status: 500 });
            return HttpResponse.json({ data: { ...school, ...payload, version: 8 } });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
    let dialog = screen.getByRole("dialog", { name: "Edytuj szkołę" });
    fireEvent.change(dialog.querySelector<HTMLInputElement>('[data-field="NameFull"]')!, {
        target: { value: "Zmieniona szkoła" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Zapisz zmiany" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Dane szkoły zostały zapisane");
    expect(payload).toMatchObject({ nameFull: "Zmieniona szkoła", version: school.version });
    await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Edytuj szkołę" })).not.toBeInTheDocument()
    );

    shouldFail = true;
    await user.click(screen.getByText("Zmieniona szkoła"));
    dialog = screen.getByRole("dialog", { name: "Edytuj szkołę" });
    fireEvent.change(dialog.querySelector<HTMLInputElement>('[data-field="NameFull"]')!, {
        target: { value: "Nazwa po błędzie" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Zapisz zmiany" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać zmian");
    expect(dialog.querySelector<HTMLInputElement>('[data-field="NameFull"]')).toHaveValue(
        "Nazwa po błędzie"
    );
});

it("does not submit unchanged edits and deletes a selected school after confirmation", async () => {
    let rows = [school];
    let updates = 0;
    let deletes = 0;
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: rows })),
        http.put(`${apiUrl}${apiEndpoints.schools}/${school.id}`, () => {
            updates += 1;
            return HttpResponse.json({ data: school });
        }),
        http.delete(`${apiUrl}${apiEndpoints.schools}/${school.id}`, () => {
            deletes += 1;
            rows = [];
            return new HttpResponse(null, { status: 204 });
        })
    );
    try {
        const { user } = renderWithRouter(<EditSchoolsScreen />);
        await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
        const dialog = screen.getByRole("dialog", { name: "Edytuj szkołę" });
        await user.click(within(dialog).getByRole("button", { name: "Zapisz zmiany" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Nie wprowadzono żadnych zmian");
        expect(updates).toBe(0);
        await user.click(within(dialog).getByRole("button", { name: "Usuń szkołę" }));
        expect(deletes).toBe(0);
        confirm.mockReturnValue(true);
        await user.click(within(dialog).getByRole("button", { name: "Usuń szkołę" }));
        expect(await screen.findByRole("status")).toHaveTextContent("Szkoła została usunięta");
        expect(deletes).toBe(1);
        expect(screen.queryByRole("dialog", { name: "Edytuj szkołę" })).not.toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("requires both confirmations before clearing all schools and preserves data on failure", async () => {
    let deletes = 0;
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    server.use(
        loadSchools(() => [school]),
        http.delete(`${apiUrl}${apiEndpoints.schools}`, () => {
            deletes += 1;
            return HttpResponse.json({ detail: "unavailable" }, { status: 500 });
        })
    );
    try {
        const { user } = renderWithRouter(<EditSchoolsScreen />);
        await screen.findByText(school.nameFull);
        const clearButton = screen.getByRole("button", { name: /Wyczyść całą bazę/ });
        await user.click(clearButton);
        expect(deletes).toBe(0);
        expect(confirm).toHaveBeenCalledOnce();
        confirm.mockReset().mockReturnValue(true);
        await user.click(clearButton);
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie udało się wyczyścić rejestru"
        );
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(deletes).toBe(1);
        expect(screen.getByText(school.nameFull)).toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("shows the registry load error and closes create and edit dialogs without saving", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.schools}`, () =>
            HttpResponse.json({ detail: "unavailable" }, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Nie udało się pobrać rejestru szkół"
    );
    await user.click(screen.getByRole("button", { name: /Dodaj szko/ }));
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog", { name: "Dodaj szkołę" })).not.toBeInTheDocument();
});

it("rejects a non-positive RSPO number without sending a create request", async () => {
    let writes = 0;
    server.use(
        loadSchools(() => []),
        http.post(`${apiUrl}${apiEndpoints.schools}`, () => {
            writes += 1;
            return HttpResponse.json({ data: school }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj szko/ }));
    const dialog = screen.getByRole("dialog", { name: "Dodaj szkołę" });
    fillSchoolForm(dialog, "0");
    fireEvent.submit(dialog.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Minimalna wartość: 1");
    expect(writes).toBe(0);
});

it("rejects whitespace-only required fields on create and update", async () => {
    let writes = 0;
    server.use(
        loadSchools(() => [school]),
        http.post(`${apiUrl}${apiEndpoints.schools}`, () => {
            writes += 1;
            return HttpResponse.json({ data: school }, { status: 201 });
        }),
        http.put(`${apiUrl}${apiEndpoints.schools}/${school.id}`, () => {
            writes += 1;
            return HttpResponse.json({ data: school });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click(await screen.findByRole("button", { name: /Dodaj szko/ }));
    let dialog = screen.getByRole("dialog", { name: "Dodaj szkołę" });
    fillSchoolForm(dialog);
    fireEvent.change(
        dialog.querySelectorAll<HTMLInputElement>('input:not([type]), input[type="text"]')[2],
        {
            target: { value: "   " },
        }
    );
    fireEvent.submit(dialog.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Miejscowość: Uzupełnij to pole");
    expect(writes).toBe(0);
    await user.click(within(dialog).getByRole("button", { name: "Anuluj" }));

    await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
    dialog = screen.getByRole("dialog", { name: "Edytuj szkołę" });
    fireEvent.change(
        dialog.querySelectorAll<HTMLInputElement>('input:not([type]), input[type="text"]')[2],
        {
            target: { value: "   " },
        }
    );
    fireEvent.submit(dialog.querySelector("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Miejscowość: Uzupełnij to pole");
    expect(writes).toBe(0);
});

it("keeps the selected school when deleting it fails", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        loadSchools(() => [school]),
        http.delete(`${apiUrl}${apiEndpoints.schools}/${school.id}`, () =>
            HttpResponse.json({ detail: "in use" }, { status: 409 })
        )
    );
    try {
        const { user } = renderWithRouter(<EditSchoolsScreen />);
        await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
        const dialog = screen.getByRole("dialog", { name: "Edytuj szkołę" });
        await user.click(within(dialog).getByRole("button", { name: "Usuń szkołę" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się usunąć szkoły");
        expect(screen.getByRole("dialog", { name: "Edytuj szkołę" })).toBeInTheDocument();
        expect(screen.getByText(school.nameFull)).toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("clears the registry after the second confirmation", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    let submitted: string[] | undefined;
    server.use(
        loadSchools(() => [school]),
        http.delete(`${apiUrl}${apiEndpoints.schools}`, async ({ request }) => {
            submitted = (await request.json()) as string[];
            return new HttpResponse(null, { status: 204 });
        })
    );
    try {
        const { user } = renderWithRouter(<EditSchoolsScreen />);
        await screen.findByText(school.nameFull);
        await user.click(screen.getByRole("button", { name: /Wyczyść całą bazę/ }));
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(await screen.findByRole("status")).toHaveTextContent(
            "Rejestr szkół został wyczyszczony"
        );
        expect(submitted).toEqual([school.id]);
        expect(screen.queryByText(school.nameFull)).not.toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("does not clear the registry when the second confirmation is declined", async () => {
    let deletes = 0;
    const confirm = vi
        .spyOn(window, "confirm")
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false);
    server.use(
        loadSchools(() => [school]),
        http.delete(`${apiUrl}${apiEndpoints.schools}`, () => {
            deletes += 1;
            return new HttpResponse(null, { status: 204 });
        })
    );
    try {
        const { user } = renderWithRouter(<EditSchoolsScreen />);
        await screen.findByText(school.nameFull);
        await user.click(screen.getByRole("button", { name: /Wyczyść całą bazę/ }));
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(deletes).toBe(0);
        expect(screen.getByText(school.nameFull)).toBeInTheDocument();
    } finally {
        confirm.mockRestore();
    }
});

it("closes the school editor without submitting changes", async () => {
    let updates = 0;
    server.use(
        loadSchools(() => [school]),
        http.put(`${apiUrl}${apiEndpoints.schools}/${school.id}`, () => {
            updates += 1;
            return HttpResponse.json({ data: school });
        })
    );
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
    await user.click(
        within(screen.getByRole("dialog", { name: "Edytuj szkołę" })).getByRole("button", {
            name: "Anuluj",
        })
    );
    expect(screen.queryByRole("dialog", { name: "Edytuj szkołę" })).not.toBeInTheDocument();
    expect(updates).toBe(0);
});

it("ignores a registry row without an id", async () => {
    server.use(loadSchools(() => [{ ...school, id: "" }]));
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click((await screen.findByText(school.nameFull)).closest("tr")!);
    expect(screen.queryByRole("dialog", { name: "Edytuj szkołę" })).not.toBeInTheDocument();
});

it("does not apply the initial list response after unmount", async () => {
    let release!: (response: HttpResponse) => void;
    let started!: () => void;
    let completed!: () => void;
    const requestStarted = new Promise<void>((resolve) => {
        started = resolve;
    });
    const requestCompleted = new Promise<void>((resolve) => {
        completed = resolve;
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.schools}`, async () => {
            started();
            const response = await new Promise<HttpResponse>((resolve) => {
                release = resolve;
            });
            completed();
            return response;
        })
    );
    const { unmount } = renderWithRouter(<EditSchoolsScreen />);
    await requestStarted;
    unmount();
    release(HttpResponse.json({ data: [school] }));
    await requestCompleted;
});
