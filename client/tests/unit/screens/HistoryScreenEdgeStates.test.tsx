import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import HistoryScreen from "../../../src/screens/public/HistoryScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));

const editionsUrl = `${apiUrl}${apiEndpoints.editions}`;
const postsUrl = `${apiUrl}${apiEndpoints.posts}`;
const pagesUrl = `${apiUrl}${apiEndpoints.staticPages}`;
const edition = {
    id: "edition-1",
    name: "Mock archive edition",
    state: "CLOSED",
    teamRegisterOpen: "2025-01-01T00:00:00Z",
    teamRegisterClose: "2025-06-01T00:00:00Z",
    createdAt: "2025-01-01T00:00:00Z",
    updatedAt: "2025-06-01T00:00:00Z",
    version: 1,
};
const mockPosts = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
        id: `post-${index}`,
        editionId: edition.id,
        name: `Fallback ${index}`,
        contentJson: JSON.stringify({
            title_pl: `Mock archive item ${index}`,
            body_pl: `Mock archive body ${index}`,
        }),
        createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
        updatedAt: "2026-02-01T00:00:00Z",
        isVisible: true,
        version: 1,
    }));

it("keeps archive posts available and warns when the mock history page is missing", async () => {
    server.use(
        http.get(pagesUrl, () => HttpResponse.json({ data: [] })),
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
        http.get(postsUrl, () => HttpResponse.json({ data: mockPosts(4) }))
    );
    renderWithRouter(<HistoryScreen />);

    expect(await screen.findByRole("status")).toHaveTextContent(/wszystkich danych/);
    expect(screen.getAllByRole("article")).toHaveLength(4);
    expect(screen.getByText(/Historia konkursu nie zosta/)).toBeInTheDocument();
});

it("shows the empty archive state after selecting an edition without posts", async () => {
    const secondEdition = { ...edition, id: "edition-2", name: "Mock empty edition" };
    server.use(
        http.get(pagesUrl, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "history-page",
                        name: "HISTORY_PAGE",
                        contentJson: JSON.stringify({ body_pl: "Mock history" }),
                        updatedAt: "2026-01-01T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition, secondEdition] })),
        http.get(postsUrl, () => HttpResponse.json({ data: mockPosts(2) }))
    );
    const { user } = renderWithRouter(<HistoryScreen />);
    const tabs = await screen.findByRole("tablist", { name: "Edycje konkursu" });
    await user.click(within(tabs).getByRole("tab", { name: "Mock empty edition" }));

    expect(await screen.findByText(/Brak wpisĂłw dla tej edycji/)).toBeInTheDocument();
    expect(within(screen.getByRole("tabpanel")).queryByRole("article")).not.toBeInTheDocument();
});

it("renders a large selected-edition archive in newest-first order", async () => {
    server.use(
        http.get(pagesUrl, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "history-page",
                        name: "HISTORY_PAGE",
                        contentJson: JSON.stringify({ body_pl: "Mock overview" }),
                        updatedAt: "2026-01-01T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
        http.get(postsUrl, () => HttpResponse.json({ data: mockPosts(60) }))
    );
    renderWithRouter(<HistoryScreen />);

    const archive = await screen.findByRole("tabpanel");
    const items = within(archive).getAllByRole("article");
    expect(items).toHaveLength(60);
    expect(
        within(items[0]).getByRole("heading", { name: "Mock archive item 59" })
    ).toBeInTheDocument();
    expect(
        within(items[59]).getByRole("heading", { name: "Mock archive item 0" })
    ).toBeInTheDocument();
    expect(items[0]).toHaveClass("p-5", "sm:p-6");
});
