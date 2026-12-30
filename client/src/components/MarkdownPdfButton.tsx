import { useState } from "react";
import { FaFilePdf } from "react-icons/fa";
import { useFeedbackNotifier } from "../hooks/useFeedbackState";
import { useLanguage } from "../utils/languageService";
import Button from "./Button";

interface MarkdownPdfButtonProps {
    markdown: string;
    updatedAt?: string | null;
    disabled?: boolean;
    draft?: boolean;
    translateStaticLabels?: boolean;
}

export default function MarkdownPdfButton({
    markdown,
    updatedAt,
    disabled = false,
    draft = false,
    translateStaticLabels = false,
}: MarkdownPdfButtonProps) {
    const { t } = useLanguage();
    const [exporting, setExporting] = useState(false);
    const notifyError = useFeedbackNotifier<string>("error");
    const download = async () => {
        if (exporting || disabled || !markdown.trim()) return;
        notifyError("");
        setExporting(true);
        try {
            // Keep the PDF engine and fonts out of the initial page load.
            const { downloadMarkdownPdf } = await import("../utils/markdownPdf");
            await downloadMarkdownPdf({ markdown, updatedAt, draft });
        } catch {
            notifyError(
                "Nie udało się utworzyć PDF. Spróbuj ponownie. Jeśli regulamin zawiera obrazy, sprawdź, czy są dostępne."
            );
        } finally {
            setExporting(false);
        }
    };

    return (
        <Button
            text={
                translateStaticLabels
                    ? t(exporting ? "Tworzenie PDF…" : "Pobierz PDF")
                    : exporting
                      ? "Tworzenie PDF…"
                      : "Pobierz PDF"
            }
            icon={<FaFilePdf />}
            disabled={disabled || exporting || !markdown.trim()}
            onClick={() => void download()}
            title={
                draft
                    ? "Pobierz wersję roboczą z bieżącej treści podglądu, bez zapisywania zmian."
                    : "Pobierz regulamin jako dokument PDF."
            }
        />
    );
}
