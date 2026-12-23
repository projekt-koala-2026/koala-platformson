import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditProblemsScreen from "../../../src/screens/admin/EditProblemsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

it("loads the mocked archived-edition materials and presents a responsive empty state", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isAdmin: true }));
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "edition-archived",
                        name: "Archiwalna edycja konkursu KOALA — bardzo długa nazwa",
                        state: "CLOSED",
                        teamRegisterOpen: "2025-01-01T10:00:00Z",
                        teamRegisterClose: "2025-02-01T10:00:00Z",
                        createdAt: "2025-01-01T00:00:00Z",
                        updatedAt: "2025-02-01T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "tasks-page",
                        name: "TASKS_PAGE",
                        contentJson: JSON.stringify({}),
                        updatedAt: "2026-01-01T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        )
    );

    const { container } = renderWithRouter(<EditProblemsScreen />);
    expect(await screen.findByText(/Brak dokumentów dla wybranej edycji/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Poprzednie zadania" })).toBeInTheDocument();
    expect(container.querySelector("main")).toHaveClass("app-admin-page");
    expect(screen.getByRole("combobox")).toHaveValue("edition-archived");
    expect(
        screen.getByRole("option", { name: /Archiwalna edycja konkursu KOALA/ })
    ).toBeInTheDocument();
});
