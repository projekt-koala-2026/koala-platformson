import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";
import NotificationProvider from "../../../src/components/NotificationProvider";
import { LoadingProvider } from "../../../src/contexts/LoadingContext";
import SessionsScreen from "../../../src/screens/SessionsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));
vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const session = {
    sessionId: "session-1",
    userId: "user-1",
    state: "ACTIVE",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    expiresAt: "2099-01-01T00:00:00Z",
};
const Route = () => <output aria-label="Current route">{useLocation().pathname}</output>;
const setup = () => {
    const user = userEvent.setup();
    return {
        user,
        ...render(
            <LoadingProvider>
                <NotificationProvider>
                    <MemoryRouter>
                        <SessionsScreen area="team" />
                        <Route />
                    </MemoryRouter>
                </NotificationProvider>
            </LoadingProvider>
        ),
    };
};

it("refreshes the session list and cancels a pending action", async () => {
    let requests = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () => {
            requests += 1;
            return HttpResponse.json({ data: [session] });
        })
    );
    const { user } = setup();
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Odśwież" }));
    await waitFor(() => expect(requests).toBe(2));
    await user.click(
        within(screen.getByRole("row", { name: /session-1/ })).getByRole("button", {
            name: "Dezaktywuj",
        })
    );
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("deletes all sessions and navigates to login", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () => HttpResponse.json({ data: [session] })),
        http.delete(
            `${apiUrl}${apiEndpoints.allSessions}`,
            () => new HttpResponse(null, { status: 204 })
        )
    );
    const { user } = setup();
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Usuń wszystkie sesje" }));
    await user.click(screen.getByRole("button", { name: "Potwierdź" }));
    await waitFor(() => expect(screen.getByLabelText("Current route")).toHaveTextContent("/login"));
});

it("navigates to login when checking the current session returns unauthorized", async () => {
    localStorage.setItem("userId", "user-1");
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sessions}`, () => HttpResponse.json({ data: [session] })),
        http.delete(
            `${apiUrl}${apiEndpoints.session(session.sessionId)}`,
            () => new HttpResponse(null, { status: 204 })
        ),
        http.get(`${apiUrl}${apiEndpoints.users}/user-1`, () =>
            HttpResponse.json({}, { status: 401 })
        )
    );
    const { user } = setup();
    await screen.findByRole("table");
    await user.click(
        within(screen.getByRole("row", { name: /session-1/ })).getByRole("button", { name: "Usuń" })
    );
    await user.click(screen.getByRole("button", { name: "Potwierdź" }));
    await waitFor(() => expect(screen.getByLabelText("Current route")).toHaveTextContent("/login"));
    expect(localStorage.getItem("userId")).toBeNull();
});
