import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import KoalicjaScreen from "../../../src/screens/public/KoalicjaScreen";
import type { ApiKoalicjant } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));

const mockPeople = (count: number): ApiKoalicjant[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `person-${index}`,
        nameFirst: index === 0 ? "A very long mock first name" : `Mock${index}`,
        nameLast: `Collaborator${index}`,
        email: `person${index}@example.org`,
        contentJson: JSON.stringify({
            koalicjant_profile_image_url: `/people/${index}.png`,
            body_pl: `Mock biography ${index} ${"background and experience ".repeat(4)}`,
        }),
        isVisible: index === 0 || index % 5 !== 0,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    }));

const peopleUrl = `${apiUrl}${apiEndpoints.koalicjants}`;

it("filters hidden profiles and keeps a large mock people grid responsive", async () => {
    server.use(http.get(peopleUrl, () => HttpResponse.json({ data: mockPeople(45) })));
    const { container } = renderWithRouter(<KoalicjaScreen />);

    const articles = await screen.findAllByRole("article");
    expect(articles).toHaveLength(37);
    expect(
        screen.getByRole("heading", { name: /A very long mock first name/ })
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mock5 Collaborator5" })).not.toBeInTheDocument();
    const first = screen
        .getByRole("heading", { name: /A very long mock first name/ })
        .closest("article")!;
    expect(first).toHaveClass("flex-col", "sm:flex-row", "sm:p-6");
    expect(within(first).getByRole("img")).toHaveAttribute("loading", "lazy");
    expect(within(first).getByText(/Mock biography 0/)).toHaveClass(
        "whitespace-pre-line",
        "[overflow-wrap:anywhere]"
    );
    expect(container.querySelector("main section")).toHaveClass("grid-cols-1", "md:grid-cols-2");
});

it("shows the unpublished state when the mocked coalition list is empty", async () => {
    server.use(http.get(peopleUrl, () => HttpResponse.json({ data: [] })));
    renderWithRouter(<KoalicjaScreen />);

    expect(await screen.findByText(/Lista koalicjantĂłw nie zosta/)).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
});

it("shows a separate load warning when the coalition API fails", async () => {
    server.use(http.get(peopleUrl, () => new HttpResponse(null, { status: 500 })));
    renderWithRouter(<KoalicjaScreen />);

    expect(await screen.findByRole("status")).toHaveTextContent(/Nie uda/);
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.queryByText(/Lista koalicjantĂłw nie zosta/)).not.toBeInTheDocument();
});
