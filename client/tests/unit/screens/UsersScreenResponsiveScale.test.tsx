import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import UsersScreen from "../../../src/screens/admin/UsersScreen";
import type { User } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const mockUsers = (count: number): User[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `user-${index}`,
        email:
            index === 0
                ? `${"very-long-address-segment-".repeat(4)}@example.org`
                : `user${String(index).padStart(3, "0")}@example.org`,
        nameFirst: index === 0 ? "Żółć" : `Osoba${index}`,
        nameLast: `Testowa${index}`,
        roles: ["ORGANIZATION_EDITOR"],
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    }));

it("filters a large mocked user directory with Polish diacritics and wraps long contact details", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () =>
            HttpResponse.json({ data: mockUsers(120) })
        )
    );
    const { user } = renderWithRouter(<UsersScreen />);

    const search = await screen.findByRole("searchbox", { name: /Szukaj/ });
    expect(await screen.findAllByRole("article")).toHaveLength(120);
    expect(screen.getByText(/Wy/)).toHaveTextContent("120");
    const firstArticle = screen.getByRole("heading", { name: "Żółć Testowa0" }).closest("article")!;
    expect(within(firstArticle).getByText(/very-long-address-segment/)).toHaveClass("break-words");
    expect(firstArticle).toHaveClass("sm:p-6");

    await user.type(search, "zolc testowa0");
    expect(await screen.findAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Żółć Testowa0" })).toBeInTheDocument();
    expect(screen.getByText(/Wy/)).toHaveTextContent("1 z 120");
}, 15_000);

it("shows a clear empty state when a search has no matches in the mocked directory", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, () => HttpResponse.json({ data: mockUsers(40) }))
    );
    const { user } = renderWithRouter(<UsersScreen />);
    const search = await screen.findByRole("searchbox", { name: /Szukaj/ });
    await user.type(search, "missing user");

    expect(await screen.findByText(/Brak u/)).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.getByText(/Wy/)).toHaveTextContent("0 z 40");
});
