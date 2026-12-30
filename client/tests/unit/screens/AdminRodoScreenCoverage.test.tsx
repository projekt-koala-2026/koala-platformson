import { screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import AdminRodoScreen from "../../../src/screens/admin/AdminRodoScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const member = {
    id: "member-1",
    teamMemberId: "member-1",
    teamId: "team-1",
    nameFist: "Anna",
    nameLast: "Nowak",
    rodoState: "RODO_UNVERIFIED",
    version: 3,
    rodoVersion: 4,
    rodoCreatedAt: "2026-01-01T00:00:00Z",
    rodoUpdatedAt: "2026-01-02T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
};
const team = {
    id: "team-1",
    name: "Koale",
    teamCaptain: null,
    teamGuardian: {
        id: "guardian",
        nameFirst: "Ola",
        nameLast: "Opiekun",
        email: "ola@example.test",
    },
    teamMembers: [member],
};
const getTeams = () =>
    http.get(`${apiUrl}${apiEndpoints.teams}*`, () => HttpResponse.json({ data: [team] }));

it("shows a loading error when teams cannot be fetched", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.teams}*`, () => HttpResponse.json({}, { status: 500 }))
    );
    renderWithRouter(<AdminRodoScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać listy drużyn");
});
