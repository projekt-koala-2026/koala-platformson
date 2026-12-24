import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import SelectListbox from "../../../src/components/SelectListbox";
import { renderWithRouter } from "../../helpers/renderWithRouter";

it("poszerza listę i przesuwa ją w lewo przy krawędzi przewijanej sekcji", async () => {
    const { user } = renderWithRouter(
        <div data-testid="boundary" style={{ overflowX: "hidden" }}>
            <span id="category-label">Kategoria szkoły</span>
            <SelectListbox
                value=""
                options={[
                    { value: "", label: "Wszystkie szkoły" },
                    { value: "TIER_2", label: "Szkoły ponadpodstawowe" },
                ]}
                onChange={vi.fn()}
                ariaLabelledBy="category-label"
            />
        </div>
    );
    const trigger = screen.getByRole("button", { name: "Kategoria szkoły" });
    const boundary = screen.getByTestId("boundary");
    const viewport = vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(800);
    const boundaryWidth = vi.spyOn(boundary, "clientWidth", "get").mockReturnValue(240);
    const bounds = vi
        .spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: HTMLElement) {
            if (this === boundary) return new DOMRect(100, 0, 240, 300);
            if (this === trigger.parentElement) return new DOMRect(240, 0, 100, 44);
            if (this.getAttribute("role") === "listbox") return new DOMRect(240, 50, 200, 80);
            return new DOMRect();
        });

    try {
        await user.click(trigger);
        expect(screen.getByRole("listbox")).toHaveStyle({
            minWidth: "100px",
            maxWidth: "240px",
            left: "-100px",
        });
    } finally {
        bounds.mockRestore();
        boundaryWidth.mockRestore();
        viewport.mockRestore();
    }
});

it("keeps a long option list bounded and supports keyboard navigation to its end", async () => {
    const options = Array.from({ length: 240 }, (_, index) => ({
        value: `edition-${index}`,
        label: `Mock edition ${String(index + 1).padStart(3, "0")}`,
    }));
    const onChange = vi.fn();
    const { user } = renderWithRouter(
        <>
            <span id="edition-label">Mock editions</span>
            <SelectListbox
                value="edition-0"
                options={options}
                onChange={onChange}
                ariaLabelledBy="edition-label"
            />
        </>
    );

    await user.click(screen.getByRole("button", { name: "Mock editions" }));
    const listbox = screen.getByRole("listbox");
    expect(listbox).toHaveClass("max-h-52", "overflow-auto");
    expect(screen.getAllByRole("option")).toHaveLength(240);
    screen.getByRole("option", { name: "Mock edition 001" }).focus();
    await user.keyboard("{End}");
    expect(screen.getByRole("option", { name: "Mock edition 240" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenCalledWith("edition-239");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mock editions" })).toHaveFocus();
});

it("wraps keyboard navigation from the first option to the last option", async () => {
    const options = Array.from({ length: 100 }, (_, index) => ({
        value: `item-${index}`,
        label: `Mock item ${index + 1}`,
    }));
    const { user } = renderWithRouter(
        <>
            <span id="items-label">Mock items</span>
            <SelectListbox
                value="item-0"
                options={options}
                onChange={vi.fn()}
                ariaLabelledBy="items-label"
            />
        </>
    );
    await user.click(screen.getByRole("button", { name: "Mock items" }));
    screen.getByRole("option", { name: "Mock item 1" }).focus();
    await user.keyboard("{ArrowUp}");

    expect(screen.getByRole("option", { name: "Mock item 100" })).toHaveFocus();
});
