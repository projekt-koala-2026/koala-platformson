import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import SessionsScreen from "../../../src/screens/SessionsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const mockSessions = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
        sessionId: `mock-session-${String(index).padStart(3, "0")}`,
        userId: "mock-user",
        state: index % 2 === 0 ? "ACTIVE" : "INACTIVE",
        createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
        updatedAt: "2026-01-01T00:00:00Z",
        expiresAt: "2099-01-01T00:00:00Z",
    }));

it("paginates a large mocked session list in a horizontally scrollable table", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ data: mockSessions(47) })
        )
    );
    const { user } = renderWithRouter(<SessionsScreen area="team" />);
    const table = await screen.findByRole("table");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(within(table).getAllByRole("row")).toHaveLength(21);
    expect(screen.getByText(/Strona 1 z 3/)).toBeInTheDocument();
    expect(screen.getByText("mock-session-046")).toBeInTheDocument();
    expect(screen.queryByText("mock-session-026")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Następna" }));
    expect(screen.getByText(/Strona 2 z 3/)).toBeInTheDocument();
    expect(screen.getByText("mock-session-026")).toBeInTheDocument();
    expect(screen.queryByText("mock-session-046")).not.toBeInTheDocument();
});

it("loads active sessions through the active filter and bounds the table to one page", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ data: mockSessions(60) })
        ),
        http.get(`${apiUrl}${apiEndpoints.activeSessions}`, () =>
            HttpResponse.json({
                data: mockSessions(14).map((session) => ({ ...session, state: "ACTIVE" })),
            })
        )
    );
    const { user } = renderWithRouter(<SessionsScreen area="team" />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Wyświetlane sesje" }));
    await user.click(screen.getByRole("option", { name: "Aktywne sesje" }));

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(15);
    expect(screen.getByText(/Strona 1 z 1/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Następna" })).toBeDisabled();
});
