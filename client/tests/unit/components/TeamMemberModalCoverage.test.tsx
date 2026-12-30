import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import TeamMemberModal from "../../../src/components/TeamMemberModal";
import type { ApiTeam, ApiTeamMember } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const member: ApiTeamMember = {
    teamMemberId: "member-1",
    teamId: "team-1",
    nameFist: "Ada",
    nameLast: "Nowak",
    rodoState: "NOT_SUBMITTED",
    rodoVersion: null,
    rodoCreatedAt: null,
    rodoUpdatedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    version: 2,
};
const team: ApiTeam = {
    id: "team-1",
    name: "Koale",
    editionId: "edition-1",
    schoolId: "school-1",
    tier: "TIER_1",
    isCensored: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
    teamCaptain: null,
    teamGuardian: null,
    teamMembers: [member],
    joinCode: null,
};

it("odrzuca nieprawidłowe imię lub nazwisko przed wysłaniem", async () => {
    const request = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.teamMembers(team.id)}`, () => {
            request();
            return HttpResponse.json({ data: [member] });
        })
    );
    const { user } = renderWithRouter(
        <TeamMemberModal
            team={team}
            action={{ kind: "add" }}
            onClose={vi.fn()}
            onSaved={vi.fn()}
            onReload={vi.fn()}
        />
    );
    await user.type(screen.getByLabelText("Imię"), "Ada1");
    await user.type(screen.getByLabelText("Nazwisko"), "Nowak");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Imię: Do 100 znaków");
    expect(request).not.toHaveBeenCalled();
});

it("po konflikcie pozwala wczytać aktualne dane", async () => {
    const onReload = vi.fn();
    const onClose = vi.fn();
    server.use(
        http.put(`${apiUrl}${apiEndpoints.teamMember(team.id, member.teamMemberId)}`, () =>
            HttpResponse.json({ code: "KOALA_VERSION_CONFLICT" }, { status: 409 })
        )
    );
    const { user } = renderWithRouter(
        <TeamMemberModal
            team={team}
            action={{ kind: "edit", member }}
            onClose={onClose}
            onSaved={vi.fn()}
            onReload={onReload}
        />
    );
    await user.clear(screen.getByLabelText("Imię"));
    await user.type(screen.getByLabelText("Imię"), "Anna");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));

    const reload = await screen.findByRole("button", { name: "Wczytaj aktualne dane" });
    expect(screen.getByRole("alert")).toHaveTextContent("Dane drużyny zmieniły się");
    await user.click(reload);
    expect(onReload).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
});

it("odświeża listę drużyn, gdy API zgłasza, że drużyna już nie istnieje", async () => {
    const onReload = vi.fn();
    const onClose = vi.fn();
    server.use(
        http.post(`${apiUrl}${apiEndpoints.teamMembers(team.id)}`, () =>
            HttpResponse.json({ errorCode: "KOALA_TEAM_NOT_FOUND" }, { status: 404 })
        )
    );
    const { user } = renderWithRouter(
        <TeamMemberModal
            team={team}
            action={{ kind: "add" }}
            onClose={onClose}
            onSaved={vi.fn()}
            onReload={onReload}
        />
    );
    await user.type(screen.getByLabelText("Imię"), "Ada");
    await user.type(screen.getByLabelText("Nazwisko"), "Nowak");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(onReload).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ta drużyna nie jest już dostępna");
});
