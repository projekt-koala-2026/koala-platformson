import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import RankingsScreen from "../../../src/screens/admin/RankingsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

it("shows a stable empty ranking state for a mocked active edition", async () => {
    const editionId = "edition-active";
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: editionId,
                        name: "Edycja KOALA z wyjątkowo długą nazwą do zawijania",
                        state: "ACTIVE",
                        teamRegisterOpen: "2026-01-01T10:00:00Z",
                        teamRegisterClose: "2026-02-01T10:00:00Z",
                        createdAt: "2026-01-01T00:00:00Z",
                        updatedAt: "2026-01-02T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.editionRankings(editionId)}`, () =>
            HttpResponse.json({ data: [] })
        ),
        http.get(`${apiUrl}${apiEndpoints.rankingSeries(editionId)}`, () =>
            HttpResponse.json({ data: [] })
        )
    );

    const { container } = renderWithRouter(<RankingsScreen />);

    expect(await screen.findByText(/Brak rankingów w wybranej edycji/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rankingi I etapu" })).toBeInTheDocument();
    expect(container.querySelector("main")).toHaveClass("app-admin-page");
    expect(screen.getByRole("button", { name: "Przelicz sumę I etapu" })).toBeDisabled();
});

it("keeps a large mocked ranking manageable on narrow and wide viewport presets", async () => {
    const editionId = "edition-scale";
    const rankingId = "ranking-scale";
    const rows = Array.from({ length: 137 }, (_, index) => ({
        id: `row-${index}`,
        teamName: `Drużyna z bardzo długą nazwą ${index} ${"KOALA ".repeat(4)}`,
        schoolName: `Szkoła ${index}`,
        schoolCity: "Poznań",
        pointsAchived: index % 20,
        pointsMax: 20,
        version: 1,
    }));
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [{ id: editionId, name: "Edycja skalowalności", state: "ACTIVE" }],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.editionRankings(editionId)}`, () =>
            HttpResponse.json({
                data: [
                    {
                        rankingId,
                        editionId,
                        name: "Ranking skali",
                        isPublic: false,
                        tier: "TIER_1",
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.rankingSeries(editionId)}`, () =>
            HttpResponse.json({ data: [] })
        ),
        http.get(`${apiUrl}${apiEndpoints.ranking(editionId, rankingId)}`, ({ request }) => {
            const page = Number(new URL(request.url).searchParams.get("PageNumber") ?? 0);
            const size = Number(new URL(request.url).searchParams.get("PageSize") ?? 20);
            return HttpResponse.json({
                data: rows.slice(page * size, (page + 1) * size),
                pagination: { pageNumber: page, pageSize: size, totalNumber: rows.length },
            });
        })
    );

    for (const width of [360, 768, 1440]) {
        window.innerWidth = width;
        const { container, unmount } = renderWithRouter(<RankingsScreen />);
        const table = await screen.findByRole("table");
        expect(container.querySelector("main")).toHaveClass("app-admin-page");
        expect(table.parentElement).toHaveClass("overflow-x-auto");
        expect(await screen.findByText(/Drużyna z bardzo długą nazwą 0/)).toBeInTheDocument();
        expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(21);
        unmount();
    }
});
