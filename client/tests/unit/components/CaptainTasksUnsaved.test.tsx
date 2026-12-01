import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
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
function setup() {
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
    return renderWithRouter(<CaptainTasksPanel team={team} />);
}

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
});
