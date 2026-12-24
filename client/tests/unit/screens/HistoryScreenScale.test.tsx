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

it("scales the mobile archive tabs and filters a large mocked post archive by selected edition", async () => {
    const editions = Array.from({ length: 32 }, (_, index) => ({
        id: `edition-${index}`,
        name: `Mock edition ${String(index).padStart(2, "0")}`,
        state: "CLOSED",
        teamRegisterOpen: new Date(Date.UTC(2010 + index, 0, 1)).toISOString(),
        teamRegisterClose: new Date(Date.UTC(2010 + index, 11, 31)).toISOString(),
        createdAt: new Date(Date.UTC(2010 + index, 0, 1)).toISOString(),
        updatedAt: "2026-01-01T00:00:00Z",
        version: 1,
    }));
    const posts = Array.from({ length: 96 }, (_, index) => {
        const editionIndex = index % editions.length;
        return {
            id: `post-${index}`,
            editionId: editions[editionIndex].id,
            name: `Fallback ${index}`,
            contentJson: JSON.stringify({
                title_pl: `Archive post ${index}`,
                body_pl: `Mock archive body ${index}`,
            }),
            createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
            updatedAt: "2026-02-01T00:00:00Z",
            isVisible: true,
            isPinned: index === 31,
            version: 1,
        };
    });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "history-page",
                        name: "HISTORY_PAGE",
                        contentJson: JSON.stringify({ body_pl: "Mock history overview" }),
                        updatedAt: "2026-01-01T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: editions })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () => HttpResponse.json({ data: posts }))
    );

    const { user, unmount } = renderWithRouter(<HistoryScreen />);
    const tabs = await screen.findByRole("tablist", { name: "Edycje konkursu" });
    expect(tabs).toHaveClass("overflow-x-auto");
    expect(within(tabs).getAllByRole("tab")).toHaveLength(32);
    expect(within(tabs).getByRole("tab", { name: "Mock edition 31" })).toHaveAttribute(
        "aria-selected",
        "true"
    );

    const panel = screen.getByRole("tabpanel");
    const articles = within(panel).getAllByRole("article");
    expect(articles).toHaveLength(3);
    expect(
        within(articles[0]).getByRole("heading", { name: "Archive post 31" })
    ).toBeInTheDocument();
    expect(within(articles[0]).getByText("Przypięty")).toBeInTheDocument();
    expect(
        within(articles[1]).getByRole("heading", { name: "Archive post 95" })
    ).toBeInTheDocument();
    await user.click(within(tabs).getByRole("tab", { name: "Mock edition 00" }));
    expect(within(screen.getByRole("tabpanel")).getAllByRole("article")).toHaveLength(3);
    expect(
        within(screen.getByRole("tabpanel")).getByRole("heading", { name: "Archive post 0" })
    ).toBeInTheDocument();
    expect(within(panel).queryByText("Przypięty")).not.toBeInTheDocument();

    posts[31].isPinned = false;
    unmount();
    renderWithRouter(<HistoryScreen />);
    const refreshedPanel = within(await screen.findByRole("tabpanel"));
    expect(refreshedPanel.queryByText("Przypięty")).not.toBeInTheDocument();
    expect(refreshedPanel.getAllByRole("heading")[0]).toHaveTextContent("Archive post 95");
});
