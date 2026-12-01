import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import LoginScreen from "../../../src/screens/public/LoginScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it("replaces the forms with an email confirmation and preserves the login address on return", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.users}`, () =>
            HttpResponse.json({ data: null }, { status: 201 })
        )
    );
    const { user } = renderWithRouter(<LoginScreen />);
    await user.click(screen.getByRole("button", { name: "Nie masz konta? Zarejestruj się" }));
    await user.type(screen.getByRole("textbox", { name: "E-mail" }), "tester@example.org");
    await user.click(screen.getByRole("button", { name: "Zarejestruj" }));
    const heading = await screen.findByRole("heading", { name: "Sprawdź pocztę" });
    expect(heading).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("tester@example.org");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Hasło")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Wróć do logowania" }));
    expect(screen.getByRole("textbox", { name: "Login lub e-mail" })).toHaveValue(
        "tester@example.org"
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("keeps registration details available when sending the link fails", async () => {
    server.use(
        http.post(`${apiUrl}${apiEndpoints.users}`, () => new HttpResponse(null, { status: 500 }))
    );
    const { user } = renderWithRouter(<LoginScreen />);
    await user.click(screen.getByRole("button", { name: "Nie masz konta? Zarejestruj się" }));
    await user.type(screen.getByRole("textbox", { name: "E-mail" }), "tester@example.org");
    await user.click(screen.getByRole("button", { name: "Zarejestruj" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wysłać");
    expect(screen.getByRole("textbox", { name: "E-mail" })).toHaveValue("tester@example.org");
    expect(screen.queryByRole("heading", { name: "Sprawdź pocztę" })).not.toBeInTheDocument();
});
