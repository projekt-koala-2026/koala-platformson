import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Hamburger from "../../../src/components/Hamburger";
import { renderWithRouter } from "../../helpers/renderWithRouter";

it("keeps a long navigation list scrollable and bounded to a narrow viewport", async () => {
    const lastAction = vi.fn();
    const options = Array.from({ length: 90 }, (_, index) => ({
        label: `Mock navigation ${index + 1}`,
        onClick: index === 89 ? lastAction : vi.fn(),
    }));
    const { user } = renderWithRouter(<Hamburger options={options} />);

    await user.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    const dialog = screen.getByRole("dialog", { name: "Nawigacja" });
    const nav = screen.getByRole("navigation", { name: "Nawigacja" });
    expect(dialog).toHaveClass("h-dvh", "w-[min(16rem,85vw)]");
    expect(nav).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
    expect(screen.getAllByRole("button", { name: /^Mock navigation/ })).toHaveLength(90);

    await user.click(screen.getByRole("button", { name: "Mock navigation 90" }));
    expect(lastAction).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
