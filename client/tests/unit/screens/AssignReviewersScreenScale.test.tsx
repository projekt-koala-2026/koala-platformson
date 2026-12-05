import { screen, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import AssignReviewersScreen from "../../../src/screens/admin/AssignReviewersScreen";
import type { ApiEdition, ApiSubedition, ApiTaskItem, User } from "../../../src/types/models";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

vi.mock("../../../src/components/AdminHeader", () => ({ default: () => null }));
vi.mock("../../../src/components/TaskAssignmentStatus", () => ({
    default: ({
        taskId,
        subeditionId,
        reviewers,
    }: {
        taskId: string;
        subeditionId: string;
        reviewers: User[];
    }) => (
        <p data-testid="assignment-context">
            {taskId}|{subeditionId}|{reviewers.length}
        </p>
    ),
}));

const edition = (id: string, name: string, state: string): ApiEdition => ({
    id,
    name,
    state,
    teamRegisterOpen: "2026-01-01T00:00:00Z",
    teamRegisterClose: "2026-12-31T00:00:00Z",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
});
const activeEdition = edition("edition-1", "Mock active edition", "ACTIVE");
const closedEdition = edition("edition-2", "Mock closed edition", "CLOSED");
const series = (
    id: string,
    editionId: string,
    name: string,
    close: string,
    state: "ACTIVE" | "INACTIVE" | "CLOSED" = "ACTIVE"
): ApiSubedition => ({
    id,
    editionId,
    name,
    state,
    answerOpen: "2026-01-01T00:00:00Z",
    answerClose: close,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
});
const reviewer: User = {
    id: "reviewer-1",
    email: "reviewer@example.org",
    nameFirst: "Mock",
    nameLast: "Reviewer",
    roles: ["ORGANIZATION_REVIEWER"],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
};
const task = (id: string, seriesId: string, name: string): ApiTaskItem => ({
    id,
    etap1SeriesId: seriesId,
    name,
    isPrimarySchoolTask: true,
    isSecondarySchoolTask: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    version: 1,
    taskPartDtos: [],
});
const past = new Date(Date.now() - 60_000).toISOString();
const future = new Date(Date.now() + 60_000).toISOString();

const setup = (
    options: {
        editions?: ApiEdition[];
        reviewers?: User[] | null;
        seriesByEdition?: Record<string, ApiSubedition[]>;
        tasksBySeries?: Record<string, ApiTaskItem[]>;
        failTasks?: string[];
    } = {}
) => {
    const editions = options.editions ?? [activeEdition];
    const seriesByEdition = options.seriesByEdition ?? {
        [activeEdition.id]: [series("series-1", activeEdition.id, "Mock eligible series", past)],
    };
    const tasksBySeries = options.tasksBySeries ?? {
        "series-1": [task("task-1", "series-1", "Mock task 1")],
    };
    server.use(
        http.get(`${apiUrl}${apiEndpoints.editions}`, () => HttpResponse.json({ data: editions })),
        http.get(`${apiUrl}${apiEndpoints.users}`, ({ request }) => {
            expect(new URL(request.url).searchParams.getAll("UserRoles")).toContain(
                "ORGANIZATION_REVIEWER"
            );
            return options.reviewers === null
                ? new HttpResponse(null, { status: 500 })
                : HttpResponse.json({ data: options.reviewers ?? [reviewer] });
        }),
        ...editions.map((item) =>
            http.get(`${apiUrl}${apiEndpoints.subeditions(item.id)}`, () =>
                HttpResponse.json({ data: seriesByEdition[item.id] ?? [] })
            )
        ),
        ...Object.entries(seriesByEdition).flatMap(([editionId, items]) =>
            items.map((item) =>
                http.get(`${apiUrl}${apiEndpoints.competitionTasks(editionId, item.id)}`, () =>
                    options.failTasks?.includes(item.id)
                        ? new HttpResponse(null, { status: 500 })
                        : HttpResponse.json({ data: tasksBySeries[item.id] ?? [] })
                )
            )
        )
    );
    return renderWithRouter(<AssignReviewersScreen />);
};

it("loads the active edition, eligible series, task and reviewer list", async () => {
    setup();

    expect(await screen.findByTestId("assignment-context")).toHaveTextContent("task-1|series-1|1");
    expect(screen.getByRole("button", { name: "Edycja" })).toHaveTextContent("Mock active edition");
    expect(screen.getByRole("button", { name: "Seria I etapu" })).toHaveTextContent(
        "Mock eligible series"
    );
    expect(screen.getByRole("button", { name: "Zadanie" })).toHaveTextContent("Mock task 1");
});

it("excludes future-deadline and closed mock series from reviewer assignment", async () => {
    const eligible = series("eligible", activeEdition.id, "Eligible past deadline", past);
    const futureSeries = series("future", activeEdition.id, "Still accepting answers", future);
    const closedSeries = series("closed", activeEdition.id, "Already closed", past, "CLOSED");
    const { user } = setup({
        seriesByEdition: { [activeEdition.id]: [eligible, futureSeries, closedSeries] },
        tasksBySeries: { eligible: [task("task-eligible", "eligible", "Eligible task")] },
    });

    await screen.findByTestId("assignment-context");
    await user.click(screen.getByRole("button", { name: "Seria I etapu" }));
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Eligible past deadline");
});

it("renders an empty-state message when no mock series is eligible", async () => {
    setup({
        seriesByEdition: {
            [activeEdition.id]: [series("future", activeEdition.id, "Future series", future)],
        },
    });

    expect(await screen.findByText(/Brak aktywnych serii po terminie/)).toBeInTheDocument();
    expect(screen.getByText("Brak zadań")).toBeInTheDocument();
    expect(screen.queryByTestId("assignment-context")).not.toBeInTheDocument();
});

it("keeps a large mocked task catalog in the listbox and updates the selected task", async () => {
    const tasks = Array.from({ length: 42 }, (_, index) =>
        task(`task-${index}`, "series-1", `Mock task ${String(index + 1).padStart(2, "0")}`)
    );
    const { user } = setup({ tasksBySeries: { "series-1": tasks } });

    await screen.findByTestId("assignment-context");
    await user.click(screen.getByRole("button", { name: "Zadanie" }));
    const listbox = screen.getByRole("listbox", { name: "Zadanie" });
    expect(listbox).toHaveClass("max-h-52", "overflow-auto");
    expect(within(listbox).getAllByRole("option")).toHaveLength(42);
    await user.click(within(listbox).getByRole("option", { name: "Mock task 42" }));

    expect(screen.getByTestId("assignment-context")).toHaveTextContent("task-41|series-1|1");
});

it("loads the selected series and task catalog after switching editions", async () => {
    const otherSeries = series("series-2", closedEdition.id, "Second edition series", past);
    const { user } = setup({
        editions: [activeEdition, closedEdition],
        seriesByEdition: {
            [activeEdition.id]: [series("series-1", activeEdition.id, "First series", past)],
            [closedEdition.id]: [otherSeries],
        },
        tasksBySeries: {
            "series-1": [task("task-1", "series-1", "First task")],
            "series-2": [task("task-2", "series-2", "Second task")],
        },
    });

    await screen.findByTestId("assignment-context");
    await user.click(screen.getByRole("button", { name: "Edycja" }));
    await user.click(screen.getByRole("option", { name: "Mock closed edition" }));

    expect(await screen.findByTestId("assignment-context")).toHaveTextContent("task-2|series-2|1");
    expect(screen.getByRole("button", { name: "Seria I etapu" })).toHaveTextContent(
        "Second edition series"
    );
});

it("shows a loading error when reviewer account data cannot be retrieved", async () => {
    setup({ reviewers: null });

    expect(await screen.findByRole("alert")).toHaveTextContent(
        /Nie udało się pobrać edycji lub recenzent/
    );
    expect(screen.queryByTestId("assignment-context")).not.toBeInTheDocument();
});

it("shows a task-loading error when an eligible series task request fails", async () => {
    setup({ failTasks: ["series-1"] });

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie udało się pobrać zada/);
    expect(screen.queryByTestId("assignment-context")).not.toBeInTheDocument();
});
