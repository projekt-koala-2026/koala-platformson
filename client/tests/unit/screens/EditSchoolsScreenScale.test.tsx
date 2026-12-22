import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditSchoolsScreen from "../../../src/screens/admin/EditSchoolsScreen";
import type { ApiSchool } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const schools = (count: number): ApiSchool[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `school-${index}`,
        nameFull:
            index === 0
                ? `Szkoła Podstawowa im. ${"BardzoDługaNazwaBezSpacji".repeat(3)}`
                : `Liceum Ogólnokształcące w Mieście ${index}`,
        nameShort: `Szkoła ${index}`,
        state: "Wielkopolskie",
        city: `Poznań ${index}`,
        road: "Długa",
        building: String(index + 1),
        rspo: String(10000 + index),
        type: "Szkoła podstawowa",
        tier: "TIER_1",
        email: `school${index}@example.test`,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    }));

it("keeps a large mocked school registry searchable and opens its add form", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.schools}`, () =>
            HttpResponse.json({
                data: schools(120),
                pagination: { pageNumber: 0, pageSize: 500, totalNumber: 120 },
            })
        )
    );

    const { user, container } = renderWithRouter(<EditSchoolsScreen />);
    expect(await screen.findByText(/120 rekordów/)).toBeInTheDocument();
    expect(container.querySelector("main")).toHaveClass("app-admin-page");
    expect(await screen.findByText(/BardzoDługaNazwaBezSpacji/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dodaj szkołę" }));
    expect(await screen.findByRole("dialog", { name: "Dodaj szkołę" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Nazwa skrócona/ })).toBeRequired();
});
