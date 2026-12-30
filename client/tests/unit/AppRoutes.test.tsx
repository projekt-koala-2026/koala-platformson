import { render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import App from "../../src/App";
import NotificationProvider from "../../src/components/NotificationProvider";
import { apiEndpoints } from "../../src/utils/apiEndpoints";
import { apiUrl } from "../../src/utils/apiFetcher";
import { server } from "../mocks/server";

vi.mock("../../src/components/TopLoadingBar", () => ({ default: () => null }));
vi.mock("../../src/screens/admin/PanelScreen", () => ({
    default: () => <h1>Panel administratora</h1>,
}));
vi.mock("../../src/screens/admin/EditPostScreen", () => ({
    default: () => <h1>Panel edytora</h1>,
}));
vi.mock("../../src/screens/admin/ReviewerTasksScreen", () => ({
    default: () => <h1>Panel recenzenta</h1>,
}));
vi.mock("../../src/screens/admin/AdminRodoScreen", () => ({ default: () => <h1>Panel RODO</h1> }));
vi.mock("../../src/screens/public/CaptainHomeScreen", () => ({
    default: () => <h1>Panel kapitana</h1>,
}));
vi.mock("../../src/screens/public/LoginScreen", () => ({ default: () => <h1>Logowanie</h1> }));
vi.mock("../../src/screens/SessionsScreen", () => ({ default: () => <h1>Mocked lazy screen</h1> }));
vi.mock("../../src/screens/admin/AdminTeamsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EmailsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditEditionScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/SubeditionsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/CompetitionTasksScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/RankingsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/AssignReviewersScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/AdminReviewsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditHistoryScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditKoalicjantInfoScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditProblemsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditRuleScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditSchoolsScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/EditSponsorInfoScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/ImageHandlingScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/admin/UsersScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/CapitanTasksScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/HistoryScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/ProblemsPublicScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/RuleScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/RankingsPublicScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/KoalicjaScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));
vi.mock("../../src/screens/public/ResetPasswordScreen", () => ({
    default: () => <h1>Mocked lazy screen</h1>,
}));

import { storeSession } from "../../src/utils/authService";

it.each([
    ["ORGANIZATION_ADMIN", "/admin/changepass", "Panel administratora"],
    ["ORGANIZATION_EDITOR", "/admin/changepass", "Panel edytora"],
    ["ORGANIZATION_REVIEWER", "/admin/changepass", "Panel recenzenta"],
    ["ORGANIZATION_RODO_MODERATOR", "/admin/changepass", "Panel RODO"],
    ["TEAM_CAPTAIN", "/changepass", "Panel kapitana"],
    ["TEAM_GUARDIAN", "/changepass", "Panel kapitana"],
] as const)("redirects legacy password route for %s to its home", async (role, path, heading) => {
    storeSession({ id: "legacy-user", roles: [role], version: 1, createdAt: "", updatedAt: "" });
    window.history.replaceState({}, "", path);
    render(
        <NotificationProvider>
            <App />
        </NotificationProvider>
    );
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
});

it("loads the registration screen on its application route", async () => {
    window.history.replaceState({}, "", "/register?token=route-token");
    render(
        <NotificationProvider>
            <App />
        </NotificationProvider>
    );
    expect(
        await screen.findByRole("heading", { name: /Poznaj zasady konkursu/ })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Przeczytaj regulamin konkursu/ })).toHaveAttribute(
        "href",
        "/rules"
    );
});

it.each([
    ["TEAM_CAPTAIN", "/admin/changepass"],
    ["ORGANIZATION_ADMIN", "/changepass"],
] as const)("sends mismatched legacy route %s to login", async (role, path) => {
    storeSession({ id: "legacy-user", roles: [role], version: 1, createdAt: "", updatedAt: "" });
    window.history.replaceState({}, "", path);
    render(
        <NotificationProvider>
            <App />
        </NotificationProvider>
    );
    expect(await screen.findByRole("heading", { name: "Logowanie" })).toBeInTheDocument();
});

it.each([
    ["ORGANIZATION_ADMIN", "/admin/sessions"],
    ["TEAM_CAPTAIN", "/sessions"],
    ["ORGANIZATION_ADMIN", "/admin/review-assignments"],
    ["ORGANIZATION_ADMIN", "/admin/users"],
    ["ORGANIZATION_EDITOR", "/admin/images"],
    ["ORGANIZATION_EDITOR", "/admin/sponsors"],
    ["ORGANIZATION_EDITOR", "/admin/koalicjants"],
    ["ORGANIZATION_EDITOR", "/admin/rules"],
    ["ORGANIZATION_EDITOR", "/admin/history"],
    ["ORGANIZATION_ADMIN", "/admin/editions"],
    ["ORGANIZATION_ADMIN", "/admin/subeditions"],
    ["ORGANIZATION_EDITOR", "/admin/competition-tasks"],
    ["ORGANIZATION_ADMIN", "/admin/rankings"],
    ["ORGANIZATION_ADMIN", "/admin/review-corrections"],
    ["ORGANIZATION_EDITOR", "/admin/problems"],
    ["ORGANIZATION_ADMIN", "/admin/schools"],
    ["ORGANIZATION_ADMIN", "/admin/teams"],
    ["ORGANIZATION_ADMIN", "/admin/emails"],
    ["ORGANIZATION_RODO_MODERATOR", "/admin/rodos"],
    ["ORGANIZATION_RODO_MODERATOR", "/admin/guardians"],
    ["TEAM_CAPTAIN", "/captain/tasks"],
    ["", "/reset-password"],
    ["", "/problems"],
    ["", "/rules"],
    ["", "/history"],
    ["", "/rankings"],
    ["", "/koalicja"],
] as const)("loads the lazy route %s", async (role, path) => {
    if (role) {
        storeSession({ id: "route-user", roles: [role], version: 1, createdAt: "", updatedAt: "" });
    }
    window.history.replaceState({}, "", path);
    render(
        <NotificationProvider>
            <App />
        </NotificationProvider>
    );
    expect(
        await screen.findByRole("heading", {
            name: path === "/admin/rodos" ? "Panel RODO" : "Mocked lazy screen",
        })
    ).toBeInTheDocument();
});

it("routes the root URL to the public home screen with mocked announcements", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.staticPages}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.sponsors}`, () => HttpResponse.json({ data: [] })),
        http.get(`${apiUrl}${apiEndpoints.posts}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "post-1",
                        name: "update-one",
                        contentJson: JSON.stringify({
                            title_pl: "Wiadomość testowa",
                            body_pl: "Treść",
                        }),
                        editionId: "edition-1",
                        isVisible: true,
                        createdAt: "2026-01-01T00:00:00Z",
                        updatedAt: "2026-01-02T00:00:00Z",
                        version: 1,
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.activeEdition}`, () =>
            HttpResponse.json({
                data: {
                    id: "edition-1",
                    name: "Edycja testowa",
                    state: "ACTIVE",
                    teamRegisterOpen: "2026-01-01T00:00:00Z",
                    teamRegisterClose: "2026-02-01T00:00:00Z",
                    createdAt: "2026-01-01T00:00:00Z",
                    updatedAt: "2026-01-02T00:00:00Z",
                    version: 1,
                },
            })
        )
    );

    render(
        <NotificationProvider>
            <App />
        </NotificationProvider>
    );

    expect(
        await screen.findByRole("heading", { name: "Aktualności" }, { timeout: 10000 })
    ).toBeInTheDocument();
    expect(
        await screen.findByRole("heading", { name: "Wiadomość testowa" }, { timeout: 10000 })
    ).toBeInTheDocument();
});
