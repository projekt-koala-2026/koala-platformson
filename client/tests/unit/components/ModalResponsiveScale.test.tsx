import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import Modal from "../../../src/components/Modal";
import { renderWithRouter } from "../../helpers/renderWithRouter";

it("keeps very long modal content in a bounded scroll area with a wrapping title", () => {
    const title = `Mock title ${"long localized heading ".repeat(12)}`;
    const { container } = renderWithRouter(
        <Modal isOpen title={title} onClose={() => undefined} maxWidth="xl">
            {Array.from({ length: 120 }, (_, index) => (
                <p key={index}>Mock modal row {index + 1}</p>
            ))}
        </Modal>
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName(title.trim());
    const scrollArea = dialog.querySelector(".overflow-y-auto")!;
    expect(dialog).toHaveClass("max-h-full", "min-w-0", "max-w-5xl");
    expect(dialog.querySelector("h2")).toHaveClass("break-words");
    expect(scrollArea.querySelectorAll("p")).toHaveLength(120);
    expect(screen.getByText("Mock modal row 120")).toBeInTheDocument();
    expect(container).not.toContainElement(dialog);
});

it("restores a pre-existing body overflow value after closing the modal", async () => {
    const user = userEvent.setup();
    const Harness = () => {
        const [isOpen, setIsOpen] = useState(true);
        return (
            <Modal
                isOpen={isOpen}
                title="Mock settings"
                onClose={() => setIsOpen(false)}
                maxWidth="md"
            >
                <p>Mock settings content</p>
            </Modal>
        );
    };
    document.body.style.overflow = "clip";
    renderWithRouter(<Harness />);

    expect(document.body).toHaveStyle({ overflow: "hidden" });
    await user.click(screen.getByRole("button", { name: "Zamknij" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("clip");
    document.body.style.overflow = "";
});
