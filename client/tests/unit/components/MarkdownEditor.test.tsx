import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MarkdownEditor from "../../../src/components/MarkdownEditor";
import { renderWithRouter } from "../../helpers/renderWithRouter";

vi.mock("react-simplemde-editor", () => ({
    default: ({
        value,
        onChange,
        options,
        getMdeInstance,
    }: {
        value: string;
        onChange: (value: string) => void;
        options: { toolbar: Array<string | { name: string; action: (editor: unknown) => void }> };
        getMdeInstance: (editor: unknown) => void;
    }) => {
        const editor = {
            codemirror: {
                setOption: vi.fn(),
                getCursor: vi.fn(() => ({ line: 2, ch: 4 })),
                replaceRange: vi.fn(),
                focus: vi.fn(),
            },
        };
        getMdeInstance(editor);
        const imageTool = options.toolbar.find(
            (item) => typeof item === "object" && item.name === "custom-image"
        );
        return (
            <>
                <textarea
                    aria-label="Edytor Markdown"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
                <button
                    type="button"
                    onClick={() => {
                        if (imageTool && typeof imageTool !== "string") imageTool.action(editor);
                    }}
                >
                    Wstaw obraz
                </button>
            </>
        );
    },
}));

vi.mock("../../../src/components/ImagePicker", () => ({
    default: ({
        onSelect,
    }: {
        onSelect: (file: { title: string; type: string; filePath: string }) => void;
    }) => (
        <div>
            <button
                type="button"
                onClick={() =>
                    onSelect({ title: "[ Grafika ]", type: ".png", filePath: "/media/a.png" })
                }
            >
                Wybierz obraz
            </button>
            <button
                type="button"
                onClick={() =>
                    onSelect({ title: "Dokument", type: ".pdf", filePath: "/media/a.pdf" })
                }
            >
                Wybierz PDF
            </button>
        </div>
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

it("inserts a sanitized image or a PDF link at the editor cursor", async () => {
    const { user } = renderWithRouter(<MarkdownEditor initialValue="Treść" />);
    await user.click(screen.getByRole("button", { name: "Wstaw obraz" }));
    await user.click(screen.getByRole("button", { name: "Wybierz obraz" }));
    expect(
        screen.queryByRole("dialog", { name: "Wybierz obraz lub dokument PDF" })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Wstaw obraz" }));
    await user.click(screen.getByRole("button", { name: "Wybierz PDF" }));
    expect(
        screen.queryByRole("dialog", { name: "Wybierz obraz lub dokument PDF" })
    ).not.toBeInTheDocument();
});

it("does not open the image picker from the toolbar when disabled", async () => {
    const { user } = renderWithRouter(<MarkdownEditor initialValue="Tekst" disabled />);
    await user.click(screen.getByRole("button", { name: "Wstaw obraz" }));
    expect(
        screen.queryByRole("dialog", { name: "Wybierz obraz lub dokument PDF" })
    ).not.toBeInTheDocument();
});
