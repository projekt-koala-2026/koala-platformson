import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import RuleScreen from "../../../src/screens/public/RuleScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));

const staticPagesUrl = `${apiUrl}${apiEndpoints.staticPages}`;
const rulePage = (body: string) => ({
    id: "rules-page",
    name: "RULES_PAGE",
    contentJson: JSON.stringify({ body_pl: body }),
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
});

it("keeps a wide mocked rules table inside the responsive document card", async () => {
    const headings = Array.from({ length: 32 }, (_, index) => `Rule column ${index + 1}`);
    const values = headings.map((_, index) => `Mock rule value ${index + 1}`);
    const markdown = [
        `| ${headings.join(" | ")} |`,
        `| ${headings.map(() => "---").join(" | ")} |`,
        `| ${values.join(" | ")} |`,
    ].join("\n");
    server.use(http.get(staticPagesUrl, () => HttpResponse.json({ data: [rulePage(markdown)] })));
    const { container } = renderWithRouter(<RuleScreen />);

    const table = await screen.findByRole("table");
    expect(screen.getAllByRole("columnheader")).toHaveLength(32);
    expect(screen.getByRole("cell", { name: "Mock rule value 32" })).toBeInTheDocument();
    expect(table.parentElement).toHaveClass("max-w-full", "overflow-x-auto");
    expect(table.closest("article")).toHaveClass("p-5", "sm:p-8");
    expect(container.querySelector(".markdown-body")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pobierz PDF" })).toBeEnabled();
});

it("renders a long mocked rules document without dropping later sections", async () => {
    const markdown = Array.from(
        { length: 80 },
        (_, index) =>
            `## Mock rule section ${String(index + 1).padStart(2, "0")}\n\nRule details ${index + 1}.`
    ).join("\n\n");
    server.use(http.get(staticPagesUrl, () => HttpResponse.json({ data: [rulePage(markdown)] })));
    renderWithRouter(<RuleScreen />);

    expect(
        await screen.findByRole("heading", { level: 2, name: "Mock rule section 01" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(80);
    expect(screen.getByText("Rule details 80.")).toBeInTheDocument();
});

it("shows the unpublished state for a mock rules page with blank Markdown", async () => {
    server.use(http.get(staticPagesUrl, () => HttpResponse.json({ data: [rulePage("   ")] })));
    renderWithRouter(<RuleScreen />);

    expect(await screen.findByText(/Regulamin nie zosta/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pobierz PDF" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("shows an accessible error when the rules API is unavailable", async () => {
    server.use(http.get(staticPagesUrl, () => new HttpResponse(null, { status: 503 })));
    renderWithRouter(<RuleScreen />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie uda/);
    expect(screen.queryByRole("button", { name: "Pobierz PDF" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Regulamin nie zosta/)).not.toBeInTheDocument();
});
