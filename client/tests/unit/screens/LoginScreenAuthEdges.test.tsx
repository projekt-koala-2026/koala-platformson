import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import LoginScreen from "../../../src/screens/public/LoginScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));

it("keeps login fields available and shows the API message after invalid credentials", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ detail: "Invalid credentials" }, { status: 400 })
        )
    );
    const { user } = renderWithRouter(<LoginScreen />);

    const login = screen.getByRole("textbox", { name: "Login lub e-mail" });
    const password = screen.getByLabelText(/Has/);
    await user.type(login, "mock-user");
    await user.type(password, "wrong-password");
    await user.click(screen.getByRole("button", { name: "Zaloguj" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Sprawd/);
    expect(login).toHaveValue("mock-user");
    expect(password).toHaveValue("wrong-password");
});

it("clears a non-participant session and refuses organization-only credentials", async () => {
    let logoutCount = 0;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({
                data: {
                    id: "org-user",
                    email: "admin@example.org",
                    roles: ["ORGANIZATION_ADMIN"],
                    createdAt: "2026-01-01T00:00:00Z",
                    updatedAt: "2026-01-02T00:00:00Z",
                    version: 1,
                },
            })
        ),
        http.delete(`${apiUrl}${apiEndpoints.sessions}`, () => {
            logoutCount += 1;
            return new HttpResponse(null, { status: 204 });
        })
    );
    const { user } = renderWithRouter(<LoginScreen />);

    await user.type(screen.getByRole("textbox", { name: "Login lub e-mail" }), "admin@example.org");
    await user.type(screen.getByLabelText(/Has/), "MockPassword1!");
    await user.click(screen.getByRole("button", { name: "Zaloguj" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/nie ma dost/);
    expect(logoutCount).toBe(1);
    expect(localStorage.getItem("userId")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Login lub e-mail" })).toBeInTheDocument();
});
