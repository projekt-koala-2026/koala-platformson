import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import PublicFooter from "../../../src/components/PublicFooter";
import PublicHeader from "../../../src/components/PublicHeader";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

it("keeps public navigation usable at mobile widths while retaining a desktop nav breakpoint", () => {
    renderWithRouter(<PublicHeader navigate={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Otwórz nawigację" })).toBeInTheDocument();
    const desktopNav = screen.getByRole("navigation", { name: "Główna nawigacja" });
    expect(desktopNav).toHaveClass("hidden", "header-shortcuts");
    expect(desktopNav.querySelectorAll("button")).toHaveLength(6);
});

it("opens mobile navigation, routes to a public page and closes the menu", async () => {
    const navigate = vi.fn();
    const { user } = renderWithRouter(<PublicHeader navigate={navigate} />, {
        initialEntries: ["/history"],
    });
    await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    const menu = screen.getByRole("dialog", { name: "Nawigacja" });
    expect(within(menu).getByRole("button", { name: "Historia" })).toHaveAttribute(
        "aria-current",
        "page"
    );
    await user.click(within(menu).getByRole("button", { name: "Regulamin" }));
    expect(navigate).toHaveBeenCalledWith("/rules");
    expect(screen.queryByRole("dialog", { name: "Nawigacja" })).not.toBeInTheDocument();
});

it("shows captain shortcuts in mobile and desktop navigation", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isCaptain: true }));
    const navigate = vi.fn();
    const { user } = renderWithRouter(<PublicHeader navigate={navigate} />);
    expect(
        within(screen.getByRole("navigation", { name: "Główna nawigacja" })).getByRole("button", {
            name: "Zadania",
        })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    const menu = screen.getByRole("dialog", { name: "Nawigacja" });
    await user.click(within(menu).getByRole("button", { name: "Zadania" }));
    expect(navigate).toHaveBeenCalledWith("/captain/tasks");
    localStorage.clear();
});

it("opens password and guardian name dialogs from the profile menu", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isGuardian: true }));
    const { user } = renderWithRouter(<PublicHeader navigate={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Zmień swoje dane" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Zmień hasło" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    localStorage.clear();
});

it("logs out a team user through the sessions API and navigates to login", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isCaptain: true }));
    let logoutRequests = 0;
    server.use(
        http.delete(`${apiUrl}${apiEndpoints.sessions}`, () => {
            logoutRequests += 1;
            return new HttpResponse(null, { status: 204 });
        })
    );
    const navigate = vi.fn();
    const { user } = renderWithRouter(<PublicHeader navigate={navigate} />);
    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Wyloguj" }));
    expect(
        await screen.findByRole("button", { name: "Otwórz menu użytkownika" })
    ).toBeInTheDocument();
    expect(logoutRequests).toBe(1);
    expect(navigate).toHaveBeenCalledWith("/login");
    expect(localStorage.getItem("userRoles")).toBeNull();
    localStorage.clear();
});

it("offers login to anonymous visitors in both navigation layouts", async () => {
    const navigate = vi.fn();
    const { user } = renderWithRouter(<PublicHeader navigate={navigate} />);
    await user.click(screen.getByRole("button", { name: "Zaloguj" }));
    expect(navigate).toHaveBeenCalledWith("/login");
    await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    await user.click(
        within(screen.getByRole("dialog", { name: "Nawigacja" })).getByRole("button", {
            name: "Zaloguj",
        })
    );
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenLastCalledWith("/login");
});

it("routes captain shortcuts from desktop navigation and profile actions", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isCaptain: true }));
    const navigate = vi.fn();
    const { user } = renderWithRouter(<PublicHeader navigate={navigate} />, {
        initialEntries: ["/captain"],
    });
    const desktop = within(screen.getByRole("navigation", { name: "Główna nawigacja" }));
    expect(desktop.getByRole("button", { name: "Drużyna" })).toHaveAttribute(
        "aria-current",
        "page"
    );
    await user.click(desktop.getByRole("button", { name: "Zadania" }));
    expect(navigate).toHaveBeenCalledWith("/captain/tasks");

    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Panel drużyny" }));
    expect(navigate).toHaveBeenCalledWith("/captain");
    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Zadania drużyny" }));
    expect(navigate).toHaveBeenLastCalledWith("/captain/tasks");
    localStorage.clear();
});

it("routes an organization user to the correct panel and organization sessions", async () => {
    localStorage.setItem("userRoles", JSON.stringify({ isAdmin: true }));
    const navigate = vi.fn();
    const { user } = renderWithRouter(<PublicHeader navigate={navigate} />);
    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Panel administracyjny" }));
    expect(navigate).toHaveBeenCalledWith("/admin");
    await user.click(screen.getByRole("button", { name: "Otwórz menu użytkownika" }));
    await user.click(screen.getByRole("menuitem", { name: "Moje sesje" }));
    expect(navigate).toHaveBeenLastCalledWith("/admin/sessions");
    localStorage.clear();
});

it("renders many mocked sponsors in grouped, responsive, lazy-loaded logo strips", async () => {
    const sponsors = Array.from({ length: 48 }, (_, index) => ({
        id: `sponsor-${index}`,
        name: `Mock sponsor ${String(index).padStart(2, "0")}`,
        contentJson: JSON.stringify({
            sponsor_type: index % 2 ? "sponsor" : "organizer",
            sponsor_logo_image_url: `/images/sponsor-${index}.png`,
            sponsor_web_url: `https://sponsor-${index}.test`,
        }),
        isVisible: true,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        version: 1,
    }));
    server.use(
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => HttpResponse.json({ data: sponsors }))
    );
    const { container } = renderWithRouter(<PublicFooter />);

    expect(await screen.findAllByRole("img", { name: /^Mock sponsor/ })).toHaveLength(48);
    expect(screen.getByRole("region", { name: "Logotypy: Organizatorzy" })).toHaveClass(
        "min-w-0",
        "flex-1",
        "overflow-x-auto"
    );
    expect(container.querySelectorAll('img[loading="lazy"]')).toHaveLength(48);
    expect(
        container.querySelectorAll('a[target="_blank"][rel="noopener noreferrer"]')
    ).toHaveLength(48);
});
