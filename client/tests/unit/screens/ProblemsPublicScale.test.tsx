import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

it("shows mock documents for the newest edition and keeps document rows usable on narrow screens", async () => {
    const editions = Array.from({ length: 28 }, (_, index) => ({
        id: `edition-${index}`,
        name: `Mock edition ${String(index).padStart(2, "0")}`,
        state: "CLOSED",
        teamRegisterOpen: new Date(Date.UTC(2000 + index, 0, 1)).toISOString(),
        teamRegisterClose: new Date(Date.UTC(2000 + index, 11, 31)).toISOString(),
        createdAt: new Date(Date.UTC(2000 + index, 0, 1)).toISOString(),
        updatedAt: "2026-01-01T00:00:00Z",
        version: 1,
    }));
    const problemsByEdition = Object.fromEntries(
        editions.map((edition) => [
            edition.id,
            Object.fromEntries(
                Array.from({ length: 6 }, (_, stageIndex) => [
                    `Stage ${stageIndex + 1}`,
                    Array.from({ length: 12 }, (_, fileIndex) => ({
                        id: `${edition.id}-${stageIndex}-${fileIndex}`,
                        title: `Mock PDF ${edition.id} ${stageIndex + 1}-${fileIndex + 1}`,
                        url: `/files/${edition.id}-${stageIndex}-${fileIndex}.pdf`,
                    })),
                ])
            ),
        ])
    );
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: editions })),
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "tasks-page",
                        name: "TASKS_PAGE",
                        contentJson: JSON.stringify({ problemsByEdition }),
                        updatedAt: "2026-01-01T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        )
    );

    const user = userEvent.setup();
    const { container } = renderWithRouter(<ProblemsPublicScreen />);
    const editionSelect = await screen.findByLabelText("Edycja konkursu");
    expect(editionSelect).toHaveValue("edition-27");
    expect(screen.getAllByRole("link", { name: /Mock PDF edition-27/ })).toHaveLength(72);
    const firstDocument = screen.getAllByRole("link", { name: /Mock PDF edition-27 1-1/ })[0];
    expect(firstDocument).toHaveClass("gap-4", "p-4", "sm:p-5");
    expect(firstDocument.querySelector("span.flex")).toHaveClass("min-w-0");
    expect(within(firstDocument).getByText("Otwórz PDF")).toHaveClass("hidden", "sm:block");
    expect(container.querySelectorAll("section[aria-labelledby^='stage-']")).toHaveLength(6);

    await user.selectOptions(editionSelect, "edition-0");
    expect(screen.getAllByRole("link", { name: /Mock PDF edition-0/ })).toHaveLength(72);
    expect(screen.queryByRole("link", { name: /Mock PDF edition-27/ })).not.toBeInTheDocument();
}, 15_000);
