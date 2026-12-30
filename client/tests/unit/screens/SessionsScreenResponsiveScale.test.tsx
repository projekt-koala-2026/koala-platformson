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

const bottomPagination = () =>
    within(screen.getByRole("navigation", { name: "Strony sesji — pod wynikami" }));

it("paginates a large mocked session list in a horizontally scrollable table", async () => {
    let requests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () => {
            requests += 1;
            return HttpResponse.json({ data: mockSessions(47) });
        })
    );
    const { user } = renderWithRouter(<SessionsScreen area="team" />);
    const table = await screen.findByRole("table");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(within(table).getAllByRole("row")).toHaveLength(21);
    expect(screen.getAllByText(/Strona 1 z 3/)).toHaveLength(2);
    expect(screen.getByText("mock-session-046")).toBeInTheDocument();
    expect(screen.queryByText("mock-session-026")).not.toBeInTheDocument();

    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    expect(screen.getAllByText(/Strona 2 z 3/)).toHaveLength(2);
    expect(screen.getByText("mock-session-026")).toBeInTheDocument();
    expect(screen.queryByText("mock-session-046")).not.toBeInTheDocument();
    await user.click(
        within(screen.getByRole("navigation", { name: "Strony sesji — nad wynikami" })).getByRole(
            "button",
            { name: "Na stronie" }
        )
    );
    await user.click(screen.getByRole("option", { name: "30" }));
    expect(within(table).getAllByRole("row")).toHaveLength(31);
    expect(screen.getByText("mock-session-046")).toBeInTheDocument();
    expect(bottomPagination().getByRole("button", { name: "Na stronie" })).toHaveTextContent("30");
    expect(requests).toBe(1);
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
    expect(screen.getAllByText(/Strona 1 z 1/)).toHaveLength(2);
    expect(bottomPagination().getByRole("button", { name: "Następna" })).toBeDisabled();
});

it("shows API errors and an empty state without rendering a broken table", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ detail: "Sesje są chwilowo niedostępne." }, { status: 503 })
        )
    );
    renderWithRouter(<SessionsScreen area="organization" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sesje są chwilowo niedostępne.");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("confirms deletion of one session, verifies the account and refreshes the list", async () => {
    localStorage.setItem("userId", "mock-user");
    const calls: string[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ data: mockSessions(1) })
        ),
        http.delete(`${apiUrl}${apiEndpoints.session("mock-session-000")}`, () => {
            calls.push("delete");
            return new HttpResponse(null, { status: 204 });
        }),
        http.get(`${apiUrl}${apiEndpoints.users}/mock-user`, () => {
            calls.push("verify");
            return HttpResponse.json({ data: { id: "mock-user" } });
        })
    );
    const { user } = renderWithRouter(<SessionsScreen area="team" />);
    await screen.findByRole("table");
    await user.click(
        within(screen.getByRole("row", { name: /mock-session-000/ })).getByRole("button", {
            name: "Usuń",
        })
    );
    expect(screen.getByRole("dialog", { name: "Usuń sesję" })).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Potwierdź" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Usunięto sesję.");
    expect(calls).toEqual(["delete", "verify"]);
});

it("keeps the confirmation open and reports a failed revocation", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ data: mockSessions(1) })
        ),
        http.delete(`${apiUrl}${apiEndpoints.session("mock-session-000")}`, () =>
            HttpResponse.json({ detail: "Nie można usunąć sesji." }, { status: 409 })
        )
    );
    const { user } = renderWithRouter(<SessionsScreen area="team" />);
    await screen.findByRole("table");
    await user.click(
        within(screen.getByRole("row", { name: /mock-session-000/ })).getByRole("button", {
            name: "Usuń",
        })
    );
    const dialog = screen.getByRole("dialog", { name: "Usuń sesję" });
    await user.click(within(dialog).getByRole("button", { name: "Potwierdź" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie można usunąć sesji.");
    expect(screen.getByRole("dialog", { name: "Usuń sesję" })).toBeInTheDocument();
});
