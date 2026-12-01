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

it("keeps edition selection usable when many editions have no published rankings", async () => {
    const editions = Array.from({ length: 36 }, (_, index) => ({
        id: `edition-${index}`,
        name: `Mock edition ${String(index).padStart(2, "0")}`,
        state: index === 0 ? "ACTIVE" : "CLOSED",
    }));
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: editions })),
        ...editions.map((edition) =>
            http.get(`${apiUrl}${apiEndpoints.editionRankings(edition.id)}`, () =>
                HttpResponse.json({ data: [] })
            )
        )
    );

    const { user } = renderWithRouter(<RankingsPublicScreen />);
    expect(await screen.findByText(/Brak opublikowanych ranking/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edycja" }));
    const editionsList = screen.getByRole("listbox", { name: "Edycja" });
    expect(editionsList).toHaveClass("max-h-52", "overflow-auto");
    expect(within(editionsList).getAllByRole("option")).toHaveLength(36);
    await user.click(within(editionsList).getByRole("option", { name: "Mock edition 35" }));

    expect(await screen.findByText(/Brak opublikowanych ranking/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
});
