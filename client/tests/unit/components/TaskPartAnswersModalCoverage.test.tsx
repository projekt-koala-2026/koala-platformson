import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import TaskPartAnswersModal from "../../../src/components/TaskPartAnswersModal";
import type { ApiTaskAnswer, ApiTaskPart } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const part: ApiTaskPart = {
    id: "part-1",
    taskItemId: "task-1",
    name: "Część A",
    description: "",
    maxSubmissionLength: 20,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    version: 1,
    taskAnswerDtos: null,
};
const answers: ApiTaskAnswer[] = [
    {
        id: "answer-1",
        taskPartId: part.id,
        answer: "42",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        version: 2,
    },
];
it("obsługuje błąd początkowego pobrania", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}*`, () =>
            HttpResponse.json({}, { status: 500 })
        )
    );
    renderWithRouter(
        <TaskPartAnswersModal part={part} canEditExisting onClose={vi.fn()} onSaved={vi.fn()} />
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się pobrać wzorców");
    expect(screen.getByRole("status")).toHaveTextContent("Dane niedostępne");
    expect(screen.getByRole("button", { name: "Dodaj wzorzec" })).toBeDisabled();
});

it("waliduje długość i duplikaty oraz raportuje błędy API", async () => {
    let postCount = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}*`, () =>
            HttpResponse.json({ data: answers })
        ),
        http.post(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}`, () => {
            postCount += 1;
            return HttpResponse.json({ code: "KOALA_TASK_ANSWER_ALREADY_EXISTS" }, { status: 409 });
        })
    );
    const { user } = renderWithRouter(
        <TaskPartAnswersModal part={part} canEditExisting onClose={vi.fn()} onSaved={vi.fn()} />
    );
    const input = await screen.findByRole("textbox", { name: "Poprawna odpowiedź" });
    const submit = screen.getByRole("button", { name: "Dodaj wzorzec" });

    await user.type(input, " 42 ");
    await user.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Taki wzorzec odpowiedzi już istnieje"
    );

    await user.clear(input);
    await user.type(input, "42 nowe");
    await user.click(submit);
    await waitFor(() => expect(postCount).toBe(1));

    await user.clear(input);
    await user.type(input, "42 nowe");
    await user.click(submit);
    await waitFor(() => expect(postCount).toBe(2));
});

it("po zapisie obsługuje nieudane odświeżenie listy", async () => {
    let getCount = 0;
    server.use(
        http.get(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}*`, () => {
            getCount += 1;
            return getCount === 1
                ? HttpResponse.json({ data: [] })
                : HttpResponse.json({}, { status: 500 });
        }),
        http.post(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}`, () =>
            HttpResponse.json({ data: { ...answers[0], answer: "Nowa" } })
        )
    );
    const onSaved = vi.fn();
    const { user } = renderWithRouter(
        <TaskPartAnswersModal part={part} canEditExisting onClose={vi.fn()} onSaved={onSaved} />
    );
    const input = await screen.findByRole("textbox", { name: "Poprawna odpowiedź" });
    await user.type(input, "Nowa");
    await user.click(screen.getByRole("button", { name: "Dodaj wzorzec" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Zapisano zmianę, ale nie udało się odświeżyć wzorców"
    );
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("Ładowanie wzorców");
    expect(onSaved).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Dodaj wzorzec" })).toBeDisabled();
});

it("anuluje edycję i tryb usuwania, a błędy zapisu pokazuje użytkownikowi", async () => {
    server.use(
        http.get(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}*`, () =>
            HttpResponse.json({ data: answers })
        ),
        http.put(`${apiUrl}${apiEndpoints.taskAnswers(part.id)}/answer-1`, () =>
            HttpResponse.json({ message: "Konflikt wersji" }, { status: 409 })
        )
    );
    const { user } = renderWithRouter(
        <TaskPartAnswersModal part={part} canEditExisting onClose={vi.fn()} onSaved={vi.fn()} />
    );
    await screen.findByText("42");
    await user.click(screen.getByRole("button", { name: "Edytuj" }));
    const input = screen.getByRole("textbox", { name: "Poprawna odpowiedź" });
    expect(input).toHaveValue("42");
    await user.click(screen.getByRole("button", { name: "Anuluj edycję" }));
    expect(input).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Edytuj" }));
    await user.clear(input);
    await user.type(input, "Inne");
    await user.click(screen.getByRole("button", { name: "Zapisz wzorzec" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("BłądHTTP 409");

    await user.click(screen.getByRole("button", { name: "Anuluj edycję" }));
    await user.click(screen.getByRole("button", { name: "Usuń" }));
    expect(screen.getByText(/Usunąć wzorzec/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Anuluj edycję" }));
    expect(screen.getByRole("textbox", { name: "Poprawna odpowiedź" })).toBeInTheDocument();
});
