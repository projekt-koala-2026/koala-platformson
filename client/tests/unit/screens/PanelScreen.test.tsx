import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import PanelScreen from "../../../src/screens/admin/PanelScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const edition = { id: "edition-1", name: "Edycja testowa", state: "ACTIVE", hasTaskFile: false };
const series = (id: string, state: string, answerOpen = "2026-01-01T10:00:00Z") => ({
    id,
    editionId: edition.id,
    name: id,
    state,
    answerOpen,
    answerClose: "2026-06-01T10:00:00Z",
    version: 1,
});

it("builds an active-edition overview with RODO and reviewer conflict metrics", async () => {
    storeSession({
        id: "admin",
        roles: ["ORGANIZATION_ADMIN", "ORGANIZATION_RODO_MODERATOR"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    const team1 = { id: "team-1", tier: "TIER_1", teamGuardian: null };
    const team2 = { id: "team-2", tier: "TIER_2", teamGuardian: { id: "guardian" } };
    const active = series("series-active", "ACTIVE");
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({ data: [team1, team2] })
        ),
        http.get(`${apiUrl}${apiEndpoints.subeditions(edition.id)}`, () =>
            HttpResponse.json({
                data: [active, series("series-late", "INACTIVE", "2020-01-01T00:00:00Z")],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-1")}`, () =>
            HttpResponse.json({
                data: [{ rodoState: "RODO_UNVERIFIED" }, { rodoState: "RODO_ACCEPTED" }],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.teamRodos("team-2")}`, () =>
            HttpResponse.json({
                data: [{ rodoState: "RODO_REJECTED" }, { rodoState: "RODO_NONE" }],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.competitionTasks(edition.id, active.id)}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "task-1",
                        name: "Zadanie",
                        isPrimarySchoolTask: true,
                        isSecondarySchoolTask: true,
                        taskPartDtos: [{ id: "part-1" }],
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.taskReviewProgress("task-1")}`, () =>
            HttpResponse.json({
                data: {
                    totalSubmissions: 2,
                    unassigned: 1,
                    incomplete: 1,
                    pairs: [],
                },
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.taskSubmissions("task-1")}`, () =>
            HttpResponse.json({
                data: [
                    { review1Score: true, review2Score: false },
                    { review1Score: true, review2Score: null },
                ],
            })
        )
    );

    renderWithRouter(<PanelScreen />);

    expect(await screen.findByRole("heading", { name: "Edycja testowa" })).toBeInTheDocument();
    expect(screen.getByText(/Drużyny bez opiekunów/)).toHaveTextContent("1");
    expect(screen.getByText(/złożone/)).toBeInTheDocument();
    expect(screen.getByText(/potwierdzone/)).toBeInTheDocument();
    expect(screen.getByText(/odrzucone/)).toBeInTheDocument();
    expect(screen.getByText(/brakuje/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("series-late");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "75");
    expect(screen.getByText(/Odpowiedzi bez pe\u0142nego przydzia\u0142u/)).toHaveTextContent("2");
    expect(screen.getByText(/konflikt w ocenach/)).toBeInTheDocument();
});

it("shows the no-edition state after retrying a failed summary request", async () => {
    storeSession({
        id: "admin",
        roles: ["ORGANIZATION_ADMIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    let editionCalls = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => {
            editionCalls += 1;
            return editionCalls === 1
                ? HttpResponse.json({ detail: "offline" }, { status: 503 })
                : HttpResponse.json({ data: [] });
        })
    );
    const { user } = renderWithRouter(<PanelScreen />);
    await user.click(await screen.findByRole("button", { name: /Spróbuj ponownie/ }));
    expect(await screen.findByText(/Brak aktywnej edycji/)).toBeInTheDocument();
    expect(editionCalls).toBe(2);
});

it("reports incomplete summary data instead of treating it as zero", async () => {
    storeSession({
        id: "admin",
        roles: ["ORGANIZATION_ADMIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.teams}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.subeditions(edition.id)}`, () =>
            HttpResponse.json({ detail: "offline" }, { status: 503 })
        )
    );
    renderWithRouter(<PanelScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Nie udało się pobrać kompletnego podsumowania"
    );
});
