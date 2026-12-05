import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import SchoolsTable from "../../../src/components/SchoolsTable";
import type { School } from "../../../src/types/models";

const schools: School[] = Array.from({ length: 250 }, (_, index) => ({
    rspo: index + 1,
    name: `Mock School ${String(index + 1).padStart(3, "0")}`,
    nameShort: `MS${index + 1}`,
    state: "Mazowieckie",
    city: `Mock City ${index + 1}`,
    type: "Podstawowa",
    addres: `${index + 1} Testowa`,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
}));

it("finds a school by combined name and locality without navigating wide columns", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    render(<SchoolsTable schools={schools} onRowClick={onRowClick} compact />);
    await user.click(screen.getByRole("button", { name: "Ostatnia strona" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Znajdź szkołę" }), {
        target: { value: "School 249 City" },
    });
    expect(screen.getAllByRole("row")).toHaveLength(2);
    await user.click(screen.getByText("Mock School 249"));
    expect(onRowClick).toHaveBeenCalledWith(schools[248]);
    expect(screen.getByRole("button", { name: "Pierwsza strona" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
    expect(screen.getByRole("searchbox", { name: "Znajdź szkołę" })).toHaveValue("");
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
}, 15_000);

it("filters a large school list from its last page and returns to the matching first page", async () => {
    const user = userEvent.setup();
    render(<SchoolsTable schools={schools} />);
    await user.click(screen.getByRole("button", { name: "Ostatnia strona" }));
    expect(screen.getByText("Mock School 201")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Filtruj: RSPO" }), "249");
    expect(screen.getByText("Mock School 249")).toBeInTheDocument();
    expect(screen.queryByText("Mock School 201")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ostatnia strona" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pierwsza strona" })).toBeDisabled();
});

it("supports keyboard activation and selected state with a large mocked table", () => {
    const onRowClick = vi.fn();
    render(<SchoolsTable schools={schools} onRowClick={onRowClick} selectedRspo={1} />);
    const row = screen.getByText("Mock School 001").closest("tr")!;

    expect(row).toHaveAttribute("aria-selected", "true");
    expect(row).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledWith(schools[0]);
    expect(screen.getAllByRole("row")).toHaveLength(51);
});
