import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import CaptainHomeScreen from "../../../src/screens/public/CaptainHomeScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/PublicHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/PublicFooter", () => ({ default: () => null }));

it.each([
    ["TEAM_CAPTAIN", "Twoja drużyna"],
    ["TEAM_GUARDIAN", "Twoje drużyny"],
] as const)("wyświetla nagłówek konta %s przed dołączeniem do drużyny", async (role, title) => {
    storeSession({ id: "new-user", roles: [role], version: 1, createdAt: "", updatedAt: "" });
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}/me`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.schools}`, () => HttpResponse.json({ data: [] }))
    );
    const { user } = renderWithRouter(<CaptainHomeScreen />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    if (role === "TEAM_CAPTAIN") {
        expect(screen.getByText(/Nie masz jeszcze drużyny/)).toBeInTheDocument();
        expect(screen.queryByText(/Wygeneruj kod i przekaż/)).not.toBeInTheDocument();
        await user.click(await screen.findByRole("button", { name: "Utwórz nową drużynę" }));
        expect(screen.getByRole("dialog", { name: "Utwórz drużynę" })).toBeInTheDocument();
    } else {
        expect(screen.getByText(/Otrzymaj kod dołączenia od kapitana/)).toBeInTheDocument();
        expect(
            await screen.findByRole("heading", { name: "Dołącz do drużyny" })
        ).toBeInTheDocument();
    }
});
