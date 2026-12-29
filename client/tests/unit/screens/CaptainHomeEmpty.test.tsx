import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import CaptainHomeScreen from "../../../src/screens/public/CaptainHomeScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));

it.each([
    ["TEAM_CAPTAIN", "Twoja drużyna"],
    ["TEAM_GUARDIAN", "Twoje drużyny"],
] as const)("wyświetla nagłówek konta %s przed dołączeniem do drużyny", async (role, title) => {
    storeSession({ id: "new-user", roles: [role], version: 1, createdAt: "", updatedAt: "" });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] }))
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    if (role === "TEAM_CAPTAIN") {
        expect(screen.getByText(/Nie masz jeszcze drużyny/)).toBeInTheDocument();
        expect(screen.queryByText(/Wygeneruj kod i przekaż/)).not.toBeInTheDocument();
        await user.click(await screen.findByRole("button", { name: "Utwórz nową drużynę" }));
        expect(screen.getByRole("dialog", { name: "Utwórz drużynę" })).toBeInTheDocument();
    } else {
        expect(screen.getByText(/Otrzymaj kod dołączenia od kapitana/)).toBeInTheDocument();
        expect(
            await screen.findByRole("heading", { name: "Dołącz do drużyny" })
        ).toBeInTheDocument();
    }
});

it("requires a school selection before creating a team", async () => {
    storeSession({
        id: "captain-new",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    let createRequests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.teams}`, () => {
            createRequests += 1;
            return HttpResponse.json({ data: {} }, { status: 201 });
        })
    );

    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Utwórz nową drużynę" }));
    await user.type(screen.getByLabelText("Nazwa drużyny"), "Drużyna testowa");
    await user.click(screen.getByRole("button", { name: "Utwórz drużynę" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wybierz szkołę z tabeli.");
    expect(createRequests).toBe(0);
});

it("lets the captain rename an existing mock team while registration is open", async () => {
    storeSession({
        id: "captain-1",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Stara nazwa",
        tier: "TIER_1",
        isCensored: false,
        createdAt: "",
        updatedAt: "",
        version: 7,
        teamCaptain: {
            id: "captain-1",
            nameFirst: "Ada",
            nameLast: "Nowak",
            email: "ada@example.test",
            censored: false,
            roles: ["TEAM_CAPTAIN"],
            createdAt: "",
            updatedAt: "",
            version: 1,
        },
        teamGuardian: null,
        teamMembers: [],
        joinCode: null,
    };
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [team] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "edition-1",
                        name: "Edycja",
                        state: "ACTIVE",
                        teamRegisterClose: "2099-01-01T00:00:00Z",
                    },
                ],
            })
        ),
        http.put(`${apiUrl}${apiEndpoints.teams}/team-1/name`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({ data: { ...team, name: String(payload.name) } });
        })
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Edytuj nazwę" }));
    const name = screen.getByLabelText("Nazwa drużyny");
    await user.clear(name);
    await user.type(name, "Nowa nazwa");
    await user.click(screen.getByRole("button", { name: "Zapisz nazwę" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Nazwa drużyny została zapisana.");
    expect(payload).toEqual({ name: "Nowa nazwa", version: 7 });
    expect(await screen.findByRole("heading", { name: "Nowa nazwa" })).toBeInTheDocument();
});

it("keeps the captain panel usable and reports a failed mocked team lookup", async () => {
    storeSession({
        id: "captain-error",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () =>
            HttpResponse.json({ detail: "Team service unavailable" }, { status: 503 })
        ),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] }))
    );
    renderWithRouter(<CaptainHomeScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Nie udało się pobrać wszystkich danych panelu drużyny."
    );
    expect(screen.getByRole("heading", { level: 1, name: "Twoja drużyna" })).toBeInTheDocument();
});

it("keeps the existing team visible and reports a failed join-code request", async () => {
    storeSession({
        id: "captain-1",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Mock team",
        tier: "TIER_1",
        isCensored: false,
        createdAt: "",
        updatedAt: "",
        version: 1,
        teamCaptain: {
            id: "captain-1",
            nameFirst: "Ada",
            nameLast: "Nowak",
            email: "ada@example.test",
            censored: false,
            roles: ["TEAM_CAPTAIN"],
            createdAt: "",
            updatedAt: "",
            version: 1,
        },
        teamGuardian: null,
        teamMembers: [],
        joinCode: null,
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [team] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "edition-1",
                        name: "Edycja",
                        state: "ACTIVE",
                        teamRegisterClose: "2099-01-01T00:00:00Z",
                    },
                ],
            })
        ),
        http.post(`${apiUrl}${apiEndpoints.teams}/team-1/new-join-code`, () =>
            HttpResponse.json({ detail: "Join code service unavailable" }, { status: 503 })
        )
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    expect(await screen.findByRole("heading", { name: "Mock team" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Wygeneruj kod" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wygenerować kodu.");
    expect(screen.getByRole("heading", { name: "Mock team" })).toBeInTheDocument();
});

it("rejects an empty member form without sending a member request", async () => {
    storeSession({
        id: "captain-1",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Mock team",
        tier: "TIER_1",
        isCensored: false,
        createdAt: "",
        updatedAt: "",
        version: 1,
        teamCaptain: {
            id: "captain-1",
            nameFirst: "Ada",
            nameLast: "Nowak",
            email: "ada@example.test",
            censored: false,
            roles: ["TEAM_CAPTAIN"],
            createdAt: "",
            updatedAt: "",
            version: 1,
        },
        teamGuardian: null,
        teamMembers: [],
        joinCode: null,
    };
    let memberRequests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [team] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "edition-1",
                        name: "Edycja",
                        state: "ACTIVE",
                        teamRegisterClose: "2030-01-01T00:00:00Z",
                    },
                ],
            })
        ),
        http.post(`${apiUrl}${apiEndpoints.teams}/team-1/member`, () => {
            memberRequests += 1;
            return HttpResponse.json({ data: {} }, { status: 201 });
        })
    );

    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Dodaj członka" }));
    await user.click(screen.getByRole("button", { name: "Dodaj osoby" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Wpisz imię i nazwisko przynajmniej jednej osoby."
    );
    expect(memberRequests).toBe(0);
});
