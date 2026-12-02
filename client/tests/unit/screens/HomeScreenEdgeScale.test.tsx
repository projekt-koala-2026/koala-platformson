import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import HomeScreen from "../../../src/screens/public/HomeScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));

const postsUrl = `${apiUrl}${apiEndpoints.posts}`;
const activeEditionUrl = `${apiUrl}${apiEndpoints.activeEdition}`;
const activeEdition = {
    id: "active-edition",
    name: "Mock active edition",
    state: "ACTIVE",
    teamRegisterOpen: "2026-01-01T00:00:00Z",
    teamRegisterClose: "2026-12-31T00:00:00Z",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
};
const post = (index: number, overrides: Record<string, unknown> = {}) => ({
    id: `post-${index}`,
    editionId: activeEdition.id,
    name: `Fallback ${index}`,
    contentJson: JSON.stringify({ title_pl: `Mock news ${index}`, body_pl: `Mock body ${index}` }),
    createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    updatedAt: "2026-02-01T00:00:00Z",
    isVisible: true,
    version: 1,
    ...overrides,
});

it("explains the empty state when the active-edition endpoint returns not found", async () => {
    server.use(
        http.get(postsUrl, () => HttpResponse.json({ data: [] })),
        http.get(activeEditionUrl, () => new HttpResponse(null, { status: 404 }))
    );
    renderWithRouter(<HomeScreen />);

    expect(await screen.findByRole("heading", { name: "Brak aktualnoĹ›ci" })).toBeInTheDocument();
    expect(screen.getByText(/Nie rozpoczÄ™to jeszcze aktywnej edycji/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("shows the distinct empty state when the active edition has no visible posts", async () => {
    server.use(
        http.get(postsUrl, () =>
            HttpResponse.json({
                data: [post(1, { isVisible: false }), post(2, { editionId: "old" })],
            })
        ),
        http.get(activeEditionUrl, () => HttpResponse.json({ data: activeEdition }))
    );
    renderWithRouter(<HomeScreen />);

    expect(await screen.findByRole("heading", { name: "Brak aktualnoĹ›ci" })).toBeInTheDocument();
    expect(screen.getByText(/Dla trwajÄ…cej edycji nie opublikowano/)).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
});

it("renders and sorts a paginated 115-item mock news feed on responsive cards", async () => {
    const allPosts = Array.from({ length: 115 }, (_, index) => post(index));
    server.use(
        http.get(postsUrl, ({ request }) => {
            const url = new URL(request.url);
            expect(url.searchParams.get("ShowHidden")).toBe("false");
            const pageNumber = Number(url.searchParams.get("PageNumber"));
            const pageSize = Number(url.searchParams.get("PageSize"));
            return HttpResponse.json({
                data: allPosts.slice(pageNumber * pageSize, (pageNumber + 1) * pageSize),
                pagination: { pageNumber, pageSize, totalNumber: allPosts.length },
            });
        }),
        http.get(activeEditionUrl, () => HttpResponse.json({ data: activeEdition }))
    );
    renderWithRouter(<HomeScreen />);

    const feed = await screen.findByRole("region", { name: "AktualnoĹ›ci konkursu" });
    const articles = within(feed).getAllByRole("article");
    expect(articles).toHaveLength(115);
    expect(within(articles[0]).getByRole("heading", { name: "Mock news 114" })).toBeInTheDocument();
    expect(within(articles[114]).getByRole("heading", { name: "Mock news 0" })).toBeInTheDocument();
    expect(articles[0]).toHaveClass("p-5", "sm:p-8");
});
