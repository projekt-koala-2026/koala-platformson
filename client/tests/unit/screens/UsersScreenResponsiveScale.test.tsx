import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import UsersScreen from "../../../src/screens/admin/UsersScreen";
import type { User } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const mockUsers = (count: number): User[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `user-${index}`,
        email:
            index === 0
                ? `${"very-long-address-segment-".repeat(4)}@example.org`
                : `user${String(index).padStart(3, "0")}@example.org`,
        nameFirst: index === 0 ? "Żółć" : `Osoba${index}`,
        nameLast: `Testowa${index}`,
        roles: ["ORGANIZATION_EDITOR"],
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    }));

it("filters a large mocked user directory with Polish diacritics and wraps long contact details", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () =>
            HttpResponse.json({ data: mockUsers(120) })
        )
    );
    const { user } = renderWithRouter(<UsersScreen />);

    const search = await screen.findByRole("searchbox", { name: /Szukaj/ });
    expect(await screen.findAllByRole("article")).toHaveLength(120);
    expect(screen.getByText(/Wy/)).toHaveTextContent("120");
    const firstArticle = screen.getByRole("heading", { name: "Żółć Testowa0" }).closest("article")!;
    expect(within(firstArticle).getByText(/very-long-address-segment/)).toHaveClass("break-words");
    expect(firstArticle).toHaveClass("sm:p-6");

    await user.type(search, "zolc testowa0");
    expect(await screen.findAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Żółć Testowa0" })).toBeInTheDocument();
    expect(screen.getByText(/Wy/)).toHaveTextContent("1 z 120");
}, 15_000);

it("recovers from a name conflict by reloading the current user data", async () => {
    const account: User = {
        id: "user-edit",
        email: "edit@example.org",
        nameFirst: "Anna",
        nameLast: "Nowak",
        roles: ["ORGANIZATION_EDITOR"],
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [account] })),
        http.put(`${apiUrl}${apiEndpoints.users}/${account.id}/name`, () =>
            HttpResponse.json({ detail: "conflict" }, { status: 409 })
        ),
        http.get(`${apiUrl}${apiEndpoints.users}/${account.id}`, () =>
            HttpResponse.json({ data: { ...account, nameFirst: "Ania", version: 2 } })
        )
    );
    const { user } = renderWithRouter(<UsersScreen />);

    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    await user.clear(screen.getByLabelText("Imię"));
    await user.type(screen.getByLabelText("Imię"), "Agnieszka");
    await user.click(screen.getByRole("button", { name: /Zapisz imię/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wczytano aktualne dane konta");
    expect(screen.getByLabelText("Imię")).toHaveValue("Ania");
    expect(screen.getByLabelText("Nazwisko")).toHaveValue("Nowak");
});

it("validates an invite role and sends a normalized invitation", async () => {
    let payload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.users}`, async ({ request }) => {
            payload = await request.json();
            return new HttpResponse(null, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: /Zaproś użytkownika/ }));
    await user.type(screen.getByLabelText("E-mail"), "NEW.USER@EXAMPLE.ORG");
    await user.click(screen.getByRole("button", { name: /Wyślij zaproszenie/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wybierz wartość.");
    await user.click(screen.getByLabelText("edytor"));
    await user.click(screen.getByRole("button", { name: /Wyślij zaproszenie/ }));

    expect(await screen.findByRole("status")).toHaveTextContent("new.user@example.org");
    await waitFor(() =>
        expect(payload).toEqual({
            email: "new.user@example.org",
            userRoles: ["ORGANIZATION_EDITOR"],
        })
    );
});

it("rejects invalid names, unchanged names, and an empty role selection", async () => {
    const account: User = {
        id: "user-edit",
        email: "edit@example.org",
        nameFirst: "Anna",
        nameLast: "Nowak",
        roles: ["ORGANIZATION_EDITOR"],
        createdAt: "",
        updatedAt: "",
        version: 1,
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [account] }))
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));

    await user.click(screen.getByRole("button", { name: /Zapisz imi/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie wprowadzono");
    await user.clear(screen.getByLabelText("Imię"));
    await user.type(screen.getByLabelText("Imię"), "Jan123");
    await user.click(screen.getByRole("button", { name: /Zapisz imi/ }));
    expect(await screen.findByText(/bez cyfr i emoji/)).toBeInTheDocument();

    const editorRole = screen.getByLabelText("edytor");
    await user.click(editorRole);
    await user.click(screen.getByRole("button", { name: /Zapisz role/ }));
    expect(await screen.findByText("Wybierz co najmniej jedną rolę.")).toBeInTheDocument();
});

it("saves changed organizational roles and keeps team roles read only", async () => {
    const account: User = {
        id: "user-edit",
        email: "edit@example.org",
        nameFirst: "Anna",
        nameLast: "Nowak",
        roles: ["ORGANIZATION_EDITOR"],
        createdAt: "",
        updatedAt: "",
        version: 1,
    };
    let rolePayload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [account] })),
        http.put(`${apiUrl}${apiEndpoints.users}/${account.id}/roles`, async ({ request }) => {
            rolePayload = await request.json();
            return HttpResponse.json({
                data: {
                    ...account,
                    roles: ["ORGANIZATION_EDITOR", "ORGANIZATION_REVIEWER"],
                    version: 2,
                },
            });
        })
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    await user.click(screen.getByLabelText("recenzent"));
    await user.click(screen.getByRole("button", { name: /Zapisz role/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Zapisano role użytkownika.");
    expect(rolePayload).toEqual({
        userRoles: ["ORGANIZATION_EDITOR", "ORGANIZATION_REVIEWER"],
        version: 1,
    });
});

it("keeps team roles read only in the user editor", async () => {
    const guardian: User = {
        ...mockUsers(1)[0],
        id: "guardian",
        roles: ["TEAM_GUARDIAN"],
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [guardian] }))
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    expect(screen.getByText("Aktualne role")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Zapisz role/ })).not.toBeInTheDocument();
});

it("reports failed refresh and save requests after a name conflict", async () => {
    const account: User = {
        id: "user-edit",
        email: "edit@example.org",
        nameFirst: "Anna",
        nameLast: "Nowak",
        roles: ["ORGANIZATION_EDITOR"],
        createdAt: "",
        updatedAt: "",
        version: 1,
    };
    let saves = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [account] })),
        http.put(`${apiUrl}${apiEndpoints.users}/${account.id}/name`, () => {
            saves += 1;
            return saves === 1
                ? HttpResponse.json({ detail: "conflict" }, { status: 409 })
                : HttpResponse.json({ detail: "offline" }, { status: 503 });
        }),
        http.get(`${apiUrl}${apiEndpoints.users}/${account.id}`, () =>
            HttpResponse.json({ detail: "offline" }, { status: 503 })
        )
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: /Edytuj/ }));
    await user.clear(screen.getByLabelText("Nazwisko"));
    await user.type(screen.getByLabelText("Nazwisko"), "Kowalska");
    await user.click(screen.getByRole("button", { name: /Zapisz imi/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dane konta zmieniły się");

    await user.clear(screen.getByLabelText("Nazwisko"));
    await user.type(screen.getByLabelText("Nazwisko"), "Kowalski");
    await user.click(screen.getByRole("button", { name: /Zapisz imi/ }));
    expect(await screen.findByText("offline")).toBeInTheDocument();
});

it("removes a user after confirmation", async () => {
    const account = mockUsers(1)[0];
    localStorage.setItem("userId", "different-user");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [account] })),
        http.delete(
            `${apiUrl}${apiEndpoints.users}/${account.id}`,
            () => new HttpResponse(null, { status: 204 })
        )
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: /Usu/ }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(await screen.findByRole("status")).toHaveTextContent("Usunięto konto");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    confirm.mockRestore();
});

it("shows a clear empty state when a search has no matches in the mocked directory", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: mockUsers(40) }))
    );
    const { user } = renderWithRouter(<UsersScreen />);
    const search = await screen.findByRole("searchbox", { name: /Szukaj/ });
    await user.type(search, "missing user");

    expect(await screen.findByText(/Brak u/)).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.getByText(/Wy/)).toHaveTextContent("0 z 40");
});
