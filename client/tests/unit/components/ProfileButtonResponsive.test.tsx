import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ProfileButton from "../../../src/components/ProfileButton";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it("bounds the profile menu to the viewport and supports a large mocked action list", async () => {
    localStorage.setItem("userId", "profile-1");
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}/profile-1`, () =>
            HttpResponse.json({
                data: {
                    id: "profile-1",
                    email: "a-very-long-mocked-account-address@example.test",
                    nameFirst: "Mock",
                    nameLast: "User",
                    roles: ["TEAM_CAPTAIN"],
                    createdAt: "2026-01-01T00:00:00Z",
                    updatedAt: "2026-01-01T00:00:00Z",
                    version: 1,
                },
            })
        )
    );
    const actions = Array.from({ length: 40 }, (_, index) => ({
        label: `Mock action ${index + 1}`,
        onClick: vi.fn(),
    }));
    const { user } = renderWithRouter(<ProfileButton options={actions} />);

    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveClass(
        "max-h-[min(70dvh,28rem)]",
        "max-w-[calc(100vw-2rem)]",
        "overflow-y-auto"
    );
    expect(screen.getAllByRole("menuitem")).toHaveLength(40);
    expect(screen.getByText("a-very-long-mocked-account-address@example.test")).toHaveClass(
        "break-all"
    );
});
