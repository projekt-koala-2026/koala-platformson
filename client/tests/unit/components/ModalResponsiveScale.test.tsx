import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useId, useState } from "react";
import { expect, it, vi } from "vitest";
import Button from "../../../src/components/Button";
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

it("keeps footer actions outside the scroll area while preserving validation and submission", async () => {
    const submit = vi.fn();
    const Harness = () => {
        const formId = useId();
        const [busy, setBusy] = useState(false);
        return (
            <Modal
                isOpen
                title="Formularz"
                onClose={() => undefined}
                footer={<Button text="Zapisz" type="submit" form={formId} disabled={busy} />}
            >
                <form
                    id={formId}
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit(new FormData(event.currentTarget).get("name"));
                        setBusy(true);
                    }}
                >
                    <label>
                        Nazwa
                        <input name="name" required />
                    </label>
                    {Array.from({ length: 120 }, (_, index) => (
                        <p key={index}>Wiersz {index}</p>
                    ))}
                </form>
            </Modal>
        );
    };
    const { user } = renderWithRouter(<Harness />);
    const dialog = screen.getByRole("dialog");
    const save = screen.getByRole("button", { name: "Zapisz" });
    const scrollArea = dialog.querySelector(".overflow-y-auto");
    const footer = dialog.querySelector("footer");
    expect(footer).toContainElement(save);
    expect(scrollArea).not.toContainElement(save);
    expect((save as HTMLButtonElement).form).toBe(dialog.querySelector("form"));
    await user.click(save);
    expect(submit).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: "Nazwa" }), "Próba{Enter}");
    expect(submit).toHaveBeenCalledExactlyOnceWith("Próba");
    expect(save).toBeDisabled();
    await user.click(save);
    expect(submit).toHaveBeenCalledTimes(1);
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
