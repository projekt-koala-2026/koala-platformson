import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import RankingsPublicScreen from "../../../src/screens/public/RankingsPublicScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));

const edition = {
    id: "edition-current",
    name: "Mock 2026",
    state: "ACTIVE",
    teamRegisterOpen: "2026-01-01T00:00:00Z",
    teamRegisterClose: "2027-01-01T00:00:00Z",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
};
const stages = ["stage-1", "stage-2"];

it("aggregates and orders a large mocked ranking while keeping its table horizontally scrollable", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.subeditions(edition.id)}`, () =>
            HttpResponse.json({
                data: stages.map((id, index) => ({
                    id,
                    editionId: edition.id,
                    name: `Mock stage ${index + 1}`,
                    answerOpen: "2026-01-01T00:00:00Z",
                    answerClose: "2026-02-01T00:00:00Z",
                    state: "CLOSED",
                    createdAt: "2026-01-01T00:00:00Z",
                    updatedAt: "2026-01-01T00:00:00Z",
                    version: 1,
                })),
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.rankings}`, ({ request }) => {
            const stage = new URL(request.url).searchParams.get("subeditionId");
            return HttpResponse.json({
                data: Array.from({ length: 72 }, (_, index) => ({
                    teamName: `Mock team ${String(index + 1).padStart(3, "0")}`,
                    subeditionId: stage,
                    totalScore: 150 - index + (stage === stages[1] ? 50 : 0),
                    maxScore: 200,
                    tier: index % 2 === 0 ? "TIER_1" : "TIER_2",
                    latestUpdatedAt: "2026-02-01T00:00:00Z",
                })),
            });
        })
    );

    renderWithRouter(<RankingsPublicScreen />);
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");

    expect(rows).toHaveLength(73);
    expect(within(rows[1]).getByText("Mock team 001")).toBeInTheDocument();
    expect(within(rows[1]).getByText("350 / 400")).toBeInTheDocument();
    expect(within(rows[72]).getByText("Mock team 072")).toBeInTheDocument();
    expect(table.parentElement).toHaveClass("overflow-x-auto");
});
