import { render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { Route, Routes } from "react-router-dom";
import { expect, it } from "vitest";
import App from "../../../src/App";
import NotificationProvider from "../../../src/components/NotificationProvider";
import LoginScreen from "../../../src/screens/public/LoginScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it.each(["/admin/login", "/admin", "/admin/competition-tasks"])(
    "otwiera wspólny formularz logowania z %s",
    async (path) => {
        window.history.replaceState({}, "", path);
        render(
            <NotificationProvider>
                <App />
            </NotificationProvider>
        );

        expect(await screen.findByRole("heading", { name: "Zaloguj się" })).toBeInTheDocument();
        expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
        expect(window.location.pathname).toBe("/login");
        expect(
            screen.queryByRole("link", { name: "Logowanie dla organizatorów" })
        ).not.toBeInTheDocument();
    }
);

it.each([
    ["ORGANIZATION_ADMIN", "/admin"],
    ["ORGANIZATION_EDITOR", "/admin/posts"],
    ["ORGANIZATION_REVIEWER", "/admin/reviews"],
    ["ORGANIZATION_RODO_MODERATOR", "/admin/rodos"],
    ["TEAM_CAPTAIN", "/"],
    ["TEAM_GUARDIAN", "/"],
])("loguje konto %s i otwiera %s", async (role, destination) => {
    let payload: unknown;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({ data: { id: "signed-in", roles: [role] } }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(
        <Routes>
            <Route path="/login" element={<LoginScreen />} />
            <Route path={destination} element={<h1>{destination}</h1>} />
        </Routes>,
        { initialEntries: ["/login"] }
    );

    await user.type(screen.getByRole("textbox", { name: "Login lub e-mail" }), "konto@example.org");
    await user.type(screen.getByLabelText("Hasło"), "ExamplePass1!");
    await user.click(screen.getByRole("button", { name: "Zaloguj" }));

    expect(await screen.findByRole("heading", { name: destination })).toBeInTheDocument();
    expect(payload).toEqual({ email: "konto@example.org", password: "ExamplePass1!" });
    expect(localStorage.getItem("userId")).toBe("signed-in");
});

it.each([400, 401])("keeps login fields available after an invalid login (%s)", async (status) => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({ detail: "Invalid credentials" }, { status })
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

it("clears the session when an account has no supported roles", async () => {
    let logoutCount = 0;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({
                data: {
                    id: "org-user",
                    email: "admin@example.org",
                    roles: [],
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

    expect(await screen.findByRole("alert")).toHaveTextContent(/nie ma uprawnień/);
    expect(logoutCount).toBe(1);
    expect(localStorage.getItem("userId")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Login lub e-mail" })).toBeInTheDocument();
});

it("creates a guardian registration with a normalized email and selected account role", async () => {
    let payload: unknown;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.users}`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({ data: null }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<LoginScreen />);

    await user.click(screen.getByRole("button", { name: "Nie masz konta? Zarejestruj się" }));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    const roleGrid = screen.getByRole("radio", { name: "Kapitan" }).closest("div")!;
    expect(roleGrid).toHaveClass("sm:grid-cols-2");
    await user.type(screen.getByRole("textbox", { name: "E-mail" }), "GUARDIAN@EXAMPLE.ORG");
    await user.click(screen.getByRole("radio", { name: "Opiekun" }));
    await user.click(screen.getByRole("button", { name: "Zarejestruj" }));

    expect(await screen.findByRole("heading", { name: "Sprawdź pocztę" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(payload).toEqual({ email: "guardian@example.org", userRoles: ["TEAM_GUARDIAN"] });
});

it("maps an existing-account API error to a recovery message", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.users}`, () =>
            HttpResponse.json(
                { errorCode: "KOALA_USER_ALREADY_EXISTS", detail: "Account already exists" },
                { status: 409 }
            )
        )
    );
    const { user } = renderWithRouter(<LoginScreen />);

    await user.click(screen.getByRole("button", { name: "Nie masz konta? Zarejestruj się" }));
    await user.type(screen.getByRole("textbox", { name: "E-mail" }), "exists@example.org");
    await user.click(screen.getByRole("button", { name: "Zarejestruj" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        /Konto z tym adresem e-mail już istnieje/
    );
    expect(screen.getByRole("textbox", { name: "E-mail" })).toHaveValue("exists@example.org");
});

it("explains that registration is unavailable when no active edition exists", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.users}`, () =>
            HttpResponse.json({ errorCode: "KOALA_ACTIVE_EDITION_NOT_FOUND" }, { status: 409 })
        )
    );
    const { user } = renderWithRouter(<LoginScreen />);

    await user.click(screen.getByRole("button", { name: "Nie masz konta? Zarejestruj się" }));
    await user.type(screen.getByRole("textbox", { name: "E-mail" }), "new@example.org");
    await user.click(screen.getByRole("button", { name: "Zarejestruj" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/nie trwa żadna aktywna edycja/);
    expect(screen.getByRole("textbox", { name: "E-mail" })).toHaveValue("new@example.org");
});
