import { screen, waitFor, within } from "@testing-library/react";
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
const edition = { id: "edition-current", name: "Mock 2026", state: "ACTIVE" };
const bottomPagination = () =>
    within(screen.getByRole("navigation", { name: "Strony wyników — pod wynikami" }));

it("pokazuje kapitanowi komunikat o ukrytych punktach także poza stroną jego drużyny", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isCaptain: true }));
    try {
        const rankingId = "ranking";
        const own = {
            id: "own",
            teamId: "team",
            teamName: "Moja drużyna",
            isPointsCensored: true,
            pointsAchived: null,
            pointsMax: 10,
        };
        const other = { id: "other", teamName: "Inna drużyna", pointsAchived: 8, pointsMax: 10 };
        server.use(
            http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
                HttpResponse.json({ data: [edition] })
            ),
            http.get(`${apiUrl}${apiEndpoints.editionRankings(edition.id)}`, () =>
                HttpResponse.json({
                    data: [
                        {
                            rankingId,
                            editionId: edition.id,
                            name: "Ranking",
                            isPublic: true,
                            tier: "TIER_1",
                        },
                    ],
                })
            ),
            http.get(`${apiUrl}${apiEndpoints.ranking(edition.id, rankingId)}`, ({ request }) =>
                HttpResponse.json({
                    data: new URL(request.url).searchParams.has("OwnTeamOnly") ? [own] : [other],
                })
            )
        );
        renderWithRouter(<RankingsPublicScreen />);
        expect(await screen.findByText(/Punkty Twojej drużyny są ukryte/)).toBeVisible();
        expect(screen.getByText("Inna drużyna")).toBeVisible();
        expect(screen.queryByText("Moja drużyna")).not.toBeInTheDocument();
    } finally {
        localStorage.removeItem("userRoles");
    }
});

it("pages a large published ranking from the API while keeping its table horizontally scrollable", async () => {
    const pages: number[] = [];
    const sizes: number[] = [];
    const ranking = {
        rankingId: "ranking-total",
        editionId: edition.id,
        etap1SeriesId: null,
        name: "Suma I etapu",
        tier: "TIER_1",
        isPublic: true,
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
        http.get(`${apiUrl}${apiEndpoints.editionRankings(edition.id)}`, () =>
            HttpResponse.json({
                data: [
                    ranking,
                    { ...ranking, rankingId: "private", name: "Niepubliczny", isPublic: false },
                ],
            })
        ),
        http.get(
            `${apiUrl}${apiEndpoints.ranking(edition.id, ranking.rankingId)}`,
            ({ request }) => {
                const query = new URL(request.url).searchParams;
                const page = Number(query.get("PageNumber"));
                const size = Number(query.get("PageSize"));
                pages.push(page);
                sizes.push(size);
                return HttpResponse.json({
                    data: Array.from({ length: Math.min(size, 72 - page * size) }, (_, i) => {
                        const index = page * size + i;
                        return {
                            id: `row-${index}`,
                            rankingId: ranking.rankingId,
                            teamName: `Mock team ${String(index + 1).padStart(3, "0")}`,
                            pointsAchived: 350 - index,
                            pointsMax: 400,
                            hasQualifiedToNextEtap: false,
                        };
                    }),
                    pagination: { pageNumber: page, pageSize: size, totalNumber: 72 },
                });
            }
        )
    );
    const { user } = renderWithRouter(<RankingsPublicScreen />);
    const table = await screen.findByRole("table");
    let rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(21);
    expect(within(rows[1]).getByText("Mock team 001")).toBeInTheDocument();
    expect(within(rows[1]).getByText("350 / 400")).toBeInTheDocument();
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(bottomPagination().getByRole("button", { name: "Poprzednia" })).toBeDisabled();
    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    await screen.findByText("Mock team 021");
    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    await screen.findByText("Mock team 041");
    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    await screen.findByText("Mock team 072");
    rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(13);
    await waitFor(() =>
        expect(bottomPagination().getByRole("button", { name: "Następna" })).toBeDisabled()
    );
    expect(pages).toEqual([0, 1, 2, 3]);
    await user.click(
        within(screen.getByRole("navigation", { name: "Strony wyników — nad wynikami" })).getByRole(
            "button",
            { name: "Na stronie" }
        )
    );
    await user.click(screen.getByRole("option", { name: "30" }));
    await screen.findByText("Mock team 001");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(31);
    expect(bottomPagination().getByRole("button", { name: "Na stronie" })).toHaveTextContent("30");
    expect(pages).toEqual([0, 1, 2, 3, 0]);
    expect(sizes).toEqual([20, 20, 20, 20, 30]);
    await user.click(screen.getByRole("button", { name: "Ranking serii lub suma I etapu" }));
    expect(screen.queryByRole("option", { name: /Niepubliczny/ })).not.toBeInTheDocument();
});
