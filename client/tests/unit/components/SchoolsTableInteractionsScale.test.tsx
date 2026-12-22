import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import Modal from "../../../src/components/Modal";
import SchoolsTable from "../../../src/components/SchoolsTable";
import type { School } from "../../../src/types/models";

const schools: School[] = Array.from({ length: 250 }, (_, index) => ({
    rspo: index + 1,
    name: `Mock School ${String(index + 1).padStart(3, "0")}`,
    nameShort: `MS${index + 1}`,
    state: "Mazowieckie",
    city: `Mock City ${index + 1}`,
    type: "Podstawowa",
    tier: "TIER_1",
    addres: `${index + 1} Testowa`,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
}));

const bottomPagination = () =>
    within(screen.getByRole("navigation", { name: "Strony szkół — pod wynikami" }));

it("wyświetla i filtruje kategorie szkół według tier z API", async () => {
    const user = userEvent.setup();
    render(
        <SchoolsTable
            schools={[
                { ...schools[0], type: "Szkoła muzyczna" },
                { ...schools[1], type: "Technikum", tier: "TIER_2" },
                { ...schools[2], type: "Liceum", tier: "TIER_2" },
            ]}
        />
    );

    await user.click(screen.getByRole("button", { name: "Filtry szkół" }));
    const dialog = within(screen.getByRole("dialog", { name: "Filtry szkół" }));
    await user.click(dialog.getByRole("button", { name: "Kategoria szkoły" }));
    await user.click(dialog.getByRole("option", { name: "Szkoły ponadpodstawowe" }));
    await user.click(dialog.getByRole("button", { name: "Zastosuj filtry" }));

    expect(screen.queryByText(schools[0].name)).not.toBeInTheDocument();
    expect(screen.getByText(schools[1].name)).toBeInTheDocument();
    expect(screen.getByText(schools[2].name)).toBeInTheDocument();
    expect(screen.getAllByRole("cell", { name: /Szkoły ponadpodstawowe/ })).toHaveLength(2);
});

it("zamyka filtry po przejściu do szerokiego układu i zachowuje ostatni zastosowany filtr", async () => {
    const OriginalResizeObserver = ResizeObserver;
    let resize: (() => void) | undefined;
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(callback: () => void) {
                resize = callback;
            }
            observe() {}
            disconnect() {}
        }
    );
    try {
        const user = userEvent.setup();
        render(<SchoolsTable schools={schools} />);
        const desktop = screen.getByRole("searchbox", { name: "Filtruj: RSPO" });
        fireEvent.change(desktop, { target: { value: "249" } });
        const button = screen.getByRole("button", { name: "Filtry szkół" });
        await user.click(button);
        const dialog = within(screen.getByRole("dialog", { name: "Filtry szkół" }));
        fireEvent.change(dialog.getByRole("searchbox", { name: "RSPO" }), {
            target: { value: "111" },
        });
        act(() => {
            button.style.display = "none";
            resize?.();
        });
        expect(screen.queryByRole("dialog", { name: "Filtry szkół" })).not.toBeInTheDocument();
        expect(desktop).toHaveValue("249");
        expect(screen.getByText("Mock School 249")).toBeInTheDocument();
    } finally {
        vi.stubGlobal("ResizeObserver", OriginalResizeObserver);
    }
});

it("Escape zamyka filtr w modalu wyboru szkoły i przywraca fokus", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
        <Modal isOpen title="Utwórz drużynę" onClose={onClose}>
            <SchoolsTable schools={schools} compact />
        </Modal>
    );
    const trigger = screen.getByRole("button", { name: "Filtry szkół" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Filtry szkół" });
    expect(screen.getByRole("dialog", { name: "Utwórz drużynę" })).not.toContainElement(dialog);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Filtry szkół" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
});

it("applies mobile filters together, then clears them from the filter panel", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    render(<SchoolsTable schools={schools} onRowClick={onRowClick} compact />);
    await user.click(bottomPagination().getByRole("button", { name: "Ostatnia strona" }));
    const filterButton = screen.getByRole("button", { name: "Filtry szkół" });
    await user.click(filterButton);
    const panel = within(screen.getByRole("dialog", { name: "Filtry szkół" }));
    await user.type(panel.getByRole("searchbox", { name: "Pełna nazwa szkoły" }), "School 249");
    await user.type(panel.getByRole("searchbox", { name: "Miejscowość" }), "City 249");
    expect(screen.getByText("Mock School 241")).toBeInTheDocument();
    await user.click(panel.getByRole("button", { name: "Zastosuj filtry" }));
    expect(filterButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("row")).toHaveLength(2);
    await user.click(screen.getByText("Mock School 249"));
    expect(onRowClick).toHaveBeenCalledWith(schools[248]);
    expect(bottomPagination().getByRole("button", { name: "Pierwsza strona" })).toBeDisabled();
    await user.click(filterButton);
    const reopenedPanel = within(screen.getByRole("dialog", { name: "Filtry szkół" }));
    expect(reopenedPanel.getByRole("searchbox", { name: "Miejscowość" })).toHaveValue("City 249");
    await user.click(reopenedPanel.getByRole("button", { name: "Wyczyść filtry" }));
    expect(screen.getByRole("searchbox", { name: "Filtruj: Pełna nazwa szkoły" })).toHaveValue("");
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
}, 15_000);

it("synchronizes both page-size selectors and preserves school filters when resetting the page", async () => {
    const user = userEvent.setup();
    render(<SchoolsTable schools={schools} />);
    const top = () =>
        within(screen.getByRole("navigation", { name: "Strony szkół — nad wynikami" }));
    expect(screen.getAllByRole("row")).toHaveLength(11);
    await user.type(
        screen.getByRole("searchbox", { name: "Filtruj: Pełna nazwa szkoły" }),
        "School"
    );
    await user.click(bottomPagination().getByRole("button", { name: "Ostatnia strona" }));
    expect(screen.getByText("Mock School 241")).toBeInTheDocument();
    await user.click(top().getByRole("button", { name: "Na stronie" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent?.trim())).toEqual([
        "10",
        "20",
        "30",
    ]);
    await user.click(screen.getByRole("option", { name: "20" }));
    expect(screen.getAllByRole("row")).toHaveLength(21);
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Filtruj: Pełna nazwa szkoły" })).toHaveValue(
        "School"
    );
    expect(bottomPagination().getByRole("button", { name: "Na stronie" })).toHaveTextContent("20");
    await user.click(bottomPagination().getByRole("button", { name: "Na stronie" }));
    expect(screen.getByRole("listbox")).toHaveClass("bottom-full");
    await user.click(screen.getByRole("option", { name: "30" }));
    expect(screen.getAllByRole("row")).toHaveLength(31);
    expect(top().getByRole("button", { name: "Na stronie" })).toHaveTextContent("30");
});

it("filters a large school list from its last page and returns to the matching first page", async () => {
    const user = userEvent.setup();
    render(<SchoolsTable schools={schools} />);
    await user.click(bottomPagination().getByRole("button", { name: "Ostatnia strona" }));
    expect(screen.getByText("Mock School 241")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Filtruj: RSPO" }), "249");
    expect(screen.getByText("Mock School 249")).toBeInTheDocument();
    expect(screen.queryByText("Mock School 241")).not.toBeInTheDocument();
    expect(bottomPagination().getByRole("button", { name: "Ostatnia strona" })).toBeDisabled();
    expect(bottomPagination().getByRole("button", { name: "Pierwsza strona" })).toBeDisabled();
});

it("supports keyboard activation and selected state with a large mocked table", () => {
    const onRowClick = vi.fn();
    render(<SchoolsTable schools={schools} onRowClick={onRowClick} selectedRspo={1} />);
    const row = screen.getByText("Mock School 001").closest("tr")!;

    expect(row).toHaveAttribute("aria-selected", "true");
    expect(row).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledWith(schools[0]);
    expect(screen.getAllByRole("row")).toHaveLength(11);
});

it("applies numeric arrows immediately but waits for confirmation when typing a page", async () => {
    const user = userEvent.setup();
    render(<SchoolsTable schools={schools} />);
    await user.click(bottomPagination().getByRole("button", { name: "Numer strony — zwiększ" }));
    expect(screen.getByText("Mock School 011")).toBeInTheDocument();
    await user.click(bottomPagination().getByRole("button", { name: "Numer strony — zmniejsz" }));
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();

    fireEvent.keyDown(bottomPagination().getByRole("spinbutton"), { key: "ArrowUp" });
    expect(screen.getByText("Mock School 011")).toBeInTheDocument();
    fireEvent.keyDown(bottomPagination().getByRole("spinbutton"), { key: "ArrowDown" });
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
    fireEvent.change(bottomPagination().getByRole("spinbutton"), { target: { value: "12" } });
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
    fireEvent.keyDown(bottomPagination().getByRole("spinbutton"), { key: "Enter" });
    expect(screen.getByText("Mock School 111")).toBeInTheDocument();

    await user.click(bottomPagination().getByRole("button", { name: "Ostatnia strona" }));
    expect(screen.getByText("Mock School 241")).toBeInTheDocument();
    await user.click(bottomPagination().getByRole("button", { name: "Pierwsza strona" }));
    expect(screen.getByText("Mock School 001")).toBeInTheDocument();
    await user.click(bottomPagination().getByRole("button", { name: "Numer strony — zmniejsz" }));
    expect(bottomPagination().getByRole("spinbutton")).toHaveValue(1);
});

it("shows filtered ranges and scrolls the top pager only after navigation", async () => {
    const user = userEvent.setup();
    render(<SchoolsTable schools={schools} />);
    const top = screen.getByRole("navigation", { name: "Strony szkół — nad wynikami" });
    const scroll = vi.fn();
    top.scrollIntoView = scroll;
    expect(scroll).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Wyniki: 1–10 z 250/)).toHaveLength(2);
    await user.click(bottomPagination().getByRole("button", { name: "Ostatnia strona" }));
    expect(screen.getAllByText(/Wyniki: 241–250 z 250/)).toHaveLength(2);
    await waitFor(() =>
        expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "instant" })
    );
    await user.type(screen.getByRole("searchbox", { name: "Filtruj: RSPO" }), "249");
    expect(screen.getAllByText(/Wyniki: 1–1 z 1/)).toHaveLength(2);
    await user.clear(screen.getByRole("searchbox", { name: "Filtruj: RSPO" }));
    await user.type(screen.getByRole("searchbox", { name: "Filtruj: RSPO" }), "99999");
    expect(screen.getByText(/Brak szkół spełniających kryteria/)).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Strony szkół/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
    expect(screen.getAllByRole("navigation", { name: /Strony szkół/ })).toHaveLength(2);
});
