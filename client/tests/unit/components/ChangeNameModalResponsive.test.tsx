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

it("administrator edytuje wskazane konto, nie własne, i otrzymuje aktualną wersję użytkownika", async () => {
    localStorage.setItem("userId", "administrator");
    const saved = vi.fn();
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}/${profile.id}`, () =>
            HttpResponse.json({ data: profile })
        ),
        http.put(`${apiUrl}${apiEndpoints.users}/${profile.id}/name`, async ({ request }) => {
            expect(await request.json()).toEqual({
                nameFirst: "Anna",
                nameLast: "User",
                version: 7,
            });
            return HttpResponse.json({ data: { ...profile, nameFirst: "Anna", version: 8 } });
        })
    );
    const { user } = renderWithRouter(
        <ChangeNameModal isOpen userId={profile.id} onSaved={saved} onClose={vi.fn()} />
    );
    const first = await screen.findByRole("textbox", { name: "Imię" });
    await waitFor(() => expect(first).toHaveValue("Mock"));
    expect(screen.getByText(`Konto: ${profile.email}`)).toBeInTheDocument();
    await user.clear(first);
    await user.type(first, "Anna");
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() =>
        expect(saved).toHaveBeenCalledWith(
            expect.objectContaining({ id: profile.id, nameFirst: "Anna", version: 8 })
        )
    );
});

it("po 409 blokuje zapis do wczytania bieżącej wersji konta", async () => {
    let version = 7;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}/${profile.id}`, () =>
            HttpResponse.json({ data: { ...profile, version } })
        ),
        http.put(`${apiUrl}${apiEndpoints.users}/${profile.id}/name`, () => {
            version = 8;
            return HttpResponse.json(
                { errorCode: "KOALA_RESOURCE_VERSION_CONFLICT" },
                { status: 409 }
            );
        })
    );
    const { user } = renderWithRouter(
        <ChangeNameModal isOpen userId={profile.id} onClose={vi.fn()} />
    );
    await waitFor(() =>
        expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeEnabled()
    );
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    const reload = await screen.findByRole("button", { name: "Wczytaj aktualne dane" });
    expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeDisabled();
    await user.click(reload);
    await waitFor(() =>
        expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeEnabled()
    );
});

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
    await waitFor(() => expect(firstName).toBeEnabled());
    expect(firstName).toHaveValue("Mock");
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
