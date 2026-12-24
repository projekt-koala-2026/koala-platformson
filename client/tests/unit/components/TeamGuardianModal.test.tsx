import { fireEvent, screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import TeamGuardianModal from "../../../src/components/TeamGuardianModal";
import type { ApiTeam } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const team: ApiTeam = {
    id: "team",
    name: "Koale",
    editionId: "edition",
    schoolId: "school",
    tier: "TIER_1",
    isCensored: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
    teamCaptain: null,
    teamGuardian: null,
    teamMembers: [],
    joinCode: null,
};

it("stale pokazuje listę, filtruje także osoby z dalszych stron i resetuje stronę oraz wybór", async () => {
    const people = Array.from({ length: 19 }, (_, i) => ({
        id: `u${i}`,
        nameFirst: "Anna",
        nameLast: `Nowak${String(i).padStart(2, "0")}`,
        email: `anna${i}@koala.test`,
        roles: ["TEAM_GUARDIAN"],
        version: 1,
    }));
    const requested: number[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            const page = Number(new URL(request.url).searchParams.get("PageNumber"));
            requested.push(page);
            return HttpResponse.json({
                data: people.slice(page * 10, page * 10 + 10),
                pagination: { pageNumber: page, pageSize: 10, totalNumber: 19 },
            });
        })
    );
    const { user } = renderWithRouter(
        <TeamGuardianModal
            team={team}
            remove={false}
            onClose={vi.fn()}
            onSaved={vi.fn()}
            onReload={vi.fn()}
        />
    );
    await screen.findByRole("radio", { name: /Nowak00/ });
    const top = within(screen.getByRole("navigation", { name: "Strony opiekunów — nad wynikami" }));
    const bottom = within(
        screen.getByRole("navigation", { name: "Strony opiekunów — pod wynikami" })
    );
    expect(screen.getAllByRole("radio")).toHaveLength(10);
    expect(requested).toEqual([0, 1]);
    expect(top.getByRole("button", { name: "Pierwsza" })).toBeDisabled();
    await user.click(bottom.getByRole("button", { name: "Ostatnia" }));
    expect(screen.getAllByRole("radio")).toHaveLength(9);
    expect(screen.getAllByText(/Strona 2 z 2.*Wyniki: 11–19 z 19.*Wyświetlono: 9/)).toHaveLength(2);
    await user.click(screen.getByRole("radio", { name: /Nowak18/ }));
    expect(screen.getByRole("button", { name: "Przypisz opiekuna" })).toBeEnabled();
    fireEvent.change(screen.getByRole("searchbox", { name: "Szukaj opiekuna" }), {
        target: { value: "Nowak17" },
    });
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /Nowak17/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Przypisz opiekuna" })).toBeDisabled();
    expect(bottom.getByRole("button", { name: "Następna" })).toBeDisabled();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "brak wyniku" } });
    expect(screen.getByRole("status")).toHaveTextContent("Brak opiekunów pasujących");
    expect(screen.queryByRole("navigation", { name: /Strony opiekunów/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    expect(screen.getAllByRole("radio")).toHaveLength(10);
    await user.click(
        within(
            screen.getByRole("navigation", { name: "Strony opiekunów — pod wynikami" })
        ).getByRole("button", { name: "Na stronie" })
    );
    await user.click(screen.getByRole("option", { name: "20" }));
    expect(screen.getAllByRole("radio")).toHaveLength(19);
    expect(screen.getAllByText(/Strona 1 z 1.*Wyniki: 1–19 z 19.*Wyświetlono: 19/)).toHaveLength(2);
    expect(requested).toEqual([0, 1]);
});
