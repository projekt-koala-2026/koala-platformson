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

it("renders a large mocked news feed responsively and filters hidden or inactive-edition posts", async () => {
    const postsUrl = `${apiUrl}${apiEndpoints.posts}`;
    const activeEditionUrl = `${apiUrl}${apiEndpoints.activeEdition}`;
    server.use(
        http.get(postsUrl, ({ request }) => {
            const url = new URL(request.url);
            expect(url.searchParams.get("ShowHidden")).toBe("false");
            return HttpResponse.json({
                data: Array.from({ length: 50 }, (_, index) => ({
                    id: `post-${index}`,
                    editionId: index === 49 ? "inactive-edition" : "active-edition",
                    name: `Fallback ${index}`,
                    contentJson: JSON.stringify({
                        title_pl: `Mock news ${String(index).padStart(2, "0")}`,
                        body_pl: `Mock body ${index}`,
                    }),
                    createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
                    updatedAt: "2026-02-01T00:00:00Z",
                    isVisible: index !== 48,
                    version: 1,
                })),
                pagination: { pageNumber: 0, pageSize: 100, totalNumber: 50 },
            });
        }),
        http.get(activeEditionUrl, () =>
            HttpResponse.json({
                data: {
                    id: "active-edition",
                    name: "Mock active edition",
                    state: "ACTIVE",
                    teamRegisterOpen: "2026-01-01T00:00:00Z",
                    teamRegisterClose: "2026-12-31T00:00:00Z",
                    createdAt: "2026-01-01T00:00:00Z",
                    updatedAt: "2026-01-01T00:00:00Z",
                    version: 1,
                },
            })
        )
    );

    renderWithRouter(<HomeScreen />);
    const feed = await screen.findByRole("region", { name: "Aktualności konkursu" });
    const articles = within(feed).getAllByRole("article");

    expect(articles).toHaveLength(48);
    expect(within(articles[0]).getByRole("heading", { name: "Mock news 47" })).toBeInTheDocument();
    expect(
        within(articles[articles.length - 1]).getByRole("heading", { name: "Mock news 00" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mock news 48" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mock news 49" })).not.toBeInTheDocument();
    expect(articles[0]).toHaveClass("p-5", "sm:p-8");
});
