import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse, type RequestHandler } from "msw";
import { describe, expect, it, vi } from "vitest";
import CaptainTasksPanel from "../../../src/components/CaptainTasksPanel";
import type { ApiTeam } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const team: ApiTeam = {
    id: "team",
    editionId: "edition",
    schoolId: "school",
    name: "Koale",
    tier: "TIER_1",
    isCensored: false,
    createdAt: "",
    updatedAt: "",
    version: 1,
    teamCaptain: null,
    teamGuardian: null,
    teamMembers: [],
    joinCode: null,
};
const series = {
    id: "series",
    editionId: team.editionId,
    name: "Seria otwarta",
    state: "ACTIVE",
    answerOpen: new Date(Date.now() - 86400000).toISOString(),
    answerClose: new Date(Date.now() + 86400000).toISOString(),
};
const tasks = ["Pierwsze", "Drugie"].map((name, index) => ({
    id: `task-${index}`,
    name,
    etap1SeriesId: series.id,
    isPrimarySchoolTask: true,
    isSecondarySchoolTask: false,
    taskPartDtos: [
        {
            id: `part-${index}`,
            taskItemId: `task-${index}`,
            name: `Pole ${index + 1}`,
            maxSubmissionLength: 100,
        },
    ],
}));
function setup(overrides: RequestHandler[] = []) {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
            HttpResponse.json({ data: [{ id: team.editionId, state: "ACTIVE" }] })
        ),
        http.get(`${apiUrl}${apiEndpoints.subeditions(team.editionId)}`, () =>
            HttpResponse.json({ data: [series] })
        ),
        http.get(`${apiUrl}${apiEndpoints.activeTaskItems}`, () =>
            HttpResponse.json({ data: tasks })
        ),
        ...tasks.map((task, index) =>
            http.get(
                `${apiUrl}${apiEndpoints.teamTaskSubmission(task.taskPartDtos[0].id, team.id, series.id)}`,
                () =>
                    HttpResponse.json({
                        data: { submission: index ? "Druga zapisana" : "Zapisana", version: 1 },
                    })
            )
        )
    );
    if (overrides.length) server.use(...overrides);
    return renderWithRouter(<CaptainTasksPanel team={team} />);
}

it("pokazuje nazwane odpowiedzi po zamknięciu serii bez formularza zapisu", async () => {
    const pageSizes: string[] = [];
    const { user } = setup([
        http.get(`${apiUrl}${apiEndpoints.subeditions(team.editionId)}`, () =>
            HttpResponse.json({
                data: [
                    {
                        ...series,
                        state: "CLOSED",
                        answerClose: new Date(Date.now() - 1000).toISOString(),
                    },
                ],
            })
        ),
        http.get(
            `${apiUrl}${apiEndpoints.activeTaskItems}`,
            () => new HttpResponse(null, { status: 404 })
        ),
        http.get(
            `${apiUrl}${apiEndpoints.teamSeriesSubmissions(team.id, series.id)}`,
            ({ request }) => {
                pageSizes.push(new URL(request.url).searchParams.get("PageSize")!);
                return HttpResponse.json({
                    data: [
                        {
                            taskPartId: "part",
                            taskName: "Obliczenia",
                            taskPartName: "Wynik",
                            submission: "42",
                            state: "PASS",
                        },
                    ],
                });
            }
        ),
    ]);
    expect(await screen.findByRole("heading", { name: "Obliczenia · Wynik" })).toBeVisible();
    expect(screen.getByText("42")).toBeVisible();
    expect(screen.getByText("Poprawna")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Zapisz odpowiedź" })).not.toBeInTheDocument();
    expect(
        screen.getAllByRole("navigation", { name: /Strony przesłanych odpowiedzi/ })
    ).toHaveLength(2);
    const bottom = within(
        screen.getByRole("navigation", { name: "Strony przesłanych odpowiedzi — pod wynikami" })
    );
    await user.click(bottom.getByRole("button", { name: "Na stronie" }));
    await user.click(screen.getByRole("option", { name: "30" }));
    await waitFor(() => expect(pageSizes).toEqual(["10", "30"]));
    expect(
        await screen.findAllByText(/Strona 1 z 1.*Wyniki: 1–1 z 1.*Wyświetlono: 1/)
    ).toHaveLength(2);
});

describe("ochrona niezapisanych odpowiedzi kapitana", () => {
    it("pozwala anulować zmianę zadania bez utraty treści i wymaga świadomego odrzucenia zmian", async () => {
        const { user } = setup();
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.type(input, "Robocza odpowiedź");
        await user.click(screen.getByRole("button", { name: "Zadanie" }));
        await user.click(screen.getByRole("option", { name: "Drugie" }));
        const modal = within(screen.getByRole("dialog", { name: "Niezapisane odpowiedzi" }));
        await user.click(modal.getByRole("button", { name: "Wróć do odpowiedzi" }));
        expect(screen.getByRole("textbox", { name: "Pole 1" })).toHaveValue("Robocza odpowiedź");
        await user.click(screen.getByRole("button", { name: "Zadanie" }));
        await user.click(screen.getByRole("option", { name: "Drugie" }));
        await user.click(screen.getByRole("button", { name: "Odrzuć zmiany i przejdź" }));
        expect(await screen.findByRole("textbox", { name: "Pole 2" })).toHaveValue(
            "Druga zapisana"
        );
    });

    it("nie ostrzega po zapisaniu odpowiedzi ani po przywróceniu jej początkowej treści", async () => {
        let savedBody: unknown;
        server.use(
            http.put(
                `${apiUrl}${apiEndpoints.teamTaskSubmission("part-0", team.id, series.id)}`,
                async ({ request }) => {
                    savedBody = await request.json();
                    return HttpResponse.json({ data: { submission: "Nowa", version: 2 } });
                }
            )
        );
        const { user } = setup();
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.type(input, "Nowa");
        const beforeSaving = new Event("beforeunload", { cancelable: true });
        fireEvent(window, beforeSaving);
        expect(beforeSaving.defaultPrevented).toBe(true);
        await user.click(screen.getByRole("button", { name: "Zapisz odpowiedź" }));
        await screen.findByText("Odpowiedź zapisana.");
        expect(savedBody).toEqual({ submission: "Nowa", version: 1 });
        const afterSaving = new Event("beforeunload", { cancelable: true });
        fireEvent(window, afterSaving);
        expect(afterSaving.defaultPrevented).toBe(false);
        await user.type(input, "x");
        await user.keyboard("{Backspace}");
        await user.click(screen.getByRole("button", { name: "Zadanie" }));
        await user.click(screen.getByRole("option", { name: "Drugie" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(await screen.findByRole("textbox", { name: "Pole 2" })).toHaveValue(
            "Druga zapisana"
        );
    });

    it("zachowuje treść i ochronę przejścia po odrzuconym zapisie", async () => {
        server.use(
            http.put(
                `${apiUrl}${apiEndpoints.teamTaskSubmission("part-0", team.id, series.id)}`,
                () => HttpResponse.json({ detail: "Conflict" }, { status: 409 })
            )
        );
        const { user } = setup();
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.type(input, "Zachowaj mnie");
        await user.click(screen.getByRole("button", { name: "Zapisz odpowiedź" }));
        await screen.findByRole("alert");
        expect(input).toHaveValue("Zachowaj mnie");
        await user.click(screen.getByRole("button", { name: "Zadanie" }));
        await user.click(screen.getByRole("option", { name: "Drugie" }));
        expect(screen.getByRole("dialog", { name: "Niezapisane odpowiedzi" })).toBeInTheDocument();
    });

    it("rejects blank answers without sending a write request", async () => {
        const put = vi.fn();
        server.use(
            http.put(
                `${apiUrl}${apiEndpoints.teamTaskSubmission("part-0", team.id, series.id)}`,
                put
            )
        );
        const { user } = setup();
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.click(screen.getByRole("button", { name: "Zapisz odpowiedź" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(/Wpisz odpowied/);
        expect(put).not.toHaveBeenCalled();
    });

    it("creates a first answer with version zero when the submission endpoint returns not found", async () => {
        let payload: unknown;
        const target = `${apiUrl}${apiEndpoints.teamTaskSubmission("part-0", team.id, series.id)}`;
        const overrides: RequestHandler[] = [
            http.get(target, () => new HttpResponse(null, { status: 404 })),
            http.put(target, async ({ request }) => {
                payload = await request.json();
                return HttpResponse.json({ data: { submission: "First answer", version: 1 } });
            }),
        ];
        const { user } = setup(overrides);
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.type(input, "First answer");
        await user.click(screen.getByRole("button", { name: "Zapisz odpowiedź" }));

        await screen.findByText("Odpowiedź zapisana.");
        expect(payload).toEqual({ submission: "First answer", version: 0 });
    });

    it("enforces the field length and reports the live count on a long mocked answer", async () => {
        const { user } = setup();
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.type(input, "x".repeat(130));

        expect(input).toHaveValue("x".repeat(100));
        expect(screen.getByText(/100 \/ 100/)).toBeInTheDocument();
    });

    it("keeps an edited answer available after an unexpected write failure", async () => {
        server.use(
            http.put(
                `${apiUrl}${apiEndpoints.teamTaskSubmission("part-0", team.id, series.id)}`,
                () => new HttpResponse(null, { status: 500 })
            )
        );
        const { user } = setup();
        const input = await screen.findByRole("textbox", { name: "Pole 1" });
        await waitFor(() => expect(input).toBeEnabled());
        await user.clear(input);
        await user.type(input, "Retain this draft");
        await user.click(screen.getByRole("button", { name: "Zapisz odpowiedź" }));

        expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 500");
        expect(input).toHaveValue("Retain this draft");
    });

    it("filters secondary-only mock tasks from a primary-school team's task list", async () => {
        const secondaryTask = {
            ...tasks[0],
            id: "secondary-task",
            name: "Secondary only task",
            isPrimarySchoolTask: false,
            isSecondarySchoolTask: true,
            taskPartDtos: [{ ...tasks[0].taskPartDtos[0], id: "secondary-part" }],
        };
        const { user } = setup([
            http.get(`${apiUrl}${apiEndpoints.activeTaskItems}`, () =>
                HttpResponse.json({ data: [...tasks, secondaryTask] })
            ),
        ]);

        await screen.findByRole("textbox", { name: "Pole 1" });
        await user.click(screen.getByRole("button", { name: "Zadanie" }));

        expect(screen.getAllByRole("option")).toHaveLength(2);
        expect(
            screen.queryByRole("option", { name: "Secondary only task" })
        ).not.toBeInTheDocument();
    });

    it("pokazuje pusty podgląd dla zakończonej serii bez odpowiedzi", async () => {
        setup([
            http.get(`${apiUrl}${apiEndpoints.subeditions(team.editionId)}`, () =>
                HttpResponse.json({ data: [{ ...series, state: "CLOSED" }] })
            ),
            http.get(`${apiUrl}${apiEndpoints.teamSeriesSubmissions(team.id, series.id)}`, () =>
                HttpResponse.json({ errorCode: "KOALA_TASK_SUBMISSION_NOT_FOUND" }, { status: 404 })
            ),
        ]);

        expect(
            await screen.findByText("Nie przesłano odpowiedzi w tej serii.")
        ).toBeInTheDocument();
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });
});
