import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ProblemsPublicScreen from "../../../src/screens/public/ProblemsPublicScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/KoalaIllustration", () => ({ default: () => null }));

const editionsUrl = `${apiUrl}${apiEndpoints.editions}`;
const pagesUrl = `${apiUrl}${apiEndpoints.staticPages}`;
const edition = {
    id: "edition-1",
    name: "Mock edition",
    state: "CLOSED",
    teamRegisterOpen: "2025-01-01T00:00:00Z",
    teamRegisterClose: "2025-06-01T00:00:00Z",
    createdAt: "2025-01-01T00:00:00Z",
    updatedAt: "2025-06-01T00:00:00Z",
    version: 1,
};
const taskPage = (contentJson: string) => ({
    id: "tasks-page",
    name: "TASKS_PAGE",
    contentJson,
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
});

it("shows the no-editions state when the mock API has no closed competitions", async () => {
    server.use(
        http.get(editionsUrl, () => HttpResponse.json({ data: [] })),
        http.get(pagesUrl, () => HttpResponse.json({ data: [taskPage("{}")] }))
    );
    renderWithRouter(<ProblemsPublicScreen />);

    expect(await screen.findByText(/Brak dostÄ™pnych edycji konkursu/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Edycja konkursu")).not.toBeInTheDocument();
});

it("keeps edition navigation and reports when the task document is missing", async () => {
    server.use(
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
        http.get(pagesUrl, () => HttpResponse.json({ data: [] }))
    );
    renderWithRouter(<ProblemsPublicScreen />);

    expect(await screen.findByRole("status")).toHaveTextContent(/Lista moĹĽe byÄ‡ niepeĹ‚na/);
    expect(screen.getByLabelText("Edycja konkursu")).toHaveValue("edition-1");
    expect(screen.getByRole("heading", { name: "Brak materiaĹ‚Ăłw" })).toBeInTheDocument();
});

it("shows an empty-material state for a selected mock edition with no stages", async () => {
    server.use(
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
        http.get(pagesUrl, () =>
            HttpResponse.json({ data: [taskPage(JSON.stringify({ problemsByEdition: {} }))] })
        )
    );
    renderWithRouter(<ProblemsPublicScreen />);

    expect(await screen.findByRole("heading", { name: "Brak materiaĹ‚Ăłw" })).toBeInTheDocument();
    expect(screen.getByText(/Dla wybranej edycji nie dodano/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
