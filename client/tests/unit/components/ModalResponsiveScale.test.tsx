import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useId, useState } from "react";
import { expect, it, vi } from "vitest";
import Button from "../../../src/components/Button";
import Modal from "../../../src/components/Modal";
import NumberInput from "../../../src/components/NumberInput";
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

it("marks only invalid fields after submission, reports their labels and clears corrected errors", async () => {
    const submit = vi.fn((event) => event.preventDefault());
    const { user } = renderWithRouter(
        <form onSubmit={submit}>
            <label>
                Nazwa
                <input data-validation="entity-name" defaultValue="Firma 🐼" required />
                <span className="text-xs">Podpowiedź nie jest nazwą pola</span>
            </label>
            <label>
                E-mail
                <input type="email" required />
            </label>
            <button type="submit">Zapisz formularz</button>
        </form>
    );
    const name = screen.getByRole("textbox", { name: /Nazwa/ });
    const email = screen.getByRole("textbox", { name: "E-mail" });
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(email).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: "Zapisz formularz" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Nazwa: Usuń emoji z tego pola.");
    expect(alert).toHaveTextContent("E-mail: Uzupełnij to pole.");
    expect(alert).not.toHaveTextContent("Podpowiedź");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(submit).not.toHaveBeenCalled();
    await user.clear(name);
    await user.type(name, "Firma 2026");
    await user.type(email, "test@example.org");
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(email).not.toHaveAttribute("aria-invalid");
    await user.click(screen.getByRole("button", { name: "Zapisz formularz" }));
    expect(submit).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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

it("clears a numeric field error after using its custom stepper", async () => {
    const submit = vi.fn((event) => event.preventDefault());
    const Harness = () => {
        const [value, setValue] = useState("");
        return (
            <form onSubmit={submit}>
                <NumberInput
                    label="Liczba"
                    value={value}
                    onValueChange={setValue}
                    min={0}
                    required
                />
                <button type="submit">Potwierdź liczbę</button>
            </form>
        );
    };
    const { user } = renderWithRouter(<Harness />);
    await user.click(screen.getByRole("button", { name: "Potwierdź liczbę" }));
    await screen.findByRole("alert");
    const input = screen.getByRole("spinbutton", { name: "Liczba" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    await user.click(screen.getByRole("button", { name: "Liczba — zwiększ" }));
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(submit).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Potwierdź liczbę" }));
    expect(submit).toHaveBeenCalledOnce();
});
