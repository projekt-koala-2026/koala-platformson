import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import AdminReviewsScreen from "../../../src/screens/admin/AdminReviewsScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const row = {
    etap1SeriesId: "series",
    teamId: "team",
    taskItemId: "task",
    taskPartId: "part",
    taskName: "Zadanie pierwsze",
    taskPartName: "a) Wynik",
    taskPartDescription: "Wpisz wynik",
    submission: "42",
    updatedAt: null,
    version: 4,
    reviewer1Id: "a",
    reviewer2Id: "b",
    review1Score: true,
    review2Score: false,
    autoReviewState: null,
    state: "CONFLICT",
};
const context = () =>
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [{ id: "edition", name: "Konkurs", state: "ACTIVE" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.rankingSeries("edition")}`, () =>
            HttpResponse.json({
                data: [
                    {
                        id: "series",
                        editionId: "edition",
                        name: "Seria 1",
                        state: "CLOSED",
                        answerOpen: "2020-01-01T00:00:00Z",
                        answerClose: "2020-02-01T00:00:00Z",
                    },
                ],
            })
        ),
        http.get(`${apiUrl}${apiEndpoints.teams}`, () =>
            HttpResponse.json({ data: [{ id: "team", name: "Koale" }] })
        )
    );

it("zapisuje negatywne rozstrzygnięcie z wersją i odświeża kolejkę bez przeliczania rankingu", async () => {
    context();
    let resolved = false;
    let payload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.adminReviewConflicts}`, ({ request }) => {
            expect(new URL(request.url).searchParams.get("etap1SeriesId")).toBe("series");
            return HttpResponse.json({
                data: resolved ? [] : [row],
                pagination: { pageNumber: 0, pageSize: 10, totalNumber: resolved ? 0 : 1 },
            });
        }),
        http.put(
            `${apiUrl}${apiEndpoints.adminReview("series", "team", "part", true)}`,
            async ({ request }) => {
                payload = await request.json();
                resolved = true;
                return HttpResponse.json({
                    data: {
                        ...row,
                        state: "FAIL",
                        review1Score: false,
                        review2Score: false,
                        version: 5,
                    },
                });
            }
        )
    );
    const { user } = renderWithRouter(<AdminReviewsScreen />);
    await user.click(
        await screen.findByRole("button", { name: "Rozstrzygnij konflikt" }, { timeout: 10000 })
    );
    expect(screen.getAllByRole("navigation", { name: /Strony odpowiedzi/ })).toHaveLength(2);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("42")).toBeInTheDocument();
    await user.click(dialog.getByRole("radio", { name: "Niepoprawna" }));
    await user.click(dialog.getByRole("button", { name: "Zapisz ocenę" }));
    await waitFor(() => expect(payload).toEqual({ score: false, version: 4 }));
    expect(await screen.findByText("Brak konfliktów ocen w wybranej serii.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Strony odpowiedzi/ })).not.toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent(
        "rankingi wymagają osobnego przeliczenia"
    );
});

it("po konflikcie wersji wymaga ponownej decyzji na aktualnych danych", async () => {
    context();
    let version = 4;
    const payloads: unknown[] = [];
    server.use(
        http.get(`${apiUrl}${apiEndpoints.adminReviewConflicts}`, () =>
            HttpResponse.json({ data: [{ ...row, version }] })
        ),
        http.put(
            `${apiUrl}${apiEndpoints.adminReview("series", "team", "part", true)}`,
            async ({ request }) => {
                payloads.push(await request.json());
                version = 5;
                return HttpResponse.json(
                    { errorCode: "KOALA_RESOURCE_VERSION_CONFLICT" },
                    { status: 409 }
                );
            }
        )
    );
    const { user } = renderWithRouter(<AdminReviewsScreen />);
    await user.click(
        await screen.findByRole("button", { name: "Rozstrzygnij konflikt" }, { timeout: 10000 })
    );
    await user.click(screen.getByRole("radio", { name: "Poprawna" }));
    await user.click(screen.getByRole("button", { name: "Zapisz ocenę" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(
        await screen.findByRole("button", { name: "Rozstrzygnij konflikt" }, { timeout: 10000 })
    );
    expect(screen.getByRole("button", { name: "Zapisz ocenę" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Niepoprawna" }));
    await user.click(screen.getByRole("button", { name: "Zapisz ocenę" }));
    await waitFor(() =>
        expect(payloads).toEqual([
            { score: true, version: 4 },
            { score: false, version: 5 },
        ])
    );
});

it("pokazuje nieprzesłane podpunkty, blokuje ich ocenę i pozwala korygować zgodne false w zamkniętej serii", async () => {
    context();
    let payload: unknown;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.adminReviewConflicts}`, () =>
            HttpResponse.json({ data: [] })
        ),
        http.get(`${apiUrl}${apiEndpoints.adminTeamSubmissions("series", "team")}`, () =>
            HttpResponse.json({
                data: [
                    { ...row, state: "FAIL", review1Score: false },
                    {
                        ...row,
                        taskPartId: "empty",
                        taskPartName: "b) Puste",
                        state: "UNANSWERED",
                        submission: null,
                        reviewer1Id: null,
                        review1Score: null,
                        review2Score: null,
                        version: null,
                    },
                ],
            })
        ),
        http.put(
            `${apiUrl}${apiEndpoints.adminReview("series", "team", "part", false)}`,
            async ({ request }) => {
                payload = await request.json();
                return HttpResponse.json({
                    data: { ...row, state: "PASS", review1Score: true, review2Score: true },
                });
            }
        )
    );
    const { user } = renderWithRouter(<AdminReviewsScreen />);
    await user.click(await screen.findByRole("button", { name: "Odpowiedzi drużyny" }));
    await screen.findByText("b) Puste");
    const articles = screen.getAllByRole("article");
    expect(within(articles[1]).getByRole("button", { name: "Zmień ocenę" })).toBeDisabled();
    await user.click(within(articles[0]).getByRole("button", { name: "Zmień ocenę" }));
    await user.click(screen.getByRole("radio", { name: "Poprawna" }));
    await user.click(screen.getByRole("button", { name: "Zapisz ocenę" }));
    await waitFor(() => expect(payload).toEqual({ score: true, version: 4 }));
});

it("reports an edition loading failure and can retry the context request", async () => {
    let failed = true;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            failed
                ? HttpResponse.json({ detail: "Edycje niedostępne." }, { status: 500 })
                : HttpResponse.json({ data: [{ id: "edition", name: "Konkurs", state: "ACTIVE" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.rankingSeries("edition")}`, () =>
            HttpResponse.json({ data: [] })
        ),
        http.get(`${apiUrl}${apiEndpoints.teams}`, () => HttpResponse.json({ data: [] }))
    );
    const { user } = renderWithRouter(<AdminReviewsScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać edycji");
    failed = false;
    await user.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(await screen.findByRole("button", { name: "Konflikty ocen" })).toBeInTheDocument();
});

it("filters the team answer list to a selected task and shows unavailable response errors", async () => {
    context();
    server.use(
        http.get(`${apiUrl}${apiEndpoints.adminTeamSubmissions("series", "team")}`, () =>
            HttpResponse.json({ detail: "Odpowiedzi niedostępne." }, { status: 404 })
        )
    );
    const { user } = renderWithRouter(<AdminReviewsScreen />);
    await user.click(await screen.findByRole("button", { name: "Odpowiedzi drużyny" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Odpowiedzi są niedostępne");
});
