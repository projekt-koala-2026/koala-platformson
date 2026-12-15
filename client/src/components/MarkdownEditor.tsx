import type EasyMDE from "easymde";
import "easymde/dist/easymde.min.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { FaMarkdown } from "react-icons/fa";
import SimpleMDE from "react-simplemde-editor";
import type { ManagedFile } from "../types/models";
import { refreshFieldError } from "../utils/formValidation";
import ImagePicker from "./ImagePicker";
import Modal from "./Modal";

interface MarkdownEditorProps {
    initialValue?: string;
    disabled?: boolean;
    onChange?: ((value: string) => void) | null;
    required?: boolean;
    label?: string;
}

const MarkdownEditor = ({
    initialValue = "",
    disabled = false,
    onChange,
    required = false,
    label = "Treść",
}: MarkdownEditorProps) => {
    const [content, setContent] = useState(initialValue);
    const [showPicker, setShowPicker] = useState(false);
    const mdeInstance = useRef<EasyMDE | null>(null);
    const disabledRef = useRef(disabled);
    const rootRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (rootRef.current) refreshFieldError(rootRef.current);
    }, [content]);

    useEffect(() => {
        disabledRef.current = disabled;
        mdeInstance.current?.codemirror.setOption("readOnly", disabled ? "nocursor" : false);
    }, [disabled]);

    const handleImageSelect = (file: ManagedFile) => {
        const editor = mdeInstance.current;
        if (!editor) return;
        const cursor = editor.codemirror.getCursor();
        const alt = file.title.replace(/[[\]]/g, "").trim() || "Obraz";
        editor.codemirror.replaceRange(
            `${file.type === ".pdf" ? "" : "!"}[${alt}](${file.filePath})`,
            cursor
        );
        editor.codemirror.focus();
        setShowPicker(false);
    };

    const handleTextChange = (value: string) => {
        setContent(value);
        onChange?.(value);
    };

    const options = useMemo<EasyMDE.Options>(
        () => ({
            spellChecker: false,
            placeholder: "Wpisz treść…",
            toolbar: [
                "bold",
                "italic",
                "heading",
                "|",
                "quote",
                "unordered-list",
                "ordered-list",
                "|",
                "link",
                {
                    name: "custom-image",
                    action: (editor) => {
                        if (disabledRef.current) return;
                        mdeInstance.current = editor;
                        setShowPicker(true);
                    },
                    className: "fa fa-picture-o",
                    title: "Wstaw obraz lub link do PDF z biblioteki",
                },
                "|",
                "preview",
                "guide",
            ],
        }),
        []
    );

    return (
        <div
            ref={rootRef}
            className="w-full space-y-4"
            tabIndex={-1}
            data-field="ContentJson"
            data-validation={required ? "required-content" : undefined}
            data-validation-label={label}
            data-validation-empty={!content.trim()}
            aria-disabled={disabled || undefined}
        >
            <details className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm text-ink-secondary">
                <summary className="cursor-pointer rounded font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus">
                    <FaMarkdown aria-hidden="true" className="mr-2 inline-block align-middle" />
                    Formatowanie Markdown — jak używać?
                </summary>
                <div className="mt-2 space-y-1 leading-6">
                    <p>Możesz używać przycisków edytora lub wpisać oznaczenia samodzielnie.</p>
                    <p>
                        <code>**pogrubienie**</code>, <code>*kursywa*</code>,{" "}
                        <code># Nagłówek</code> lub <code>- element listy</code> na początku
                        wiersza.
                    </p>
                    <p>
                        Pusta linia rozpoczyna nowy akapit. Dwie spacje na końcu wiersza i Enter
                        tworzą nową linię w tym samym akapicie. Wygląd tekstu sprawdzisz w
                        podglądzie.
                    </p>
                    <p>
                        Surowy HTML, np. tagi <code>{"<html>"}</code> lub <code>{"<code>"}</code>,
                        nie jest obsługiwany. Do formatowania używaj składni Markdown.
                    </p>
                    <p>
                        Kod możesz wyświetlić jako tekst: pojedynczymi znakami <code>`</code>
                        otocz krótki fragment, a potrójnymi <code>```</code> — blok kodu.
                    </p>
                </div>
            </details>
            <SimpleMDE
                value={content}
                onChange={handleTextChange}
                options={options}
                getMdeInstance={(editor) => {
                    mdeInstance.current = editor;
                    editor.codemirror.setOption(
                        "readOnly",
                        disabledRef.current ? "nocursor" : false
                    );
                }}
            />
            <Modal
                isOpen={showPicker}
                onClose={() => setShowPicker(false)}
                title="Wybierz obraz lub dokument PDF"
                maxWidth="xl"
            >
                <ImagePicker onSelect={handleImageSelect} allowDocuments />
            </Modal>
        </div>
    );
};

export default MarkdownEditor;
