import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { useLocation } from "react-router-dom";
import { expect, it } from "vitest";
import LoginScreen from "../../../src/screens/public/LoginScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const CurrentPath = () => <output data-testid="current-path">{useLocation().pathname}</output>;

it("keeps the shared login usable on narrow layouts and routes a mocked reviewer session", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({
                data: {
                    id: "reviewer-1",
                    email: "reviewer@example.test",
                    nameFirst: "Ada",
                    nameLast: "Reviewer",
                    roles: ["ORGANIZATION_REVIEWER"],
                },
            })
        )
    );

    const { user, container } = renderWithRouter(
        <>
            <LoginScreen />
            <CurrentPath />
        </>,
        { initialEntries: ["/login"] }
    );
    expect(container.querySelector("main")).toHaveClass("px-4");
    expect(container.querySelector("main section")).toHaveClass("max-w-md", "sm:p-8");
    await user.type(
        screen.getByRole("textbox", { name: /Login lub e-mail/ }),
        " reviewer@example.test "
    );
    await user.type(screen.getByLabelText("Hasło"), "ExamplePass123!");
    await user.click(screen.getByRole("button", { name: "Zaloguj" }));

    await waitFor(() =>
        expect(screen.getByTestId("current-path")).toHaveTextContent("/admin/reviews")
    );
});

it("routes a mocked participant to the homepage without logging them out", async () => {
    let logoutCalled = false;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.sessions}`, () =>
            HttpResponse.json({
                data: {
                    id: "captain-1",
                    email: "captain@example.test",
                    nameFirst: "Kamil",
                    nameLast: "Captain",
                    roles: ["TEAM_CAPTAIN"],
                },
            })
        ),
        http.delete(`${apiUrl}${apiEndpoints.sessions}`, () => {
            logoutCalled = true;
            return new HttpResponse(null, { status: 204 });
        })
    );

    const { user } = renderWithRouter(
        <>
            <LoginScreen />
            <CurrentPath />
        </>,
        { initialEntries: ["/login"] }
    );
    await user.type(
        screen.getByRole("textbox", { name: /Login lub e-mail/ }),
        "captain@example.test"
    );
    await user.type(screen.getByLabelText("Hasło"), "ExamplePass123!");
    await user.click(screen.getByRole("button", { name: "Zaloguj" }));

    await waitFor(() => expect(screen.getByTestId("current-path").textContent).toBe("/"));
    expect(logoutCalled).toBe(false);
});
