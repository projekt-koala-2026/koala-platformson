import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ChangeNameModal from "../../../src/components/ChangeNameModal";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const profile = {
    id: "profile-1",
    email: "mock.user@example.org",
    nameFirst: "Mock",
    nameLast: "User",
    roles: ["TEAM_CAPTAIN"],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 7,
};

it("loads the profile and saves trimmed names with the current version", async () => {
    localStorage.setItem("userId", profile.id);
    const update = vi.fn();
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}/${profile.id}`, () =>
            HttpResponse.json({ data: profile })
        ),
        http.put(`${apiUrl}${apiEndpoints.users}/${profile.id}/name`, async ({ request }) => {
            update(await request.json());
            return HttpResponse.json({ data: null });
        })
    );
    const onClose = vi.fn();
    const { user } = renderWithRouter(<ChangeNameModal isOpen onClose={onClose} />);

    const firstName = await screen.findByRole("textbox", { name: /Imi/ });
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("max-h-full", "min-w-0");
    expect(firstName).toHaveValue("Mock");
    await waitFor(() => expect(firstName).toBeEnabled());
    await user.clear(firstName);
    await user.type(firstName, "  Ada  ");
    const lastName = screen.getByRole("textbox", { name: /Nazwisko/ });
    await user.clear(lastName);
    await user.type(lastName, "  Nowak  ");
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

    await waitFor(() =>
        expect(update).toHaveBeenCalledWith({ nameFirst: "Ada", nameLast: "Nowak", version: 7 })
    );
    expect(onClose).toHaveBeenCalledOnce();
});

it("shows a session error and prevents saving when no account id is stored", async () => {
    const onClose = vi.fn();
    renderWithRouter(<ChangeNameModal isOpen onClose={onClose} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/Sesja wygas/);
    expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
});

it("keeps edited values visible after the API rejects a name update", async () => {
    localStorage.setItem("userId", profile.id);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}/${profile.id}`, () =>
            HttpResponse.json({ data: profile })
        ),
        http.put(
            `${apiUrl}${apiEndpoints.users}/${profile.id}/name`,
            () => new HttpResponse(null, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<ChangeNameModal isOpen onClose={vi.fn()} />);
    const firstName = await screen.findByRole("textbox", { name: /Imi/ });
    await waitFor(() => expect(firstName).toBeEnabled());
    await user.clear(firstName);
    await user.type(firstName, "Ada");
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie uda/);
    expect(firstName).toHaveValue("Ada");
});
