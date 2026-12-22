import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import EditEditionScreen from "../../../src/screens/admin/EditEditionScreen";
import type { ApiEdition } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const editions = (count: number, state: ApiEdition["state"]): ApiEdition[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `${state}-${index}`,
        name: `Edycja konkursu ${String(index + 1).padStart(2, "0")} — test responsywności`,
        state,
        teamRegisterOpen: `2026-01-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
        teamRegisterClose: `2026-02-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    }));

it("renders many mocked editions as wrapped responsive cards and opens the create form", async () => {
    const active = editions(20, "ACTIVE");
    const closed = editions(12, "CLOSED");
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, ({ request }) => {
            const states = new URL(request.url).searchParams.getAll("States");
            return HttpResponse.json({ data: states.includes("CLOSED") ? closed : active });
        })
    );

    const { user } = renderWithRouter(<EditEditionScreen />);
    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(32);
    expect(cards[0]).toHaveClass("sm:p-6");
    expect(within(cards[0]).getByRole("heading")).toHaveClass("break-words");
    expect(screen.getAllByText("Aktywna")).toHaveLength(20);
    expect(screen.getAllByText("Zakończona")).toHaveLength(12);

    await user.click(screen.getByRole("button", { name: /Dodaj edycję/ }));
    expect(await screen.findByRole("dialog", { name: "Dodaj nową edycję" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Tytuł edycji/ })).toBeRequired();
});
