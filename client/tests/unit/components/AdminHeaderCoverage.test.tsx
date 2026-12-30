import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import AdminHeader from "../../../src/components/AdminHeader";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { getStoredUserId, storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const login = () =>
    storeSession({
        id: "admin-1",
        roles: ["ORGANIZATION_ADMIN"],
        version: 1,
        createdAt: "",
        updatedAt: "",
    });

it("navigates from the brand and desktop shortcut, and opens and closes password dialog", async () => {
    login();
    const navigate = vi.fn();
    const { user } = renderWithRouter(<AdminHeader navigate={navigate} />, {
        initialEntries: ["/admin/users"],
    });

    await user.click(screen.getByRole("button", { name: "Przejdź na stronę główną panelu" }));
    expect(navigate).toHaveBeenCalledWith("/admin");
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(navigate).toHaveBeenCalledWith("/admin");

    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(await screen.findByRole("menuitem", { name: "Zmień hasło" }));
    expect(screen.getByRole("dialog", { name: "Zmień hasło" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(screen.queryByRole("dialog", { name: "Zmień hasło" })).not.toBeInTheDocument();
});

it("logs out, clears the stored session, and navigates to login", async () => {
    login();
    const navigate = vi.fn();
    let logoutMethod = "";
    server.use(
        http.delete(`${apiUrl}${apiEndpoints.sessions}`, ({ request }) => {
            logoutMethod = request.method;
            return HttpResponse.json({ data: true });
        })
    );
    const { user } = renderWithRouter(<AdminHeader navigate={navigate} />);

    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(await screen.findByRole("menuitem", { name: "Wyloguj" }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/login"));
    expect(logoutMethod).toBe("DELETE");
    expect(getStoredUserId()).toBeNull();
});
