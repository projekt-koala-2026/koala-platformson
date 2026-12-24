import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import TaskAssignmentStatus from "../../../src/components/TaskAssignmentStatus";
import type { User } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const reviewers: User[] = ["r1", "r2", "r3"].map((id, index) => ({
    id,
    email: `${id}@example.org`,
    nameFirst: `Reviewer${index + 1}`,
    nameLast: "Mock",
    roles: ["ORGANIZATION_REVIEWER"],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
}));

const progressUrl = `${apiUrl}${apiEndpoints.taskReviewProgress("task-1")}`;
const baseProgress = {
    totalSubmissions: 12,
    unassigned: 0,
    incomplete: 0,
    pairs: [],
};

const mockProgress = (progress: unknown) => {
    server.use(http.get(progressUrl, () => HttpResponse.json({ data: progress })));
};

it("merges reversed mock review pairs and keeps reviewer actions wrapped", async () => {
    mockProgress({
        ...baseProgress,
        pairs: [
            {
                reviewer1Id: "r1",
                reviewer2Id: "r2",
                total: 7,
                reviewer1Reviewed: 5,
                reviewer2Reviewed: 4,
                pendingSubmissions: 3,
            },
            {
                reviewer1Id: "r2",
                reviewer2Id: "r1",
                total: 5,
                reviewer1Reviewed: 3,
                reviewer2Reviewed: 2,
                pendingSubmissions: 2,
            },
        ],
    });
    const { container } = renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    expect(await screen.findByText("Odpowiedzi w tym zestawie: 12")).toBeInTheDocument();
    expect(screen.getAllByText(/Reviewer1 Mock/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Reviewer2 Mock/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Zmie/ })).toHaveLength(2);
    expect(container.querySelector(".flex.flex-wrap.gap-3")).toBeInTheDocument();
});

it("keeps all reviewer pairs visible and allows replacement in a large task", async () => {
    const pairs = Array.from({ length: 18 }, (_, index) => ({
        reviewer1Id: `reviewer-${index * 2}`,
        reviewer2Id: `reviewer-${index * 2 + 1}`,
        total: 10,
        reviewer1Reviewed: 2,
        reviewer2Reviewed: 2,
        pendingSubmissions: 1,
    }));
    mockProgress({ ...baseProgress, totalSubmissions: 180, pairs });
    renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={[]} />
    );

    expect(await screen.findAllByText("Para recenzentów")).toHaveLength(pairs.length);
    expect(screen.getAllByRole("button", { name: /Zmień:/ })).toHaveLength(pairs.length * 2);
    expect(screen.getByText(/Odpowiedzi: 180/)).toBeInTheDocument();
});

it("explains why assignment cannot start when a mock review is incomplete", async () => {
    mockProgress({ ...baseProgress, unassigned: 3, incomplete: 1 });
    renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/Niepe/);
    expect(screen.queryByRole("button", { name: "Przydziel parę" })).not.toBeInTheDocument();
});

it("assigns two distinct reviewers to mocked unassigned submissions", async () => {
    let payload: unknown;
    mockProgress({ ...baseProgress, unassigned: 4 });
    server.use(
        http.put(
            `${apiUrl}${apiEndpoints.assignReviewers("series-1", "task-1")}`,
            async ({ request }) => {
                payload = await request.json();
                return HttpResponse.json({ data: null });
            }
        )
    );
    const { user } = renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    await user.click(await screen.findByRole("button", { name: "Przydziel parę" }));
    await user.click(screen.getByRole("button", { name: "Recenzent 1" }));
    await user.click(screen.getByRole("option", { name: /Reviewer1 Mock/ }));
    await user.click(screen.getByRole("button", { name: "Recenzent 2" }));
    await user.click(screen.getByRole("option", { name: /Reviewer2 Mock/ }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(payload).toEqual({ reviewer1Id: "r1", reviewer2Id: "r2" }));
    expect(await screen.findByText(/Przydzielono par/)).toBeInTheDocument();
});

it("keeps assignment disabled when fewer than two reviewers are available", async () => {
    mockProgress({ ...baseProgress, unassigned: 4 });
    renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={[reviewers[0]]} />
    );

    expect(await screen.findByRole("button", { name: "Przydziel parę" })).toBeDisabled();
    expect(screen.getByText(/co najmniej dwa konta recenzentów/)).toBeInTheDocument();
});

it("explains when a task has no submissions to assign", async () => {
    mockProgress({ totalSubmissions: 0, unassigned: 0, incomplete: 0, pairs: [] });
    renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    expect(await screen.findByText(/Brak odpowiedzi dla tego zadania/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Przydziel parę" })).not.toBeInTheDocument();
});

it("replaces a reviewer after all submissions have been graded", async () => {
    let payload: unknown;
    mockProgress({
        ...baseProgress,
        pairs: [
            {
                reviewer1Id: "r1",
                reviewer2Id: "r2",
                total: 14,
                reviewer1Reviewed: 14,
                reviewer2Reviewed: 14,
                pendingSubmissions: 0,
            },
        ],
    });
    server.use(
        http.put(
            `${apiUrl}${apiEndpoints.updateAssignedReviewer("series-1", "task-1")}`,
            async ({ request }) => {
                payload = await request.json();
                return HttpResponse.json({ data: null });
            }
        )
    );
    const { user } = renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    await user.click(await screen.findByRole("button", { name: "Zmień: Reviewer1 Mock" }));
    expect(screen.getByText("Odpowiedzi do przejęcia: 14.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Nowy recenzent" }));
    expect(screen.queryByRole("option", { name: /Reviewer2 Mock/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /Reviewer3 Mock/ }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(payload).toEqual({ oldReviewer: "r1", newReviewer: "r3" }));
});

it("keeps unavailable reviewers visible and replaceable", async () => {
    mockProgress({
        ...baseProgress,
        pairs: [
            {
                reviewer1Id: "removed-reviewer",
                reviewer2Id: "r1",
                total: 2,
                reviewer1Reviewed: 1,
                reviewer2Reviewed: 2,
                pendingSubmissions: 0,
            },
        ],
    });
    renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    expect(
        await screen.findByRole("button", {
            name: "Zmień: Niedostępny recenzent (removed-reviewer)",
        })
    ).toBeInTheDocument();
});

it("aggregates many mocked progress chunks into one responsive reviewer pair", async () => {
    const pairs = Array.from({ length: 120 }, () => ({
        reviewer1Id: "r1",
        reviewer2Id: "r2",
        total: 1,
        reviewer1Reviewed: 1,
        reviewer2Reviewed: 0,
        pendingSubmissions: 1,
    }));
    mockProgress({ ...baseProgress, totalSubmissions: 120, pairs });
    renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    expect(await screen.findByText("Odpowiedzi w tym zestawie: 120")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Zmie/ })).toHaveLength(2);
});

it("keeps the assignment dialog open and shows a retry error after the API rejects a pair", async () => {
    mockProgress({ ...baseProgress, unassigned: 4 });
    server.use(
        http.put(
            `${apiUrl}${apiEndpoints.assignReviewers("series-1", "task-1")}`,
            () => new HttpResponse(null, { status: 409 })
        )
    );
    const { user } = renderWithRouter(
        <TaskAssignmentStatus taskId="task-1" subeditionId="series-1" reviewers={reviewers} />
    );

    await user.click(await screen.findByRole("button", { name: "Przydziel parę" }));
    await user.click(screen.getByRole("button", { name: "Recenzent 1" }));
    await user.click(screen.getByRole("option", { name: /Reviewer1 Mock/ }));
    await user.click(screen.getByRole("button", { name: "Recenzent 2" }));
    await user.click(screen.getByRole("option", { name: /Reviewer2 Mock/ }));
    await user.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie udało się zapisać przydziału/);
    expect(screen.getByRole("dialog", { name: "Przydziel parę recenzentów" })).toBeInTheDocument();
});
