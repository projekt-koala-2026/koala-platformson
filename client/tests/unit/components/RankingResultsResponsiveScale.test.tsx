import { screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import RankingResults from "../../../src/components/RankingResults";
import type { ApiRankingData } from "../../../src/types/models";
import { renderWithRouter } from "../../helpers/renderWithRouter";

const mockRows = (count: number): ApiRankingData[] =>
    Array.from({ length: count }, (_, index) => ({
        id: `row-${index}`,
        rankingId: "ranking-1",
        teamName: `Mock team ${String(index + 1).padStart(3, "0")} ${"very-long-team-name-".repeat(3)}`,
        pointsAchived: count - index,
        pointsMax: 500,
        hasQualifiedToNextEtap: index < 3,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        version: 1,
    }));

const bottomPagination = () =>
    within(screen.getByRole("navigation", { name: "Strony wyników — pod wynikami" }));

it("ukrywa oba paski paginacji, gdy ranking jest pusty", () => {
    renderWithRouter(
        <RankingResults rows={[]} total={0} page={0} onPage={vi.fn()} onPageSize={vi.fn()} />
    );

    expect(screen.getByText("Brak pozycji w rankingu.")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Strony wyników/ })).not.toBeInTheDocument();
});

it("keeps wide ranking columns scrollable and wraps long mocked team names", () => {
    renderWithRouter(
        <RankingResults
            rows={mockRows(20)}
            total={90}
            page={2}
            onPage={vi.fn()}
            onPageSize={vi.fn()}
        />
    );

    const table = screen.getByRole("table");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    const team = within(table).getByText(/Mock team 001/);
    expect(team).toHaveClass("break-words");
    expect(within(table).getByText("41")).toBeInTheDocument();
    expect(screen.getAllByText(/Strona 3 z 5/)).toHaveLength(2);
});

it("supports paging and disabled states with a large mocked result set", async () => {
    const onPage = vi.fn();
    const { user } = renderWithRouter(
        <RankingResults
            rows={mockRows(20)}
            total={500}
            page={4}
            onPage={onPage}
            onPageSize={vi.fn()}
            disabled
        />
    );

    expect(bottomPagination().getByRole("button", { name: "Poprzednia" })).toBeDisabled();
    expect(bottomPagination().getByRole("button", { name: "Następna" })).toBeDisabled();
    await user.click(bottomPagination().getByRole("button", { name: "Następna" }));
    expect(onPage).not.toHaveBeenCalled();
    expect(screen.getByRole("table").querySelectorAll("tbody tr")).toHaveLength(20);
});

it("wyświetla szkołę i miejscowość oraz brak danych w starszych rankingach", () => {
    const rows = mockRows(2);
    rows[0].schoolName = "Szkoła Logiczna";
    rows[0].schoolCity = "Poznań";
    renderWithRouter(
        <RankingResults rows={rows} total={2} page={0} onPage={vi.fn()} onPageSize={vi.fn()} />
    );
    expect(screen.getByRole("columnheader", { name: "Szkoła" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Miejscowość" })).toBeInTheDocument();
    expect(screen.getByText("Szkoła Logiczna")).toBeInTheDocument();
    expect(screen.getByText("Poznań")).toBeInTheDocument();
    const cells = screen.getAllByRole("row")[2].querySelectorAll("td");
    expect(cells[2]).toHaveTextContent("—");
    expect(cells[3]).toHaveTextContent("—");
});
