import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CompetitionTasksScreen from "../../../src/screens/admin/CompetitionTasksScreen";
import type { Role } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { storeSession } from "../../../src/utils/authService";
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
const signIn = (role: Role) =>
    storeSession({ id: "current", roles: [role], version: 1, createdAt: "", updatedAt: "" });

describe("zadania konkursowe z podpunktami", () => {
    beforeEach(() => signIn("ORGANIZATION_ADMIN"));

    it("edytor może dodawać zadania, podpunkty i wzorce, a zmiany istniejących danych są dostępne administratorowi", async () => {
        signIn("ORGANIZATION_EDITOR");
        let body: unknown;
        const answersUrl = apiUrl + apiEndpoints.taskAnswers(part.id);
        server.use(
            ...common(),
            http.get(answersUrl, () => HttpResponse.json({ data: [{ id: "key", answer: "5" }] })),
            http.post(answersUrl, async ({ request }) => {
                body = await request.json();
                return HttpResponse.json({ data: {} }, { status: 201 });
            })
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await screen.findByText(task.name);
        expect(screen.getByRole("button", { name: "Dodaj zadanie" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Dodaj podpunkt" })).toBeEnabled();
        expect(
            screen.queryByRole("button", { name: /Edytuj|Usuń|Wgraj PDF/ })
        ).not.toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Wzorce odpowiedzi" }));
        const modal = within(screen.getByRole("dialog"));
        await modal.findByText("5");
        expect(modal.queryByRole("button", { name: /Edytuj|Usuń/ })).not.toBeInTheDocument();
        await user.type(modal.getByLabelText("Poprawna odpowiedź"), "6");
        await user.click(modal.getByRole("button", { name: "Dodaj wzorzec" }));
        await waitFor(() => expect(body).toEqual({ answer: "6" }));
    });

    it("edytor podmienia istniejący PDF bez edycji terminów", async () => {
        signIn("ORGANIZATION_EDITOR");
        const windowOpen = "2026-01-01T10:00:00Z";
        const windowClose = "2026-01-02T10:00:00Z";
        server.use(
            http.get(`${apiUrl}${apiEndpoints.editions}`, () =>
                HttpResponse.json({
                    data: [
                        {
                            ...edition,
                            hasTaskFile: true,
                            taskFileTimeWindowOpen: windowOpen,
                            taskFileTimeWindowClose: windowClose,
                        },
                    ],
                })
            ),
            ...common()
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await user.click(await screen.findByRole("button", { name: "Zmień PDF" }));
        const modal = within(screen.getByRole("dialog", { name: "Zmień PDF z zadaniami" }));
        expect(modal.queryByLabelText(/Dostępny od|Dostępny do/)).not.toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: /Dostępność|Usuń PDF/ })
        ).not.toBeInTheDocument();
        await user.upload(
            modal.getByLabelText(/Wybierz lub przeciągnij PDF/),
            new File(["PDF"], "zadania.pdf", { type: "application/pdf" })
        );
        const upload = vi
            .spyOn(globalThis, "fetch")
            .mockResolvedValueOnce(
                new Response("PDF", { headers: { "Content-Type": "application/pdf" } })
            );
        try {
            await user.click(modal.getByRole("button", { name: "Zapisz" }));
            await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
            const [url, options] = upload.mock.calls[0];
            expect(url).toBe(apiUrl + apiEndpoints.editionTaskFile(edition.id));
            expect(options?.method).toBe("PUT");
            const uploaded = options?.body as FormData;
            expect(uploaded.get("Version")).toBe("1");
            expect(uploaded.get("WindowOpen")).toBe(windowOpen);
            expect(uploaded.get("WindowClose")).toBe(windowClose);
            expect((uploaded.get("File") as File).name).toBe("zadania.pdf");
        } finally {
            upload.mockRestore();
        }
    });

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
    it("prosi o potwierdzenie przejścia na jedną odpowiedź i pozwala zachować podpunkty", async () => {
        server.use(...common());
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await screen.findByText(task.name);
        await user.click(screen.getByRole("button", { name: "Dodaj zadanie" }));
        const modal = within(screen.getByRole("dialog", { name: "Dodaj zadanie" }));
        await user.type(modal.getByLabelText("Nazwa zadania"), "Nowe zadanie");
        await user.click(modal.getByRole("radio", { name: "Odpowiedzi na podpunkty" }));
        await user.click(modal.getByRole("button", { name: "Dodaj podpunkt" }));
        await user.click(modal.getByRole("radio", { name: "Jedna odpowiedź" }));
        expect(await modal.findByRole("alert")).toHaveTextContent(
            "Pozostanie tylko pierwsze pole odpowiedzi"
        );
        await user.click(modal.getByRole("button", { name: "Zachowaj podpunkty" }));
        expect(modal.getByRole("radio", { name: "Odpowiedzi na podpunkty" })).toBeChecked();
        await user.click(modal.getByRole("button", { name: "Anuluj" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("usuwa roboczy podpunkt i pozostawia formularz po błędzie tworzenia zadania", async () => {
        server.use(
            ...common(),
            http.post(root, () =>
                HttpResponse.json({ detail: "Nie można zapisać zadania." }, { status: 500 })
            )
        );
        const { user } = renderWithRouter(<CompetitionTasksScreen />);
        await screen.findByText(task.name);
        await user.click(screen.getByRole("button", { name: "Dodaj zadanie" }));
        const modal = within(screen.getByRole("dialog", { name: "Dodaj zadanie" }));
        await user.type(modal.getByLabelText("Nazwa zadania"), "Nowe zadanie");
        await user.click(modal.getByRole("radio", { name: "Odpowiedzi na podpunkty" }));
        await user.click(modal.getByRole("button", { name: "Dodaj podpunkt" }));
        const second = modal.getByRole("heading", { name: "Podpunkt 2" }).closest("section")!;
        await user.click(within(second).getByRole("button", { name: "Usuń podpunkt" }));
        expect(modal.queryByRole("heading", { name: "Podpunkt 2" })).not.toBeInTheDocument();
        await user.click(modal.getByRole("button", { name: "Zapisz" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Nie można zapisać zadania");
        expect(screen.getByRole("dialog", { name: "Dodaj zadanie" })).toBeInTheDocument();
    });
});
