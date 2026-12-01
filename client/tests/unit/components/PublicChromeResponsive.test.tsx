import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import PublicFooter from "../../../src/components/PublicFooter";
import PublicHeader from "../../../src/components/PublicHeader";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it("keeps public navigation usable at mobile widths while retaining a desktop nav breakpoint", () => {
    renderWithRouter(<PublicHeader navigate={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Otwórz nawigację" })).toBeInTheDocument();
    const desktopNav = screen.getByRole("navigation", { name: "Główna nawigacja" });
    expect(desktopNav).toHaveClass("hidden", "header-shortcuts");
    expect(desktopNav.querySelectorAll("button")).toHaveLength(6);
});

it("renders many mocked sponsors in grouped, responsive, lazy-loaded logo strips", async () => {
    const sponsors = Array.from({ length: 48 }, (_, index) => ({
        id: `sponsor-${index}`,
        name: `Mock sponsor ${String(index).padStart(2, "0")}`,
        contentJson: JSON.stringify({
            sponsor_type: index % 2 ? "sponsor" : "organizer",
            sponsor_logo_image_url: `/images/sponsor-${index}.png`,
            sponsor_web_url: `https://sponsor-${index}.test`,
        }),
        isVisible: true,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        version: 1,
    }));
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => HttpResponse.json({ data: sponsors }))
    );
    const { container } = renderWithRouter(<PublicFooter />);

    expect(await screen.findAllByRole("img", { name: /^Mock sponsor/ })).toHaveLength(48);
    expect(screen.getByRole("region", { name: "Logotypy: Organizatorzy" })).toHaveClass(
        "min-w-0",
        "flex-1",
        "overflow-x-auto"
    );
    expect(container.querySelectorAll('img[loading="lazy"]')).toHaveLength(48);
    expect(
        container.querySelectorAll('a[target="_blank"][rel="noopener noreferrer"]')
    ).toHaveLength(48);
});
