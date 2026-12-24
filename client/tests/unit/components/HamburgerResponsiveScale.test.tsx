import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Hamburger from "../../../src/components/Hamburger";
import Modal from "../../../src/components/Modal";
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

it("keeps the page locked only while a mobile menu or modal remains open", () => {
    const view = (menu: boolean, modal: boolean) => (
        <>
            {menu && <Hamburger options={[]} />}
            <Modal isOpen={modal} title="Edytuj użytkownika" onClose={vi.fn()}>
                Dane użytkownika
            </Modal>
        </>
    );
    const { rerender } = render(view(true, false));
    fireEvent.click(screen.getByRole("button", { name: "Otwórz nawigację" }));
    expect(document.body).toHaveStyle({ overflow: "hidden" });

    rerender(view(true, true));
    rerender(view(false, true));
    expect(document.body).toHaveStyle({ overflow: "hidden" });

    rerender(view(false, false));
    expect(document.body.style.overflow).toBe("");
});

it("does not restore a stale modal lock when desktop navigation closes", () => {
    const mediaQuery = window.matchMedia("");
    const desktop = vi
        .spyOn(window, "matchMedia")
        .mockReturnValue({ ...mediaQuery, matches: true });
    const view = (menu: boolean, modal: boolean) => (
        <>
            {menu && <Hamburger options={[]} />}
            <Modal isOpen={modal} title="Edytuj użytkownika" onClose={vi.fn()}>
                Dane użytkownika
            </Modal>
        </>
    );
    try {
        const { rerender } = render(view(false, true));
        rerender(view(true, true));
        rerender(view(true, false));
        fireEvent.click(screen.getByRole("button", { name: "Zamknij nawigację" }));
        expect(document.body.style.overflow).toBe("");
    } finally {
        desktop.mockRestore();
    }
});
