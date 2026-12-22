import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import UsersScreen from "../../../src/screens/admin/UsersScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it("wyświetla dane i podpisane akcje oraz szuka po nazwisku i mailu bez polskich znaków", async () => {
    const users = [
        { id: "u1", nameFirst: "Łucja", nameLast: "Żółć", email: "lucja@koala.test" },
        { id: "u2", nameFirst: null, nameLast: null, email: "zaproszona@koala.test" },
    ].map((user) => ({ ...user, roles: ["ORGANIZATION_EDITOR"], version: 1 }));
    let requests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => {
            requests++;
            return HttpResponse.json({ data: users });
        })
    );
    const { user } = renderWithRouter(<UsersScreen />);
    const heading = await screen.findByRole("heading", { name: "Łucja Żółć" });
    const card = heading.closest("article")!;
    expect(within(card).getByText("lucja@koala.test")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Edytuj" })).toBeVisible();
    expect(within(card).getByRole("button", { name: "Usuń" })).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Szukaj użytkownika" });
    fireEvent.change(search, { target: { value: "  ZOLC lucja  " } });
    expect(heading).toBeInTheDocument();
    expect(
        screen.queryByRole("heading", { name: "zaproszona@koala.test" })
    ).not.toBeInTheDocument();
    await user.clear(search);
    fireEvent.change(search, { target: { value: "zaproszona@" } });
    expect(screen.getByRole("heading", { name: "zaproszona@koala.test" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Łucja Żółć" })).not.toBeInTheDocument();
    await user.clear(search);
    fireEvent.change(search, { target: { value: "nieistniejaca" } });
    expect(screen.getByText("Brak użytkowników pasujących do wyszukiwania.")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "lucja" } });
    expect(await screen.findAllByRole("article")).toHaveLength(1);
    expect(requests).toBe(1);
}, 15_000);

it("filtruje przez API wszystkie sześć ról i zachowuje wyszukiwanie", async () => {
    const roles = [
        "ORGANIZATION_ADMIN",
        "ORGANIZATION_EDITOR",
        "ORGANIZATION_REVIEWER",
        "ORGANIZATION_RODO_MODERATOR",
        "TEAM_CAPTAIN",
        "TEAM_GUARDIAN",
    ];
    const labels = ["administrator", "edytor", "recenzent", "moderator RODO", "kapitan", "opiekun"];
    const users = roles.map((role, i) => ({
        id: `u${i}`,
        nameFirst: "Anna",
        nameLast: `Osoba${i}`,
        email: `anna${i}@koala.test`,
        roles: [role],
        version: 1,
    }));
    const requests: string[][] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            const selected = new URL(request.url).searchParams.getAll("UserRoles");
            requests.push(selected);
            return HttpResponse.json({
                data: users.filter(
                    (user) => !selected.length || selected.some((role) => user.roles.includes(role))
                ),
            });
        })
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await screen.findByRole("heading", { name: "Anna Osoba0" });
    expect(requests[0]).toEqual([]);
    const search = screen.getByRole("searchbox", { name: "Szukaj użytkownika" });
    await user.type(search, "anna");
    for (let i = 0; i < roles.length; i++) {
        await user.click(screen.getByRole("button", { name: "Rola" }));
        await user.click(screen.getByRole("option", { name: labels[i] }));
        await screen.findByRole("heading", { name: `Anna Osoba${i}` });
        expect(screen.getAllByRole("article")).toHaveLength(1);
        expect(requests[requests.length - 1]).toEqual([roles[i]]);
        expect(search).toHaveValue("anna");
    }
    await user.click(screen.getByRole("button", { name: "Rola" }));
    await user.click(screen.getByRole("option", { name: "Wszystkie role" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(6));
    expect(requests[requests.length - 1]).toEqual([]);
});

it("zapisuje role z aktualną wersją konta po zmianie nazwiska w tym samym oknie", async () => {
    const person = {
        id: "mixed",
        email: "anna@koala.test",
        nameFirst: "Anna",
        nameLast: "Nowak",
        roles: ["ORGANIZATION_EDITOR"],
        version: 5,
    };
    let payload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: [person] })),
        http.put(`${apiUrl}${apiEndpoints.users}/mixed/name`, async ({ request }) => {
            expect(await request.json()).toEqual({
                nameFirst: "Anna",
                nameLast: "Kowalska",
                version: 5,
            });
            return HttpResponse.json({ data: { ...person, nameLast: "Kowalska", version: 6 } });
        }),
        http.put(`${apiUrl}${apiEndpoints.users}/mixed/roles`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({
                data: {
                    ...person,
                    nameLast: "Kowalska",
                    roles: ["ORGANIZATION_REVIEWER"],
                    version: 7,
                },
            });
        })
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(await screen.findByRole("button", { name: "Edytuj" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nazwisko" }), {
        target: { value: "Kowalska" },
    });
    await user.click(screen.getByRole("button", { name: "Zapisz imię i nazwisko" }));
    await screen.findByRole("heading", { name: "Anna Kowalska" });
    expect(screen.getByRole("dialog", { name: "Edytuj użytkownika" })).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: "edytor" }));
    await user.click(screen.getByRole("checkbox", { name: "recenzent" }));
    await user.click(screen.getByRole("button", { name: "Zapisz role" }));
    await waitFor(() =>
        expect(payload).toEqual({
            userRoles: ["ORGANIZATION_REVIEWER"],
            version: 6,
        })
    );
});
