import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import CompetitionTasksScreen from "../../../src/screens/admin/CompetitionTasksScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));
const edition = { id: "ed", name: "Edycja próbna", state: "ACTIVE", version: 1 };
const series = {
    id: "s",
    editionId: edition.id,
    name: "Seria pierwsza",
    state: "ACTIVE",
    answerOpen: "2026-01-01T00:00:00Z",
    answerClose: "2027-01-01T00:00:00Z",
};
const part = {
    id: "p",
    taskItemId: "t",
    name: "a)",
    description: "Sam wynik",
    maxSubmissionLength: 50,
    version: 1,
    taskAnswerDtos: [],
};
const task = {
    id: "t",
    etap1SeriesId: series.id,
    name: "Zadanie pierwsze",
    isPrimarySchoolTask: true,
    isSecondarySchoolTask: false,
    taskPartDtos: [part],
    version: 1,
};
const root = `${apiUrl}${apiEndpoints.competitionTasks(edition.id, series.id)}`;
const common = () => [
    http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: [edition] })),
    http.get(`${apiUrl}${apiEndpoints.subeditions(edition.id)}`, () =>
        HttpResponse.json({ data: [series] })
    ),
    http.get(root, () => HttpResponse.json({ data: [task] })),
];
describe("zadania konkursowe z podpunktami", () => {
    it("tworzy zadanie z osobnymi polami odpowiedzi i równoważnymi wzorcami", async () => {
        const bodies: unknown[] = [];
        server.use(
            ...common(),
            http.post(root, async ({ request }) => {
                bodies.push(await request.json());
                return HttpResponse.json({ data: task }, { status: 201 });
            })
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await screen.findByText(task.name);
        await user.click(await screen.findByRole("button", { name: "Dodaj zadanie" }));
        const modal = within(screen.getByRole("dialog", { name: "Dodaj zadanie" }));
        await user.type(modal.getByLabelText("Nazwa zadania"), "Ułamki");
        await user.click(modal.getByRole("radio", { name: "Odpowiedzi na podpunkty" }));
        const name = modal.getByLabelText("Nazwa podpunktu lub pola");
        await user.clear(name);
        await user.type(name, "a) Ułamek");
        await user.type(modal.getByLabelText(/Wzorce poprawnej odpowiedzi/), "1/2\n0,5");
        await user.click(modal.getByRole("button", { name: "Dodaj podpunkt" }));
        await user.click(modal.getByRole("button", { name: "Zapisz" }));
        await waitFor(() => expect(bodies).toHaveLength(1));
        expect(bodies[0]).toEqual({
            name: "Ułamki",
            isPrimarySchoolTask: true,
            isSecondarySchoolTask: false,
            taskPartCreateDtos: [
                {
                    name: "a) Ułamek",
                    description: "",
                    maxSubmissionLength: 200,
                    taskAnswerCreateDtos: [{ answer: "1/2" }, { answer: "0,5" }],
                },
                { name: "b)", description: "", maxSubmissionLength: 200, taskAnswerCreateDtos: [] },
            ],
        });
    }, 15_000);
    it("pokazuje nazwę edytowanego podpunktu zamiast numeru jego pola w modalu", async () => {
        server.use(...common());
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await user.click(await screen.findByRole("button", { name: "Edytuj podpunkt" }));
        const modal = within(screen.getByRole("dialog", { name: "Edytuj podpunkt" }));
        expect(modal.getByRole("heading", { name: "Podpunkt — a)" })).toBeInTheDocument();
        expect(modal.queryByRole("heading", { name: "Podpunkt 1" })).not.toBeInTheDocument();
    });
    it("nie wysyła ponownie identycznego wzorca i wyświetla polski komunikat", async () => {
        let writes = 0;
        const answers = apiUrl + apiEndpoints.taskAnswers(part.id);
        server.use(
            ...common(),
            http.get(answers, () =>
                HttpResponse.json({ data: [{ id: "key", answer: "5", version: 1 }] })
            ),
            http.post(answers, () => {
                writes++;
                return HttpResponse.json({ data: {} });
            })
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await user.click(await screen.findByRole("button", { name: "Wzorce odpowiedzi" }));
        const modal = within(screen.getByRole("dialog", { name: "Wzorce odpowiedzi — a)" }));
        await modal.findByText("5");
        await user.type(modal.getByLabelText("Poprawna odpowiedź"), " 5 ");
        await user.click(modal.getByRole("button", { name: "Dodaj wzorzec" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Taki wzorzec odpowiedzi już istnieje"
        );
        expect(writes).toBe(0);
    });
    it("zachowuje formularz i pokazuje błąd, gdy API odrzuci edycję nagłówka zadania", async () => {
        const bodies: unknown[] = [];
        server.use(
            ...common(),
            http.put(`${root}/${task.id}`, async ({ request }) => {
                bodies.push(await request.json());
                return HttpResponse.json({ detail: "Seria została zamknięta" }, { status: 409 });
            })
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await user.click(await screen.findByRole("button", { name: "Edytuj zadanie" }));
        const modal = within(screen.getByRole("dialog", { name: "Edytuj zadanie" }));
        await user.clear(modal.getByLabelText("Nazwa zadania"));
        await user.type(modal.getByLabelText("Nazwa zadania"), "Nowa nazwa");
        await user.click(modal.getByRole("button", { name: "Zapisz" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Seria została zamknięta");
        expect(modal.getByLabelText("Nazwa zadania")).toHaveValue("Nowa nazwa");
        expect(bodies[0]).toEqual({
            name: "Nowa nazwa",
            isPrimarySchoolTask: true,
            isSecondarySchoolTask: false,
        });
    });
    it("zapisuje wzorzec przez identyfikator podpunktu z jego wersją", async () => {
        const bodies: unknown[] = [];
        const answers = `${apiUrl}${apiEndpoints.taskAnswers(part.id)}`;
        server.use(
            ...common(),
            http.get(answers, () =>
                HttpResponse.json({
                    data: [{ id: "answer", taskPartId: part.id, answer: "5", version: 3 }],
                })
            ),
            http.put(`${answers}/answer`, async ({ request }) => {
                bodies.push(await request.json());
                return HttpResponse.json({ data: {} });
            })
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await user.click(await screen.findByRole("button", { name: "Wzorce odpowiedzi" }));
        const modal = within(screen.getByRole("dialog", { name: "Wzorce odpowiedzi — a)" }));
        await user.click(await modal.findByRole("button", { name: "Edytuj" }));
        await user.clear(modal.getByLabelText("Poprawna odpowiedź"));
        await user.type(modal.getByLabelText("Poprawna odpowiedź"), "6");
        await user.click(modal.getByRole("button", { name: "Zapisz wzorzec" }));
        await waitFor(() => expect(bodies).toEqual([{ answer: "6", version: 3 }]));
    });
});
