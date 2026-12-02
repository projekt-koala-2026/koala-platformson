import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import CapitanTasksScreen from "../../../src/screens/public/CapitanTasksScreen";
import type { ApiTeam } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));
vi.mock("../../../src/components/CaptainTasksPanel", () => ({
    default: ({ team }: { team: ApiTeam }) => <p role="status">Mock panel: {team.name}</p>,
}));

const currentCaptain = "captain-current";
const teamsUrl = `${apiUrl}${apiEndpoints.teams}/me`;
const team = (id: string, captainId: string, name: string): ApiTeam => ({
    id,
    editionId: "edition-1",
    schoolId: "school-1",
    name,
    tier: "TIER_1",
    isCensored: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
    teamCaptain: {
        id: captainId,
        nameFirst: "Mock",
        nameLast: "Captain",
        email: `${captainId}@example.org`,
        censored: false,
        roles: ["TEAM_CAPTAIN"],
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    },
    teamGuardian: null,
    teamMembers: [],
    joinCode: null,
});

const renderCaptainTasks = () => {
    localStorage.setItem("userId", currentCaptain);
    return renderWithRouter(<CapitanTasksScreen />);
};

it("selects the team owned by the current captain from a mocked multi-team response", async () => {
    server.use(
        http.get(teamsUrl, () =>
            HttpResponse.json({
                data: [
                    team("team-other", "captain-other", "Other mock team"),
                    team("team-current", currentCaptain, "Current mock team"),
                ],
            })
        )
    );
    renderCaptainTasks();

    expect(await screen.findByRole("status")).toHaveTextContent("Mock panel: Current mock team");
    expect(screen.queryByText("Mock panel: Other mock team")).not.toBeInTheDocument();
});

it("finds the captain team on a later page of a large mocked team list", async () => {
    const requestedPages: number[] = [];
    const allTeams = Array.from({ length: 121 }, (_, index) =>
        team(`team-${index}`, `captain-${index}`, `Mock team ${index}`)
    );
    allTeams[120] = team("team-current", currentCaptain, "Current paged team");
    server.use(
        http.get(teamsUrl, ({ request }) => {
            const page = Number(new URL(request.url).searchParams.get("PageNumber"));
            requestedPages.push(page);
            return HttpResponse.json({
                data: allTeams.slice(page * 50, (page + 1) * 50),
                pagination: { pageNumber: page, pageSize: 50, totalNumber: 121 },
            });
        })
    );
    renderCaptainTasks();

    expect(await screen.findByRole("status")).toHaveTextContent("Mock panel: Current paged team");
    expect(requestedPages).toEqual([0, 1, 2]);
});

it("shows a clear error when no returned team belongs to the current captain", async () => {
    server.use(
        http.get(teamsUrl, () =>
            HttpResponse.json({ data: [team("team-other", "captain-other", "Other team")] })
        )
    );
    renderCaptainTasks();

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie znaleziono dru/);
    expect(screen.queryByText(/Mock panel:/)).not.toBeInTheDocument();
});

it("reports an API failure without attempting to render a team panel", async () => {
    server.use(http.get(teamsUrl, () => new HttpResponse(null, { status: 500 })));
    renderCaptainTasks();

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie udaĹ‚o siÄ™ pobraÄ‡ dru/);
    expect(screen.queryByText(/Mock panel:/)).not.toBeInTheDocument();
});
