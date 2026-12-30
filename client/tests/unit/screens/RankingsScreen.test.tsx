import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import RankingsScreen from "../../../src/screens/admin/RankingsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const editionId = "edition-rankings";
const rankingId = "ranking-rankings";
const seriesId = "series-rankings";
const row = {
    id: "row-1",
    rankingId,
    teamName: "Koale",
    schoolName: "SP nr 1",
    schoolCity: "Poznań",
    pointsAchived: 7,
    pointsMax: 10,
    hasQualifiedToNextEtap: false,
    isPointsCensored: false,
    version: 3,
};

function setup(options: { closed?: boolean; public?: boolean; series?: boolean } = {}) {
    const ranking = {
        rankingId,
        editionId,
        etap1SeriesId: options.series ? seriesId : null,
        name: "Ranking testowy",
        isPublic: options.public ?? false,
        tier: "TIER_1",
    };
    const requests: Array<{ method: string; url: string; body: unknown }> = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({
                data: [{ id: editionId, name: "Edycja testowa", state: "ACTIVE" }],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.editionRankings(editionId)}`, () =>
            HttpResponse.json({ data: [ranking] })
        ),
        http.get(`${apiUrl}${apiEndpoints.rankingSeries(editionId)}`, () =>
            HttpResponse.json({
                data: options.series
                    ? [
                          {
                              id: seriesId,
                              editionId,
                              name: "Seria A",
                              state: options.closed ? "CLOSED" : "ACTIVE",
                          },
                      ]
                    : [],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.ranking(editionId, rankingId)}`, () =>
            HttpResponse.json({
                data: [row],
                pagination: { pageNumber: 0, pageSize: 20, totalNumber: 1 },
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.seriesRanking(seriesId, rankingId)}`, () =>
            HttpResponse.json({
                data: [row],
                pagination: { pageNumber: 0, pageSize: 20, totalNumber: 1 },
            })
        ),
        http.post(`${apiUrl}/*`, async ({ request }) => {
            requests.push({
                method: request.method,
                url: new URL(request.url).pathname,
                body: await request.json().catch(() => null),
            });
            return HttpResponse.json({});
        }),
        http.put(`${apiUrl}/*`, async ({ request }) => {
            requests.push({
                method: request.method,
                url: new URL(request.url).pathname,
                body: await request.json().catch(() => null),
            });
            return HttpResponse.json({});
        }),
        http.delete(`${apiUrl}/*`, async ({ request }) => {
            requests.push({
                method: request.method,
                url: new URL(request.url).pathname,
                body: null,
            });
            return HttpResponse.json({});
        })
    );
    return { ...renderWithRouter(<RankingsScreen />), requests };
}

describe("RankingsScreen interactions", () => {
    it("applies and clears school filters and changes sort direction", async () => {
        const { user } = setup();
        await screen.findByText("Koale");
        await user.type(screen.getByLabelText("Szukaj szkoły"), "  Liceum  ");
        await user.type(screen.getByLabelText("Szukaj miejscowości"), "  Łódź ");
        await user.click(screen.getByRole("button", { name: "Zastosuj" }));
        await user.click(screen.getByRole("button", { name: "Sortuj według" }));
        await user.click(screen.getByRole("option", { name: "Nazwa szkoły" }));
        const descending = screen.getByRole("checkbox", { name: "Kolejność od Z do A" });
        await user.click(descending);
        expect(descending).toBeChecked();
        await user.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
        expect(screen.getByLabelText("Szukaj szkoły")).toHaveValue("");
    });

    it("validates and saves a new ranking result", async () => {
        const { user, requests } = setup();
        await screen.findByText("Koale");
        await user.click(screen.getByRole("button", { name: "Dodaj wynik" }));
        await user.type(screen.getByLabelText("Nazwa drużyny"), "  Nowe Koale  ");
        await user.clear(screen.getByLabelText("Zdobyte punkty"));
        await user.type(screen.getByLabelText("Zdobyte punkty"), "12");
        await user.clear(screen.getByLabelText("Maksymalna liczba punktów"));
        await user.type(screen.getByLabelText("Maksymalna liczba punktów"), "10");
        await user.click(screen.getByRole("button", { name: "Potwierdź" }));
        expect(await screen.findByRole("alert")).toBeInTheDocument();
        await user.clear(screen.getByLabelText("Zdobyte punkty"));
        await user.type(screen.getByLabelText("Zdobyte punkty"), "8");
        await user.click(screen.getByRole("checkbox", { name: "Awans do kolejnego etapu" }));
        await user.click(screen.getByRole("button", { name: "Potwierdź" }));
        await waitFor(() =>
            expect(requests.some((r) => r.method === "PUT" && r.url.includes("ranking-data"))).toBe(
                true
            )
        );
        const saved = requests.find((r) => r.url.includes("ranking-data"))?.body as Record<
            string,
            unknown
        >;
        expect(saved).toMatchObject({
            teamName: "Nowe Koale",
            pointsAchived: 8,
            pointsMax: 10,
            hasQualifiedToNextEtap: true,
        });
    });

    it("edits an existing result and confirms deletion", async () => {
        const { user, requests } = setup();
        await screen.findByText("Koale");
        await user.click(screen.getByRole("button", { name: "Edytuj" }));
        expect(screen.getByText(/Puste pole szkoły/)).toBeInTheDocument();
        await user.clear(screen.getByLabelText("Nazwa drużyny"));
        await user.type(screen.getByLabelText("Nazwa drużyny"), "Koale Plus");
        await user.click(screen.getByRole("button", { name: "Potwierdź" }));
        await waitFor(() => expect(requests.some((r) => r.method === "PUT")).toBe(true));
        await screen.findByText("Koale");
        await user.click(screen.getByRole("button", { name: "Usuń", exact: true }));
        expect(screen.getByText(/Usunąć wynik drużyny/)).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Usuń wynik" }));
        await waitFor(() => expect(requests.some((r) => r.method === "DELETE")).toBe(true));
    });

    it("publishes a total ranking", async () => {
        const { user, requests } = setup({ public: false });
        await screen.findByText("Koale");
        await user.click(screen.getByRole("button", { name: "Opublikuj obie kategorie" }));
        expect(
            screen.getByText(/Przed publikacją sprawdź wyniki obu kategorii/)
        ).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Potwierdź" }));
        await waitFor(() =>
            expect(requests.some((r) => r.url.includes("total-ranking-make-public"))).toBe(true)
        );
    });

    it("requires confirmation before generating a closed series ranking", async () => {
        const { user, requests } = setup({ series: true, closed: true });
        await screen.findByText("Koale");
        await user.click(screen.getByRole("button", { name: "Przelicz rankingi serii" }));
        const confirm = screen.getByRole("button", { name: "Potwierdź" });
        expect(confirm).toBeDisabled();
        await user.click(screen.getByRole("checkbox", { name: /Potwierdzam zastąpienie/ }));
        expect(confirm).toBeEnabled();
        await user.click(confirm);
        await waitFor(() => expect(requests.some((r) => r.url.includes("generete"))).toBe(true));
    });

    it("shows the public warning and closes a modal on cancel", async () => {
        const { user } = setup({ public: true });
        await screen.findByText("Koale");
        expect(
            screen.getByText(/Zmiany wyników i awansu są od razu widoczne publicznie/)
        ).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Ukryj obie kategorie" }));
        await user.click(screen.getByRole("button", { name: "Anuluj" }));
        await waitFor(() =>
            expect(screen.queryByRole("button", { name: "Anuluj" })).not.toBeInTheDocument()
        );
    });
});
