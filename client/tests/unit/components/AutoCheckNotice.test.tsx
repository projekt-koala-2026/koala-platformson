import { screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";
import AutoCheckNotice from "../../../src/components/AutoCheckNotice";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { apiUrl } from "../../../src/utils/apiFetcher";
import { renderWithRouter } from "../../helpers/renderWithRouter";
import { server } from "../../mocks/server";

const taskId = "task-autocheck";
const progressUrl = `${apiUrl}${apiEndpoints.autoCheckProgress(taskId)}`;
const checkUrl = `${apiUrl}${apiEndpoints.autoCheck(taskId)}`;
const progress = (
    overrides: Partial<{
        total: number;
        readyToCheck: number;
        missingKey: number;
        alreadyReviewedWithoutResult: number;
    }> = {}
) => ({
    total: 0,
    readyToCheck: 0,
    missingKey: 0,
    alreadyReviewedWithoutResult: 0,
    ...overrides,
});

it("hides the notice after loading when no mocked submission needs attention", async () => {
    const loaded = vi.fn();
    server.use(
        http.get(progressUrl, () => {
            loaded();
            return HttpResponse.json({ data: progress() });
        })
    );
    renderWithRouter(<AutoCheckNotice id={taskId} name="Mock task" />);

    await waitFor(() => expect(loaded).toHaveBeenCalledOnce());
    expect(
        screen.queryByRole("region", { name: "Sprawdzarka: Mock task" })
    ).not.toBeInTheDocument();
});

it("shows the ready count and allows checking mocked submissions", async () => {
    server.use(
        http.get(progressUrl, () =>
            HttpResponse.json({ data: progress({ total: 80, readyToCheck: 31 }) })
        )
    );
    renderWithRouter(<AutoCheckNotice id={taskId} name="Mock task" />);

    expect(await screen.findByText(/31 z 80/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Uruchom sprawdzarkę" })).toBeEnabled();
});

it("reports missing answer keys without offering an automatic run", async () => {
    server.use(
        http.get(progressUrl, () =>
            HttpResponse.json({ data: progress({ total: 24, missingKey: 9 }) })
        )
    );
    renderWithRouter(<AutoCheckNotice id={taskId} name="Mock task" />);

    expect(await screen.findByRole("region", { name: "Sprawdzarka: Mock task" })).toHaveTextContent(
        /9.*Dodaj klucze w zadaniach/
    );
    expect(screen.queryByRole("button", { name: "Uruchom sprawdzarkę" })).not.toBeInTheDocument();
});

it("separates submissions already under review from those that can be checked", async () => {
    server.use(
        http.get(progressUrl, () =>
            HttpResponse.json({ data: progress({ total: 45, alreadyReviewedWithoutResult: 12 }) })
        )
    );
    renderWithRouter(<AutoCheckNotice id={taskId} name="Mock task" />);

    expect(await screen.findByText(/12/)).toBeInTheDocument();
    expect(screen.getByText(/Sprawdzarka ich nie przeliczy/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Uruchom sprawdzarkę" })).not.toBeInTheDocument();
});

it("shows a completion message and refreshes the progress after a successful run", async () => {
    let progressRequests = 0;
    let checkRequests = 0;
    server.use(
        http.get(progressUrl, () => {
            progressRequests += 1;
            return HttpResponse.json({ data: progress({ total: 4, readyToCheck: 4 }) });
        }),
        http.put(checkUrl, () => {
            checkRequests += 1;
            return HttpResponse.json({ data: null });
        })
    );
    const { user } = renderWithRouter(<AutoCheckNotice id={taskId} name="Mock task" />);

    await user.click(await screen.findByRole("button", { name: "Uruchom sprawdzarkę" }));

    expect(await screen.findByText(/Uruchomiono sprawdzanie/)).toBeInTheDocument();
    await waitFor(() => expect(progressRequests).toBeGreaterThanOrEqual(2));
    expect(checkRequests).toBe(1);
});

it("keeps the run available and displays an error when the mock check request fails", async () => {
    server.use(
        http.get(progressUrl, () =>
            HttpResponse.json({ data: progress({ total: 3, readyToCheck: 2 }) })
        ),
        http.put(checkUrl, () => new HttpResponse(null, { status: 500 }))
    );
    const { user } = renderWithRouter(<AutoCheckNotice id={taskId} name="Mock task" />);

    await user.click(await screen.findByRole("button", { name: "Uruchom sprawdzarkę" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nie udało się uruchomić/);
    expect(screen.getByRole("button", { name: "Uruchom sprawdzarkę" })).toBeEnabled();
});
