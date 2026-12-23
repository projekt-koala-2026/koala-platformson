import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MarkdownEditor from "../../../src/components/MarkdownEditor";
import { renderWithRouter } from "../../helpers/renderWithRouter";

vi.mock("react-simplemde-editor", () => ({
    default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
        <textarea
            aria-label="Edytor Markdown"
            value={value}
            onChange={(event) => onChange(event.target.value)}
        />
    ),
}));

it("keeps required Markdown content editable and reports changes", () => {
    const onChange = vi.fn();
    const { container } = renderWithRouter(
        <MarkdownEditor initialValue="**Opis**" onChange={onChange} required label="Opis" />
    );

    const editor = screen.getByRole("textbox", { name: "Edytor Markdown" });
    expect(editor).toHaveValue("**Opis**");
    expect(container.querySelector('[data-validation="required-content"]')).toHaveAttribute(
        "data-validation-label",
        "Opis"
    );
    fireEvent.change(editor, { target: { value: "Nowa treść" } });
    expect(onChange).toHaveBeenCalledWith("Nowa treść");
});

it("shows the Markdown usage guide and exposes its disabled state", () => {
    const { container } = renderWithRouter(<MarkdownEditor initialValue="Tekst" disabled />);

    expect(screen.getByText(/Formatowanie Markdown/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Edytor Markdown" })).toHaveValue("Tekst");
    expect(container.querySelector('[aria-disabled="true"]')).toBeInTheDocument();
});
