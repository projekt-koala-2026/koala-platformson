import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditionTaskFilePanel from "../../../src/components/EditionTaskFilePanel";
import type { ApiEdition } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { getStoredUserId, storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const makeEdition = (overrides: Partial<ApiEdition> = {}) =>
    ({
        id: "edition-1",
        name: "Edycja testowa",
        state: "ACTIVE",
        version: 4,
        hasTaskFile: true,
        taskFileTimeWindowOpen: "2026-04-05T10:00:00Z",
        taskFileTimeWindowClose: "2026-04-06T10:00:00Z",
        ...overrides,
    }) as ApiEdition;

const renderPanel = (overrides: Partial<ApiEdition> = {}, canManageAvailability = true) => {
    const onSaved = vi.fn();
    const onBusyChange = vi.fn();
    const result = renderWithRouter(
        <EditionTaskFilePanel
            edition={makeEdition(overrides)}
            canManageAvailability={canManageAvailability}
            onSaved={onSaved}
            onBusyChange={onBusyChange}
        />
    );
    return { ...result, onSaved, onBusyChange };
};

it("updates the availability window and reports an invalid date range", async () => {
    server.use(
        http.put(`${apiUrl}${apiEndpoints.editionTaskFileWindow("edition-1")}`, () =>
            HttpResponse.json({ data: null })
        )
    );
    const { user, onSaved, onBusyChange } = renderPanel();
    await user.click(screen.getByRole("button", { name: "Dostępność" }));
    const dialog = within(screen.getByRole("dialog"));
    const start = dialog.getByLabelText("Dostępny od — data");
    const end = dialog.getByLabelText("Dostępny do — data");
    await user.clear(start);
    await user.type(start, "2026-04-07");
    await user.clear(end);
    await user.type(end, "2026-04-06");
    await user.click(dialog.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("początek przed końcem");
    expect(onSaved).not.toHaveBeenCalled();

    await user.clear(start);
    await user.type(start, "2026-04-05");
    await user.click(dialog.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
        "Zapisano godziny dostępności pliku."
    );
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onBusyChange).toHaveBeenNthCalledWith(1, true);
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
});

it("deletes the task file and reports a failed delete request", async () => {
    let status = 204;
    server.use(
        http.delete(`${apiUrl}${apiEndpoints.editionTaskFile("edition-1")}`, () =>
            status === 204
                ? new HttpResponse(null, { status })
                : HttpResponse.json({ detail: "Nie można usunąć" }, { status })
        )
    );
    const { user, onSaved } = renderPanel();
    await user.click(screen.getByRole("button", { name: "Usuń PDF" }));
    const dialog = within(screen.getByRole("dialog", { name: "Usuń plik zadań" }));
    expect(dialog.getByText(/Edycja testowa/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Usuń PDF" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Usunięto plik zadań edycji.");
    expect(onSaved).toHaveBeenCalledOnce();

    status = 500;
    await user.click(screen.getByRole("button", { name: "Usuń PDF" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Usuń PDF" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie można usunąć");
});

it("uploads a PDF, handles server errors, and keeps the modal available after a network error", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { user } = renderPanel();
    await user.click(screen.getByRole("button", { name: "Zmień PDF" }));
    const dialog = within(screen.getByRole("dialog"));
    const picker = dialog.getByLabelText(/Wybierz lub przeciągnij PDF/);
    await user.upload(picker, new File(["pdf"], "zadania.pdf", { type: "application/pdf" }));

    fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Plik odrzucony" }), {
            status: 413,
            headers: { "Content-Type": "application/json" },
        })
    );
    await user.click(dialog.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Plik odrzucony");

    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await user.click(dialog.getByRole("button", { name: "Zapisz" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać pliku.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fetchMock.mockRestore();
});

it("clears the session and redirects after an unauthorized window update", async () => {
    storeSession({
        id: "admin-1",
        roles: ["ORGANIZATION_ADMIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    server.use(
        http.put(`${apiUrl}${apiEndpoints.editionTaskFileWindow("edition-1")}`, () =>
            HttpResponse.json({ detail: "Unauthorized" }, { status: 401 })
        )
    );
    const onSaved = vi.fn();
    const { user } = renderWithRouter(
        <EditionTaskFilePanel
            edition={makeEdition()}
            canManageAvailability
            onSaved={onSaved}
            onBusyChange={vi.fn()}
        />
    );
    await user.click(screen.getByRole("button", { name: "Dostępność" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(getStoredUserId()).toBeNull());
    expect(getStoredUserId()).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
});

it("shows the file-only replacement form to editors without availability controls", async () => {
    const { user } = renderPanel({ hasTaskFile: true }, false);
    await user.click(screen.getByRole("button", { name: "Zmień PDF" }));
    const dialog = within(screen.getByRole("dialog", { name: "Zmień PDF z zadaniami" }));
    expect(dialog.queryByLabelText(/Dostępny od/)).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Zapisz" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Otwórz PDF" })).toBeInTheDocument();
});
