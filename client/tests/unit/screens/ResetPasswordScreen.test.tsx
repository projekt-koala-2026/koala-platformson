import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ResetPasswordScreen from "../../../src/screens/public/ResetPasswordScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it("normalizes the email on a reset-link request and shows a privacy-safe confirmation", async () => {
    let payload: unknown;
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/reset-password`, async ({ request }) => {
            payload = await request.json();
            return HttpResponse.json({ data: null }, { status: 201 });
        })
    );
    const { user } = renderWithRouter(<ResetPasswordScreen />);

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "E-mail" }), "PERSON@EXAMPLE.ORG");
    await user.click(screen.getByRole("button", { name: "Wyślij link" }));

    expect(await screen.findByRole("status")).toHaveTextContent(/Jeżeli konto istnieje/);
    expect(payload).toEqual({ email: "person@example.org" });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("rejects weak and mismatched new passwords without calling the reset endpoint", async () => {
    const request = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.links}/reset-password/:token`, () => {
            request();
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderWithRouter(<ResetPasswordScreen />, {
        initialEntries: ["/reset-password?token=mock-token&area=organization"],
    });

    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    const password = screen.getByLabelText(/Nowe has/);
    const confirmation = screen.getByLabelText(/Powt/);
    await user.type(password, "weakpass");
    await user.type(confirmation, "different");
    await user.click(screen.getByRole("button", { name: "Zapisz nowe hasło" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nowe hasło.*wielką literę/);
    expect(password).toHaveAttribute("aria-invalid", "true");
    expect(confirmation).toHaveAttribute("aria-invalid", "true");
    await user.clear(password);
    await user.type(password, "StrongPass1!");
    await user.clear(confirmation);
    await user.type(confirmation, "DifferentPass1!");
    await user.click(screen.getByRole("button", { name: "Zapisz nowe hasło" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Powtórz nowe hasło.*identyczne/);
    expect(password).not.toHaveAttribute("aria-invalid");
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Wróć do logowania" })).toBeInTheDocument();
});

it("reports an expired reset token and keeps the password form available for retry", async () => {
    server.use(
        http.post(
            `${apiUrl}${apiEndpoints.links}/reset-password/:token`,
            () => new HttpResponse(null, { status: 404 })
        )
    );
    const { user } = renderWithRouter(<ResetPasswordScreen />, {
        initialEntries: ["/reset-password?token=expired-token&area=team"],
    });

    await user.type(screen.getByLabelText(/Nowe has/), "StrongPass1!");
    await user.type(screen.getByLabelText(/Powt/), "StrongPass1!");
    await user.click(screen.getByRole("button", { name: "Zapisz nowe hasło" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/nieprawid/);
    expect(screen.getByLabelText(/Nowe has/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wróć do logowania" })).toBeInTheDocument();
});
