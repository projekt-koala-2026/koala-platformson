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
                ? `SzkoĹ‚a Podstawowa im. ${"BardzoDĹ‚ugaNazwaBezSpacji".repeat(3)}`
                : `Liceum OgĂłlnoksztaĹ‚cÄ…ce w MieĹ›cie ${index}`,
        nameShort: `SzkoĹ‚a ${index}`,
        state: "Wielkopolskie",
        city: `PoznaĹ„ ${index}`,
        road: "DĹ‚uga",
        building: String(index + 1),
        rspo: String(10000 + index),
        type: "SzkoĹ‚a podstawowa",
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
    expect(
        await screen.findByText((_, el) => el?.textContent?.startsWith("120 rekord") ?? false)
    ).toBeInTheDocument();
    expect(container.querySelector("main")).toHaveClass("app-admin-page");
    expect(await screen.findByText(/BardzoD/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Dodaj szko/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(
        screen.getAllByLabelText(/Nazwa skr/).some((field) => field.hasAttribute("required"))
    ).toBe(true);
});

it("closes the CSV import dialog when cancelled", async () => {
    server.use(http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] })));
    const { user } = renderWithRouter(<EditSchoolsScreen />);
    await user.click(screen.getByRole("button", { name: /Importuj CSV/ }));
    expect(screen.getByRole("dialog", { name: "Importuj szkoły z CSV" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog", { name: "Importuj szkoły z CSV" })).not.toBeInTheDocument();
});
