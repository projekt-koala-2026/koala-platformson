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

it("switches between many mocked public editions and renders the selected ranking", async () => {
    const editions = Array.from({ length: 28 }, (_, index) => ({
        id: `edition-${index}`,
        name: `Mock edition ${String(index).padStart(2, "0")} ${"extended edition label ".repeat(2)}`,
        state: index === 0 ? "ACTIVE" : "CLOSED",
    }));
    const rankingFor = (index: number) => ({
        rankingId: `ranking-${index}`,
        editionId: `edition-${index}`,
        etap1SeriesId: null,
        name: `Mock published ranking ${index}`,
        tier: "TIER_1",
        isPublic: true,
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: editions })),
        ...editions.map((_, index) =>
            http.get(`${apiUrl}${apiEndpoints.editionRankings(`edition-${index}`)}`, () =>
                HttpResponse.json({ data: [rankingFor(index)] })
            )
        ),
        ...editions.map((_, index) =>
            http.get(
                `${apiUrl}${apiEndpoints.ranking(`edition-${index}`, `ranking-${index}`)}`,
                () =>
                    HttpResponse.json({
                        data: [
                            {
                                id: `row-${index}`,
                                rankingId: `ranking-${index}`,
                                teamName: `Mock team from edition ${index}`,
                                hasQualifiedToNextEtap: true,
                                pointsAchived: 90 + index,
                                pointsMax: 100,
                                createdAt: "2026-01-01T00:00:00Z",
                                updatedAt: "2026-01-01T00:00:00Z",
                                version: 1,
                            },
                        ],
                        pagination: { pageNumber: 0, pageSize: 20, totalNumber: 1 },
                    })
            )
        )
    );

    const { user } = renderWithRouter(<RankingsPublicScreen />);
    const editionPicker = await screen.findByRole("button", { name: "Edycja" });
    expect(await screen.findByText("Mock published ranking 0")).toBeInTheDocument();
    expect(screen.getByText("Mock team from edition 0")).toBeInTheDocument();
    await user.click(editionPicker);
    const listbox = screen.getByRole("listbox", { name: "Edycja" });
    expect(listbox).toHaveClass("max-h-52", "overflow-auto");
    expect(within(listbox).getAllByRole("option")).toHaveLength(28);
    await user.click(within(listbox).getByRole("option", { name: /Mock edition 27/ }));

    expect(await screen.findByText("Mock published ranking 27")).toBeInTheDocument();
    expect(screen.getByText("Mock team from edition 27")).toBeInTheDocument();
    expect(screen.queryByText("Mock team from edition 0")).not.toBeInTheDocument();
});
