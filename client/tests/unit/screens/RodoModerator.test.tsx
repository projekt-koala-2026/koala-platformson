import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import AdminHeader from "../../../src/components/AdminHeader";
import AdminRodoScreen from "../../../src/screens/admin/AdminRodoScreen";
import AdminTeamsScreen from "../../../src/screens/admin/AdminTeamsScreen";
import PanelScreen from "../../../src/screens/admin/PanelScreen";
import UsersScreen from "../../../src/screens/admin/UsersScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { hasAnyRole, storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const moderator = "ORGANIZATION_RODO_MODERATOR" as const;
const session = (roles: ("ORGANIZATION_ADMIN" | "ORGANIZATION_EDITOR" | typeof moderator)[]) =>
    storeSession({
        id: "current",
        roles,
        version: 1,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
    });

it.each([
    [
        "ORGANIZATION_ADMIN",
        [
            "Start",
            "Użytkownicy",
            "Serie",
            "Przydzielanie recenzentów",
            "Odpowiedzi i oceny",
            "Rankingi",
        ],
    ],
    [
        "ORGANIZATION_EDITOR",
        ["Wpisy", "Regulamin", "Sponsorzy", "Zadania konkursowe", "Biblioteka plików"],
    ],
] as const)("wyświetla skróty w ustalonej kolejności dla %s", async (role, expected) => {
    session([role]);
    const navigate = vi.fn();
    const { user } = renderWithRouter(<AdminHeader navigate={navigate} />);
    const shortcuts = within(screen.getByRole("navigation", { name: "Nawigacja panelu" }));
    expect(shortcuts.getAllByRole("button").map((button) => button.textContent)).toEqual(expected);

    if (role === "ORGANIZATION_EDITOR") {
        await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
        const sidebar = within(screen.getByRole("navigation", { name: "Nawigacja" }));
        await user.click(sidebar.getByRole("button", { name: "Zadania konkursowe" }));
        expect(navigate).toHaveBeenCalledWith("/admin/competition-tasks");
    }
});

it("udostępnia moderatorowi tylko drużyny i RODO, bez uprawnień administratora", async () => {
    session([moderator]);
    const navigate = vi.fn();
    const { user } = renderWithRouter(<AdminHeader navigate={navigate} />);
    await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    const sidebar = screen.getByRole("navigation", { name: "Nawigacja" });
    expect(within(sidebar).getByRole("button", { name: "Drużyny" })).toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: "RODO" })).toBeInTheDocument();
    expect(within(sidebar).queryByRole("button", { name: "Użytkownicy" })).not.toBeInTheDocument();
    expect(hasAnyRole([moderator])).toBe(true);
    expect(hasAnyRole(["ORGANIZATION_ADMIN"])).toBe(false);
});

it("administrator bez roli moderatora nie otrzymuje odnośnika do RODO", async () => {
    session(["ORGANIZATION_ADMIN"]);
    const { user } = renderWithRouter(<AdminHeader navigate={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    const sidebar = screen.getByRole("navigation", { name: "Nawigacja" });
    expect(within(sidebar).queryByRole("button", { name: "RODO" })).not.toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: "Użytkownicy" })).toBeInTheDocument();
});

it("zaprasza moderatora i dołącza jego rolę do filtra listy użytkowników", async () => {
    session(["ORGANIZATION_ADMIN"]);
    let payload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            expect(new URL(request.url).searchParams.getAll("UserRoles")).toContain(moderator);
            return HttpResponse.json({ data: [] });
        }),
        http.post(`${apiUrl}${apiEndpoints.users}`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({ data: null }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<UsersScreen />);
    await user.click(screen.getByRole("button", { name: "Zaproś użytkownika" }));
    const dialog = screen.getByRole("dialog");
    await user.type(
        within(dialog).getByRole("textbox", { name: "E-mail" }),
        "moderator@koala.test"
    );
    await user.click(within(dialog).getByRole("checkbox", { name: "moderator RODO" }));
    await user.click(within(dialog).getByRole("button", { name: "Wyślij zaproszenie" }));
    await waitFor(() =>
        expect(payload).toEqual({ email: "moderator@koala.test", userRoles: [moderator] })
    );
});

it("administrator pobiera pełny widok drużyn ze wspólnego endpointu", async () => {
    session(["ORGANIZATION_ADMIN"]);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "team",
                        editionId: "ed",
                        schoolId: "school",
                        name: "Drużyna próbna",
                        tier: "TIER_1",
                        isCensored: false,
                        version: 1,
                        createdAt: "2026-01-01T00:00:00Z",
                        teamCaptain: null,
                        teamGuardian: null,
                        teamMembers: [],
                        joinCode: null,
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () =>
            HttpResponse.json({ data: [{ id: "school", nameFull: "Szkoła próbna" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [{ id: "ed", name: "Edycja próbna" }] })
        )
    );
    renderWithRouter(<AdminTeamsScreen />);
    expect(await screen.findByRole("cell", { name: "Drużyna próbna" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Członkowie" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Szczegóły" })).toBeInTheDocument();
});

it("podsumowanie admina używa wspólnej listy drużyn i nie odpytuje RODO", async () => {
    session(["ORGANIZATION_ADMIN"]);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [{ id: "ed", name: "Bieżąca edycja", state: "ACTIVE" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({ data: [{ id: "team", tier: "TIER_1" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.subeditions("ed")}`, () =>
            HttpResponse.json({ data: [] })
        )
    );
    renderWithRouter(<PanelScreen />);
    expect(await screen.findByRole("heading", { name: "Bieżąca edycja" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Podstawowa: 1, Średnia: 0" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Zgody RODO" })).not.toBeInTheDocument();
});

it("moderator przegląda dokument i zmienia status zgody z obiema wersjami", async () => {
    session([moderator]);
    const member = {
        teamMemberId: "member",
        teamId: "team",
        nameFist: "Jan",
        nameLast: "Testowy",
        rodoState: "RODO_UNVERIFIED",
        version: 3,
        rodoVersion: 4,
        updatedAt: "2026-01-01T00:00:00Z",
    };
    let payload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "team",
                        name: "Koale",
                        teamCaptain: null,
                        teamGuardian: null,
                        teamMembers: [member],
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team")}`, () =>
            HttpResponse.json({ data: [member] })
        ),
        http.put(`${apiUrl}${apiEndpoints.teamRodos("team")}/member/state`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({
                data: { ...member, version: 4, rodoVersion: 5, rodoState: "RODO_ACCEPTED" },
            });
        })
    );
    const { user } = renderWithRouter(<AdminRodoScreen />);
    await user.click(await screen.findByRole("button", { name: "Szczegóły" }));
    expect(screen.getByRole("link", { name: "Otwórz przesłany dokument" })).toHaveAttribute(
        "href",
        expect.stringContaining("/teams/team/rodos/member/file")
    );
    await user.click(screen.getByRole("button", { name: "Zatwierdź" }));
    await waitFor(() =>
        expect(payload).toEqual({ state: "RODO_ACCEPTED", version: 3, rodoVersion: 4 })
    );
    await waitFor(() =>
        expect(
            within(screen.getByRole("dialog")).queryByRole("button", { name: "Zatwierdź" })
        ).not.toBeInTheDocument()
    );
});

it.each(["ORGANIZATION_ADMIN", moderator] as const)(
    "rola %s zarządza uczestnikami w modalach i nie edytuje kapitana",
    async (role) => {
        session([role]);
        let members = [
            {
                teamMemberId: "member",
                teamId: "team",
                nameFist: "Anna",
                nameLast: "Nowak",
                version: 3,
                rodoState: "RODO_NONE",
                rodoVersion: null,
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-01T00:00:00Z",
            },
        ];
        const captain = {
            id: "captain",
            nameFirst: "Jan",
            nameLast: "Kapitan",
            email: "jan@koala.test",
            roles: ["TEAM_CAPTAIN"],
            version: 1,
        };
        const team = () => ({
            id: "team",
            name: "Koale",
            editionId: "ed",
            schoolId: "school",
            tier: "TIER_1",
            isCensored: false,
            version: 2,
            teamCaptain: captain,
            teamGuardian: null,
            teamMembers: members,
            joinCode: null,
        });
        let editPayload: unknown;
        server.use(
            http.get(`${apiUrl}${apiEndpoints.teams}`, () => HttpResponse.json({ data: [team()] })),
            http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
            http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
            http.put(
                `${apiUrl}${apiEndpoints.teamMember("team", "member")}`,
                async ({ request }) => {
                    editPayload = await request.json();
                    members = [{ ...members[0], nameLast: "Kowalska", version: 4 }];
                    return HttpResponse.json({ data: members });
                }
            ),
            http.post(`${apiUrl}${apiEndpoints.teamMembers("team")}`, async ({ request }) => {
                const body = (await request.json()) as { nameFirst: string; nameLast: string };
                members = [
                    ...members,
                    {
                        ...members[0],
                        teamMemberId: "new",
                        nameFist: body.nameFirst,
                        nameLast: body.nameLast,
                        version: 1,
                    },
                ];
                return HttpResponse.json({ data: members });
            }),
            http.delete(`${apiUrl}${apiEndpoints.teamMember("team", "new")}`, () => {
                members = members.filter((member) => member.teamMemberId !== "new");
                return HttpResponse.json({ data: null });
            })
        );
        const { user } = renderWithRouter(<AdminTeamsScreen />);
        await user.click(await screen.findByRole("button", { name: "Szczegóły" }));
        const captainSection = screen.getByRole("heading", { name: "Kapitan" }).closest("section")!;
        expect(within(captainSection).queryByRole("button")).not.toBeInTheDocument();
        if (role === "ORGANIZATION_ADMIN")
            expect(
                screen.queryByRole("button", { name: "Przejdź do zgód tej drużyny" })
            ).not.toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Edytuj" }));
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        const edit = screen.getByRole("dialog", { name: "Edytuj uczestnika" });
        await user.clear(within(edit).getByRole("textbox", { name: "Nazwisko" }));
        await user.type(within(edit).getByRole("textbox", { name: "Nazwisko" }), "Kowalska");
        await user.click(within(edit).getByRole("button", { name: "Zapisz" }));
        await screen.findByRole("dialog", { name: "Szczegóły drużyny" });
        expect(editPayload).toEqual({ nameFirst: "Anna", nameLast: "Kowalska", version: 3 });
        expect(screen.getByText("Anna Kowalska")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Dodaj uczestnika" }));
        const create = screen.getByRole("dialog", { name: "Dodaj uczestnika" });
        await user.type(within(create).getByRole("textbox", { name: "Imię" }), "Adam");
        await user.type(within(create).getByRole("textbox", { name: "Nazwisko" }), "Lis");
        await user.click(within(create).getByRole("button", { name: "Zapisz" }));
        await screen.findByRole("dialog", { name: "Szczegóły drużyny" });
        const addedRow = screen.getByText("Adam Lis").closest("li")!;
        await user.click(within(addedRow).getByRole("button", { name: "Usuń" }));
        const remove = screen.getByRole("dialog", { name: "Usuń uczestnika" });
        await user.click(within(remove).getByRole("button", { name: "Usuń uczestnika" }));
        await screen.findByRole("dialog", { name: "Szczegóły drużyny" });
        expect(screen.queryByText("Adam Lis")).not.toBeInTheDocument();
        expect(screen.getByText("Jan Kapitan")).toBeInTheDocument();
    }
);

it("nie zamyka formularza uczestnika po konflikcie i pozwala wczytać aktualne dane", async () => {
    session(["ORGANIZATION_ADMIN"]);
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "team",
                        name: "Koale",
                        teamCaptain: { id: "captain" },
                        teamGuardian: null,
                        teamMembers: [
                            {
                                teamMemberId: "member",
                                nameFist: "Anna",
                                nameLast: "Nowak",
                                version: 2,
                            },
                        ],
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.put(`${apiUrl}${apiEndpoints.teamMember("team", "member")}`, () =>
            HttpResponse.json({ errorCode: "KOALA_RESOURCE_VERSION_CONFLICT" }, { status: 409 })
        )
    );
    const { user } = renderWithRouter(<AdminTeamsScreen />);
    await user.click(await screen.findByRole("button", { name: "Szczegóły" }));
    await user.click(screen.getByRole("button", { name: "Edytuj" }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    await screen.findByRole("button", { name: "Wczytaj aktualne dane" });
    expect(screen.getByRole("textbox", { name: "Imię" })).toHaveValue("Anna");
    await user.click(screen.getByRole("button", { name: "Wczytaj aktualne dane" }));
    await screen.findByRole("dialog", { name: "Szczegóły drużyny" });
});

it("administrator przypisuje wybranego opiekuna i odpina go po potwierdzeniu", async () => {
    session(["ORGANIZATION_ADMIN"]);
    const person = {
        id: "guardian",
        nameFirst: "Piotr",
        nameLast: "Wójcik",
        email: "piotr@koala.test",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
    };
    let teamGuardian: typeof person | null = null;
    const team = () => ({
        id: "team",
        name: "Koale",
        version: 1,
        teamCaptain: { id: "captain" },
        teamGuardian,
        teamMembers: [],
    });
    let assigned = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}`, () => HttpResponse.json({ data: [team()] })),
        http.get(`${apiUrl}${apiEndpoints.teams}/team`, () => HttpResponse.json({ data: team() })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            expect(new URL(request.url).searchParams.getAll("UserRoles")).toEqual([
                "TEAM_GUARDIAN",
            ]);
            return HttpResponse.json({ data: [person] });
        }),
        http.put(`${apiUrl}${apiEndpoints.assignTeamGuardian("team", "guardian")}`, () => {
            assigned++;
            teamGuardian = person;
            return HttpResponse.json({ data: team() });
        }),
        http.delete(`${apiUrl}${apiEndpoints.teamGuardian("team")}`, () => {
            teamGuardian = null;
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderWithRouter(<AdminTeamsScreen />);
    await user.click(await screen.findByRole("button", { name: "Szczegóły" }));
    await user.click(screen.getByRole("button", { name: "Przypisz opiekuna" }));
    const dialog = screen.getByRole("dialog", { name: "Przypisz opiekuna" });
    expect(within(dialog).getByRole("button", { name: "Przypisz opiekuna" })).toBeDisabled();
    await user.click(
        await within(dialog).findByRole("radio", { name: "Piotr Wójcik (piotr@koala.test)" })
    );
    await user.click(within(dialog).getByRole("button", { name: "Przypisz opiekuna" }));
    await screen.findByRole("dialog", { name: "Szczegóły drużyny" });
    expect(assigned).toBe(1);
    expect(screen.getByText("Piotr Wójcik")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Odepnij opiekuna" }));
    await user.click(
        within(screen.getByRole("dialog", { name: "Odepnij opiekuna" })).getByRole("button", {
            name: "Odepnij opiekuna",
        })
    );
    await screen.findByRole("dialog", { name: "Szczegóły drużyny" });
    expect(screen.getByText("Nie przypisano")).toBeInTheDocument();
});

it("po błędzie listy opiekunów blokuje zapis i pozwala ponowić pobranie", async () => {
    session(["ORGANIZATION_ADMIN"]);
    let failed = true;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "team",
                        name: "Koale",
                        teamCaptain: { id: "captain" },
                        teamGuardian: null,
                        teamMembers: [],
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.users}`, () =>
            failed ? new HttpResponse(null, { status: 500 }) : HttpResponse.json({ data: [] })
        )
    );
    const { user } = renderWithRouter(<AdminTeamsScreen />);
    await user.click(await screen.findByRole("button", { name: "Szczegóły" }));
    await user.click(screen.getByRole("button", { name: "Przypisz opiekuna" }));
    await screen.findByText("Nie udało się pobrać opiekunów.");
    expect(screen.getByRole("button", { name: "Przypisz opiekuna" })).toBeDisabled();
    failed = false;
    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await screen.findByText(/Brak kont z rolą opiekuna/);
});
