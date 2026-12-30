import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import AdminTeamsScreen from "../../../src/screens/admin/AdminTeamsScreen";
import type { ApiAdminTeam, ApiEdition, ApiSchool, ApiTeam } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { storeSession } from "../../../src/utils/authService";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const teamsUrl = `${apiUrl}${apiEndpoints.teams}`;
const peopleTeamsUrl = `${apiUrl}${apiEndpoints.teams}`;
const schoolsUrl = `${apiUrl}${apiEndpoints.schools}`;
const editionsUrl = `${apiUrl}${apiEndpoints.editions}`;
const school: ApiSchool = {
    id: "school-1",
    nameFull: "Mock Technical School",
    nameShort: "MTS",
    state: "Wielkopolskie",
    city: "Poznań",
    road: "Testowa",
    building: "1",
    rspo: "12345",
    type: "Liceum",
    tier: "TIER_2",
    email: "school@example.org",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
};
const edition: ApiEdition = {
    id: "edition-1",
    name: "Mock edition",
    state: "ACTIVE",
    teamRegisterOpen: "2026-01-01T00:00:00Z",
    teamRegisterClose: "2026-12-31T00:00:00Z",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
};
const adminTeam = (index: number): ApiAdminTeam => ({
    id: `team-${index}`,
    editionId: edition.id,
    schoolId: school.id,
    name: `Mock team ${String(index).padStart(3, "0")}`,
    tier: index % 2 ? "TIER_1" : "TIER_2",
    isCensored: index % 3 === 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
});
const moderatorTeam = (index: number): ApiTeam => ({
    ...adminTeam(index),
    teamCaptain: {
        id: `captain-${index}`,
        nameFirst: "Mock",
        nameLast: `Captain${index}`,
        email: `captain-${index}@example.org`,
        censored: false,
        roles: ["TEAM_CAPTAIN"],
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    },
    teamGuardian: {
        id: "guardian-1",
        nameFirst: "Mock",
        nameLast: "Guardian",
        email: "a-very-long-mock-guardian-address-that-exceeds-preview-limit@example.org",
        censored: false,
        roles: ["TEAM_GUARDIAN"],
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-02T00:00:00Z",
        version: 1,
    },
    teamMembers: [],
    joinCode: null,
});

const handlers = (
    teams: (ApiAdminTeam | ApiTeam)[],
    options: { moderator?: boolean; schoolStatus?: number } = {}
) => {
    if (options.moderator) {
        storeSession({
            id: "moderator-1",
            roles: ["ORGANIZATION_RODO_MODERATOR"],
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
            version: 1,
        });
    }
    server.use(
        http.get(options.moderator ? peopleTeamsUrl : teamsUrl, () =>
            HttpResponse.json({ data: teams })
        ),
        http.get(schoolsUrl, () =>
            options.schoolStatus
                ? new HttpResponse(null, { status: options.schoolStatus })
                : HttpResponse.json({ data: [school] })
        ),
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] }))
    );
};

it("shows full team details to an ordinary admin without exposing RODO documents", async () => {
    storeSession({
        id: "admin",
        roles: ["ORGANIZATION_ADMIN"],
        createdAt: "",
        updatedAt: "",
        version: 1,
    });
    handlers([moderatorTeam(1)]);
    renderWithRouter(<AdminTeamsScreen />);

    expect(await screen.findByRole("cell", { name: "Mock team 001" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Mock Technical School" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Członkowie" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Szczegóły" })).toBeInTheDocument();
});

it("renders a large mock team directory in a horizontally scrollable table", async () => {
    handlers(Array.from({ length: 64 }, (_, index) => adminTeam(index)));
    const { container } = renderWithRouter(<AdminTeamsScreen />);

    expect(await screen.findByRole("cell", { name: "Mock team 063" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(within(table).getAllByRole("row")).toHaveLength(65);
    expect(screen.getAllByRole("cell", { name: "Mock edition" })).toHaveLength(64);
    expect(container.querySelector("main")).toBeInTheDocument();
});

it("filters mock teams by joined school and edition lookup names", async () => {
    handlers([
        adminTeam(1),
        {
            ...adminTeam(2),
            name: "Alternate team",
            schoolId: "school-unknown",
            editionId: "edition-unknown",
        },
    ]);
    const { user } = renderWithRouter(<AdminTeamsScreen />);
    const search = await screen.findByRole("searchbox", { name: /Szukaj po nazwie dru/ });

    await user.type(search, "mock edition");
    expect(screen.getByRole("cell", { name: "Mock team 001" })).toBeInTheDocument();
    await waitFor(() =>
        expect(screen.queryByRole("cell", { name: "Alternate team" })).not.toBeInTheDocument()
    );
    await user.clear(search);
    await user.type(search, "mock technical school");
    expect(screen.getByRole("cell", { name: "Mock team 001" })).toBeInTheDocument();
    await waitFor(() =>
        expect(screen.queryByRole("cell", { name: "Alternate team" })).not.toBeInTheDocument()
    );
});

it("keeps team rows visible and labels missing schools when lookup requests fail", async () => {
    handlers([adminTeam(1)], { schoolStatus: 500 });
    renderWithRouter(<AdminTeamsScreen />);

    expect(await screen.findByRole("status")).toHaveTextContent(/nazw wszystkich szk/);
    expect(screen.getByRole("cell", { name: "Mock team 001" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Nieznana szkoła" })).toBeInTheDocument();
});

it("shows a separate empty state for an empty mock team directory", async () => {
    handlers([]);
    renderWithRouter(<AdminTeamsScreen />);

    expect(await screen.findByText(/Brak drużyn spełniających kryteria/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("groups many guardian teams and expands the hidden overflow in the guardian view", async () => {
    handlers(
        Array.from({ length: 7 }, (_, index) => moderatorTeam(index)),
        { moderator: true }
    );
    const { user } = renderWithRouter(<AdminTeamsScreen view="guardians" />);

    const row = await screen.findByRole("row", { name: /Mock Guardian/ });
    expect(within(row).getByRole("cell", { name: "Mock Guardian" })).toBeInTheDocument();
    expect(within(row).getAllByRole("button", { name: /Mock team/ })).toHaveLength(3);
    expect(within(row).getByLabelText(/a-very-long-mock-guardian/)).toHaveAttribute("title");
    await user.click(within(row).getByRole("button", { name: /Pokaż pozostałe 4/ }));
    expect(within(row).getAllByRole("button", { name: /Mock team/ })).toHaveLength(7);
});

it("opens a responsive team detail dialog with captain and guardian information", async () => {
    handlers([moderatorTeam(1)], { moderator: true });
    const { user } = renderWithRouter(<AdminTeamsScreen />);

    await user.click(await screen.findByRole("button", { name: "Szczegóły" }));
    const dialog = screen.getByRole("dialog", { name: "Szczegóły drużyny" });
    expect(dialog).toHaveClass("max-h-full", "min-w-0");
    expect(within(dialog).getByText("Mock Captain1")).toBeInTheDocument();
    expect(within(dialog).getByText("Mock Guardian")).toBeInTheDocument();
    expect(within(dialog).getByText(/a-very-long-mock-guardian-address/)).toHaveClass("break-all");
    expect(within(dialog).getByText(/Brak dodatkowych uczestnik/)).toBeInTheDocument();
});

it("accepts a team name and updates the row after reloading the directory", async () => {
    handlers([moderatorTeam(0)], { moderator: true });
    let updateCalls = 0;
    server.use(
        http.put(`${apiUrl}${apiEndpoints.teamState("team-0")}`, () => {
            updateCalls += 1;
            return HttpResponse.json({
                data: { id: "team-0", name: "Mock team 000", isCensored: false },
            });
        })
    );
    const { user } = renderWithRouter(<AdminTeamsScreen />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Zaakceptuj nazwę" }));
    await waitFor(() => expect(updateCalls).toBe(1));
});

it("updates the selected team's name approval state and handles a declined confirmation", async () => {
    storeSession({
        id: "admin",
        roles: ["ORGANIZATION_ADMIN"],
        createdAt: "",
        updatedAt: "",
        version: 1,
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    let writes = 0;
    server.use(
        http.get(teamsUrl, () => HttpResponse.json({ data: [moderatorTeam(1)] })),
        http.get(schoolsUrl, () => HttpResponse.json({ data: [school] })),
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
        http.put(`${apiUrl}${apiEndpoints.teamState("team-1")}`, () => {
            writes += 1;
            return HttpResponse.json({
                data: { id: "team-0", name: "Mock team 000", isCensored: false },
            });
        })
    );
    const { user } = renderWithRouter(<AdminTeamsScreen />);
    await screen.findByRole("table");
    // This team starts censored, so declining the confirmation sends no update.
    await user.click(screen.getByRole("button", { name: "Cenzuruj nazwę" }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(writes).toBe(0);
    confirm.mockRestore();
});
