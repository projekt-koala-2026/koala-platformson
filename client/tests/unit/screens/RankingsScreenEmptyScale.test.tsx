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
