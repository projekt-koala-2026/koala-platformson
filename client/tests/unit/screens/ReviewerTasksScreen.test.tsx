import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import ReviewerTasksScreen from "../../../src/screens/admin/ReviewerTasksScreen";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));

const reviewerId = "reviewer-1";
const edition = {
    id: "edition-1",
    name: "Mock edition",
    state: "ACTIVE",
    teamRegisterOpen: "2026-01-01T00:00:00Z",
    teamRegisterClose: "2026-12-31T00:00:00Z",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
};
const series = {
    id: "series-1",
    editionId: edition.id,
    name: "Mock review series",
    state: "ACTIVE",
    answerOpen: "2026-01-01T00:00:00Z",
    answerClose: "2026-06-01T00:00:00Z",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
};
const part = {
    id: "part-1",
    taskItemId: "task-1",
    name: "a) Mock part",
    description: "Mock task part description",
    maxSubmissionLength: 300,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
    taskAnswerDtos: [],
};
const task = {
    id: "task-1",
    etap1SeriesId: series.id,
    name: "Mock review task",
    isPrimarySchoolTask: true,
    isSecondarySchoolTask: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
    taskPartDtos: [part],
};
const submissionsUrl = `${apiUrl}${apiEndpoints.reviewerSubmissions}`;
const editionsUrl = `${apiUrl}${apiEndpoints.editions}`;
const seriesUrl = `${apiUrl}${apiEndpoints.subeditions(edition.id)}`;
const tasksUrl = `${apiUrl}${apiEndpoints.competitionTasks(edition.id, series.id)}`;

const submission = (index = 0, overrides: Record<string, unknown> = {}) => ({
    teamId: `team-${index}`,
    taskItemId: task.id,
    taskPartId: part.id,
    submission: `Mock answer ${index}`,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
    reviewer1Id: reviewerId,
    reviewer2Id: "reviewer-2",
    autoReviewState: null,
    review1Score: null,
    review2Score: null,
    ...overrides,
});

const mockReviewerData = (items: unknown[]) => {
    localStorage.setItem("userId", reviewerId);
    server.use(
        http.get(submissionsUrl, () => HttpResponse.json({ data: items })),
        http.get(editionsUrl, () => HttpResponse.json({ data: [edition] })),
        http.get(seriesUrl, () => HttpResponse.json({ data: [series] })),
        http.get(tasksUrl, () => HttpResponse.json({ data: [task] }))
    );
};

it("shows the assigned-answer empty state for a reviewer with no mock assignments", async () => {
    mockReviewerData([]);
    renderWithRouter(<ReviewerTasksScreen />);

    expect(await screen.findByText(/Nie masz przydzielonych odpowiedzi/)).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
});

it("renders a large mock review queue as responsive cards", async () => {
    mockReviewerData(Array.from({ length: 42 }, (_, index) => submission(index)));
    const { container } = renderWithRouter(<ReviewerTasksScreen />);

    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(42);
    expect(cards[41]).toHaveTextContent("Odpowiedź 42");
    expect(cards[0]).toHaveClass("p-5");
    expect(cards[0].querySelector("div.flex.flex-wrap")).toBeInTheDocument();
    expect(container.querySelector("main .sm\\:grid-cols-2")).toBeInTheDocument();
});

it("marks conflicting mock scores and keeps the answer review action available", async () => {
    mockReviewerData([submission(0, { review1Score: true, review2Score: false })]);
    renderWithRouter(<ReviewerTasksScreen />);

    const card = (await screen.findAllByRole("article"))[0];
    expect(card).toHaveClass("border-danger-border", "bg-danger-soft");
    expect(screen.getByText("Konflikt opinii")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zmień ocenę" })).toBeEnabled();
});

it("saves the selected reviewer score and closes the modal after success", async () => {
    const item = submission();
    let payload: unknown;
    mockReviewerData([item]);
    server.use(
        http.put(
            `${apiUrl}${apiEndpoints.reviewerScore(part.id, item.teamId, series.id)}`,
            async ({ request }) => {
                payload = await request.json();
                return HttpResponse.json({ data: { ...item, review1Score: true, version: 2 } });
            }
        )
    );
    const { user } = renderWithRouter(<ReviewerTasksScreen />);

    await user.click(await screen.findByRole("button", { name: "Oceń" }));
    expect(screen.getByText("Mock answer 0")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Poprawna" }));
    await user.click(screen.getByRole("button", { name: "Zapisz ocenę" }));

    await waitFor(() => expect(payload).toEqual({ score: true }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Zapisano ocen/);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("keeps the modal answer visible and reports a conflict when the server rejects a score", async () => {
    const item = submission();
    mockReviewerData([item]);
    server.use(
        http.put(
            `${apiUrl}${apiEndpoints.reviewerScore(part.id, item.teamId, series.id)}`,
            () => new HttpResponse(null, { status: 409 })
        )
    );
    const { user } = renderWithRouter(<ReviewerTasksScreen />);

    await user.click(await screen.findByRole("button", { name: "Oceń" }));
    await user.click(screen.getByRole("radio", { name: "Niepoprawna" }));
    await user.click(screen.getByRole("button", { name: "Zapisz ocenę" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/zmieniona/);
    expect(screen.getByText("Mock answer 0")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Ocena odpowiedzi" })).toBeInTheDocument();
});

it("refreshes the queue and lets the reviewer cancel an open score dialog", async () => {
    let submissionsLoads = 0;
    mockReviewerData([submission()]);
    server.use(
        http.get(submissionsUrl, () => {
            submissionsLoads += 1;
            return HttpResponse.json({ data: [submission()] });
        })
    );
    const { user } = renderWithRouter(<ReviewerTasksScreen />);

    await user.click(await screen.findByRole("button", { name: /Oce/ }));
    await user.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Odśwież odpowiedzi/ }));
    await waitFor(() => expect(submissionsLoads).toBe(2));
    expect(await screen.findAllByRole("article")).toHaveLength(1);
});

it("shows a general save error and keeps the selected answer open", async () => {
    const item = submission();
    mockReviewerData([item]);
    server.use(
        http.put(
            `${apiUrl}${apiEndpoints.reviewerScore(part.id, item.teamId, series.id)}`,
            () => new HttpResponse(null, { status: 500 })
        )
    );
    const { user } = renderWithRouter(<ReviewerTasksScreen />);
    await user.click(await screen.findByRole("button", { name: /Oce/ }));
    await user.click(screen.getByRole("radio", { name: "Poprawna" }));
    await user.click(screen.getByRole("button", { name: /Zapisz ocen/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać oceny.");
    expect(screen.getByRole("dialog", { name: "Ocena odpowiedzi" })).toBeInTheDocument();
});

it("preselects the reviewer's saved score and explains when both reviewers have agreed", async () => {
    mockReviewerData([submission(0, { review1Score: true, review2Score: true })]);
    const { user } = renderWithRouter(<ReviewerTasksScreen />);

    const card = (await screen.findAllByRole("article"))[0];
    expect(card).toHaveTextContent("Ocena uzgodniona");
    await user.click(screen.getByRole("button", { name: "Zmień ocenę" }));
    expect(screen.getByRole("radio", { name: "Poprawna" })).toBeChecked();
    expect(screen.getByText(/niedostępny po ocenie obu recenzentów/)).toBeInTheDocument();
});
