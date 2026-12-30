import { fireEvent, screen, waitFor } from "@testing-library/react";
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

it("creates a team after selecting a school and normalizes its name", async () => {
    storeSession({
        id: "captain-new",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const school = {
        id: "school-1",
        nameFull: "Liceum Testowe",
        nameShort: "LT",
        rspo: "12345",
        state: "Mazowieckie",
        city: "Warszawa",
        road: "Testowa",
        building: "1",
        type: "HIGH_SCHOOL",
        tier: "TIER_1",
        email: "",
        createdAt: "",
        updatedAt: "",
        version: 1,
    };
    let payload: Record<string, unknown> | undefined;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [school] })),
        http.post(`${apiUrl}${apiEndpoints.teams}`, async ({ request }) => {
            payload = (await request.json()) as Record<string, unknown>;
            return HttpResponse.json({
                data: {
                    id: "team-new",
                    editionId: "edition-1",
                    schoolId: "school-1",
                    name: "Nowa ekipa",
                    tier: "TIER_1",
                    isCensored: false,
                    createdAt: "",
                    updatedAt: "",
                    version: 1,
                    teamCaptain: {
                        id: "captain-new",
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
                },
            });
        })
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Utwórz nową drużynę" }));
    await user.type(screen.getByLabelText("Nazwa drużyny"), "  Nowa ekipa  ");
    await user.click(await screen.findByText("Liceum Testowe"));
    await user.click(screen.getByRole("button", { name: "Utwórz drużynę" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Drużyna została utworzona.");
    expect(payload).toEqual({ name: "Nowa ekipa", schoolId: "school-1" });
});

it("validates partial member rows and successfully adds members", async () => {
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
    let requests = 0;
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
        http.post(`${apiUrl}${apiEndpoints.teams}/team-1/member`, () => {
            requests += 1;
            return HttpResponse.json({ data: {} }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Dodaj członka" }));
    await user.type(screen.getAllByLabelText("Imię")[0], "Jan");
    await user.click(screen.getByRole("button", { name: "Dodaj osoby" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Osoba 1 — nazwisko");
    expect(requests).toBe(0);
    await user.type(screen.getAllByLabelText("Nazwisko")[0], "Kowalski");
    await user.click(screen.getByRole("button", { name: "Dodaj osoby" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Dodano 1 osobę do drużyny.");
    expect(requests).toBe(1);
});

it("allows guardian to join with a normalized code and reports refresh failure", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Opiekowana",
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
    let requestedUrl = "";
    let refresh = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () =>
            ++refresh === 1
                ? HttpResponse.json({ data: [team] })
                : HttpResponse.json({ detail: "offline" }, { status: 503 })
        ),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () =>
            HttpResponse.json({ data: [{ teamMemberId: "captain-1", rodoState: "RODO_NONE" }] })
        ),
        http.post(`${apiUrl}${apiEndpoints.teams}/join/:code`, ({ params }) => {
            requestedUrl = String(params.code);
            return HttpResponse.json({ data: team });
        })
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.type(await screen.findByPlaceholderText("Kod dołączenia"), " ab-12 ");
    await user.click(screen.getByRole("button", { name: "Zaopiekuj się" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Dołączono do drużyny, ale nie udało się odświeżyć jej danych."
    );
    expect(requestedUrl).toBe("AB-12");
});

it("lets a guardian upload a member consent after all stages close", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Opiekowana",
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
        teamMembers: [
            {
                teamMemberId: "member-1",
                nameFist: "Jan",
                nameLast: "Kowalski",
                rodoState: "RODO_NONE",
                rodoVersion: null,
                createdAt: "",
                updatedAt: "",
                version: 1,
            },
        ],
        joinCode: null,
    };
    let uploaded = false;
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
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () =>
            HttpResponse.json({ data: [{ teamMemberId: "captain-1", rodoState: "RODO_NONE" }] })
        ),
        http.post(`${apiUrl}${apiEndpoints.teams}/team-1/rodos/member-1`, () => {
            uploaded = true;
            return new HttpResponse(null, { status: 204 });
        })
    );

    const { user } = renderWithRouter(<CaptainHomeScreen />);
    const uploads = await screen.findAllByLabelText("Zgoda RODO", { selector: "input" });
    const upload = uploads[1];
    await user.upload(upload, new File(["consent"], "zgoda.pdf", { type: "application/pdf" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Dokument RODO został zapisany.");
    expect(uploaded).toBe(true);
});

it("reports a failed RODO download for a guardian", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Opiekowana",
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
        teamMembers: [
            {
                teamMemberId: "member-1",
                nameFist: "Jan",
                nameLast: "Kowalski",
                rodoState: "RODO_UNVERIFIED",
                rodoVersion: 2,
                createdAt: "",
                updatedAt: "",
                version: 1,
            },
        ],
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
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () =>
            HttpResponse.json({ data: [{ teamMemberId: "captain-1", rodoState: "RODO_NONE" }] })
        ),
        http.get(
            `${apiUrl}${apiEndpoints.teams}/team-1/rodos/member-1/file`,
            () => new HttpResponse(null, { status: 503 })
        )
    );

    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Zgoda RODO" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać pliku RODO.");
});

it("retries captain RODO status and replaces the existing consent", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Opiekowana",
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
    let rodoLookups = 0;
    let replacementSent = false;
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
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () => {
            rodoLookups += 1;
            return rodoLookups === 1
                ? HttpResponse.json({ detail: "offline" }, { status: 503 })
                : HttpResponse.json({
                      data: [
                          {
                              teamMemberId: "captain-1",
                              rodoState: "RODO_UNVERIFIED",
                              rodoVersion: 4,
                          },
                      ],
                  });
        }),
        http.put(`${apiUrl}${apiEndpoints.teams}/team-1/rodos/captain-1/file`, () => {
            replacementSent = true;
            return new HttpResponse(null, { status: 204 });
        })
    );

    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Spróbuj ponownie" }));
    const replaceButton = await screen.findByRole("button", {
        name: "Zastąp zgodę RODO Ada Nowak",
    });
    expect(rodoLookups).toBe(2);
    await user.click(replaceButton);
    const replacementInput = document.getElementById("rodo-replace-captain-1") as HTMLInputElement;
    await user.upload(
        replacementInput,
        new File(["updated"], "nowa-zgoda.pdf", { type: "application/pdf" })
    );

    expect(await screen.findByRole("status")).toHaveTextContent("Dokument RODO został zapisany.");
    expect(replacementSent).toBe(true);
});

it("uploads captain RODO, handles download failure, and replaces a member consent", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Opiekowana",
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
        teamMembers: [
            {
                teamMemberId: "member-1",
                nameFist: "Jan",
                nameLast: "Kowalski",
                rodoState: "RODO_UNVERIFIED",
                rodoVersion: 3,
                createdAt: "",
                updatedAt: "",
                version: 1,
            },
        ],
        joinCode: null,
    };
    const uploaded: string[] = [];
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
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () =>
            HttpResponse.json({ data: [{ teamMemberId: "captain-1", rodoState: "RODO_NONE" }] })
        ),
        http.post(`${apiUrl}${apiEndpoints.teams}/team-1/rodos/captain-1`, () => {
            uploaded.push("captain");
            return new HttpResponse(null, { status: 204 });
        }),
        http.put(`${apiUrl}${apiEndpoints.teams}/team-1/rodos/member-1/file`, () => {
            uploaded.push("member-replacement");
            return new HttpResponse(null, { status: 204 });
        }),
        http.get(
            `${apiUrl}${apiEndpoints.teams}/team-1/rodos/captain-1/file`,
            () => new HttpResponse(null, { status: 503 })
        )
    );

    const { user } = renderWithRouter(<CaptainHomeScreen />);
    const uploadInputs = await screen.findAllByLabelText("Zgoda RODO", { selector: "input" });
    await user.upload(
        uploadInputs[0],
        new File(["captain"], "captain.pdf", { type: "application/pdf" })
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Dokument RODO został zapisany.");

    const captainDownload = screen.getAllByRole("button", { name: "Zgoda RODO", exact: true })[0];
    await user.click(captainDownload);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać pliku RODO.");

    await user.upload(
        document.getElementById("rodo-replace-member-1") as HTMLInputElement,
        new File(["replacement"], "replacement.pdf", { type: "application/pdf" })
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Dokument RODO został zapisany.");
    expect(uploaded).toEqual(["captain", "member-replacement"]);
});

it("removes a member after confirmation while registration is open", async () => {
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
        name: "Kapitanowana",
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
        teamMembers: [
            {
                teamMemberId: "member-1",
                nameFist: "Jan",
                nameLast: "Kowalski",
                rodoState: "RODO_NONE",
                createdAt: "",
                updatedAt: "",
                version: 1,
            },
        ],
        joinCode: null,
    };
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    let removed = false;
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
        http.delete(`${apiUrl}${apiEndpoints.teams}/team-1/member/member-1`, () => {
            removed = true;
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: /Usuń z drużyny/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(
        "Członek został usunięty z drużyny."
    );
    expect(removed).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
});

it("switches between captain teams and restores the original name when editing is canceled", async () => {
    storeSession({
        id: "captain-1",
        roles: ["TEAM_CAPTAIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const makeTeam = (id: string, name: string) => ({
        id,
        editionId: "edition-1",
        schoolId: "school-1",
        name,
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
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () =>
            HttpResponse.json({
                data: [makeTeam("team-1", "Pierwsza"), makeTeam("team-2", "Druga")],
            })
        ),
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
        )
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);

    await screen.findByRole("heading", { name: "Pierwsza" });
    await user.click(screen.getByRole("button", { name: "Wyświetlana drużyna" }));
    await user.click(screen.getByRole("option", { name: "Druga" }));
    expect(await screen.findByRole("heading", { name: "Druga" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edytuj nazwę" }));
    const name = screen.getByLabelText("Nazwa drużyny");
    await user.clear(name);
    await user.type(name, "Tymczasowa");
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.getByRole("heading", { name: "Druga" })).toBeInTheDocument();
});

it("rejects an invalid consent, reports upload failure, and downloads an existing consent", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-1",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Opiekowana",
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
        teamMembers: [
            {
                teamMemberId: "member-1",
                nameFist: "Jan",
                nameLast: "Kowalski",
                rodoState: "RODO_UNVERIFIED",
                rodoVersion: 3,
                createdAt: "",
                updatedAt: "",
                version: 1,
            },
        ],
        joinCode: null,
    };
    const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectUrl = vi.fn(() => "blob:rodo-test");
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectUrl });
    const clickLink = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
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
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () =>
            HttpResponse.json({ data: [{ teamMemberId: "captain-1", rodoState: "RODO_NONE" }] })
        ),
        http.post(`${apiUrl}${apiEndpoints.teams}/team-1/rodos/member-1/file`, () =>
            HttpResponse.json({ detail: "upload failed" }, { status: 503 })
        ),
        http.get(`${apiUrl}${apiEndpoints.teams}/team-1/rodos/member-1/file`, () =>
            HttpResponse.arrayBuffer(new Uint8Array([37, 80, 68, 70]), {
                headers: { "Content-Type": "application/pdf" },
            })
        )
    );

    try {
        const { user } = renderWithRouter(<CaptainHomeScreen />);
        await screen.findByText("Jan Kowalski");
        await screen.findByRole("button", { name: /Zastąp zgodę RODO Jan/ });
        const replacement = document.getElementById("rodo-replace-member-1") as HTMLInputElement;
        fireEvent.change(replacement, {
            target: { files: [new File(["bad"], "invalid.txt", { type: "text/plain" })] },
        });
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Wybierz plik PDF, JPG, PNG lub WebP"
        );
        fireEvent.change(replacement, {
            target: { files: [new File(["good"], "valid.pdf", { type: "application/pdf" })] },
        });
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie udało się zapisać dokumentu RODO."
        );

        await user.click(screen.getAllByRole("button", { name: "Zgoda RODO", exact: true })[0]);
        await waitFor(() => expect(createObjectUrl).toHaveBeenCalledOnce());
        expect(clickLink).toHaveBeenCalledOnce();
    } finally {
        clickLink.mockRestore();
        if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
        else Reflect.deleteProperty(URL, "createObjectURL");
        if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
        else Reflect.deleteProperty(URL, "revokeObjectURL");
    }
});

it("lets a guardian join a team from the no-team panel", async () => {
    storeSession({
        id: "guardian-1",
        roles: ["TEAM_GUARDIAN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team = {
        id: "team-joined",
        editionId: "edition-1",
        schoolId: "school-1",
        name: "Dołączona",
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
    let joined = false;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () =>
            HttpResponse.json({ data: joined ? [team] : [] })
        ),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })),
        http.post(`${apiUrl}${apiEndpoints.teams}/join/:code`, () => {
            joined = true;
            return HttpResponse.json({ data: team });
        }),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.subeditions("edition-1")}`, () =>
            HttpResponse.json({ data: [{ id: "stage-1", state: "CLOSED" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-joined")}`, () =>
            HttpResponse.json({ data: [{ teamMemberId: "captain-1", rodoState: "RODO_NONE" }] })
        )
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.type(await screen.findByPlaceholderText("Kod dołączenia"), " xy-99 ");
    await user.click(screen.getByRole("button", { name: /Dołącz/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Dołączono do drużyny.");
    expect(await screen.findByRole("heading", { name: "Dołączona" })).toBeInTheDocument();
});

it("deletes a team after captain confirmation", async () => {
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
        name: "Do usunięcia",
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
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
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
        http.delete(
            `${apiUrl}${apiEndpoints.teams}/team-1`,
            () => new HttpResponse(null, { status: 204 })
        )
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    await user.click(await screen.findByRole("button", { name: "Usuń drużynę" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Drużyna została usunięta.");
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
});
