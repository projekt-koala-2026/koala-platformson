import { useEffect, useRef, useState } from "react";
import { FaSave } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useFeedbackState } from "../hooks/useFeedbackState";
import type { ApiStaticPage } from "../types/models";
import { staticPageMarkdown } from "../utils/apiAdapters";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../utils/apiFetcher";
import { validateFields } from "../utils/formValidation";
import AdminHeader from "./AdminHeader";
import Button from "./Button";
import MarkdownEditor from "./MarkdownEditor";
import MarkdownPdfButton from "./MarkdownPdfButton";
import MarkdownRenderer from "./MarkdownRenderer";
import RecordDates from "./RecordDates";

interface StaticPageEditorProps {
    title: string;
    description: string;
    pageName: string;
}

type Feedback = { tone: "success" | "error"; message: string } | null;

const StaticPageEditor = ({ title, description, pageName }: StaticPageEditorProps) => {
    const fieldsRef = useRef<HTMLElement>(null);
    const navigate = useNavigate();
    const [markdownBody, setMarkdownBody] = useState("");
    const [page, setPage] = useState<ApiStaticPage | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<Feedback>(null, "error");

    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiStaticPage>(
            apiEndpoints.staticPages,
            null,
            "GET",
            navigate
        ).then(({ data }) => {
            if (!active) return;
            const matchingPage = data?.find((item) => item.name === pageName);
            if (matchingPage) {
                setPage(matchingPage);
                setMarkdownBody(staticPageMarkdown(matchingPage));
            } else {
                setFeedback({
                    tone: "error",
                    message: "Nie udało się pobrać aktualnej treści strony.",
                });
            }
            setLoading(false);
        });

        return () => {
            active = false;
        };
    }, [navigate, pageName, setFeedback]);

    const save = async (content: string) => {
        if (!validateFields(fieldsRef.current)) return;
        if (!content.trim()) {
            notifyFeedback({ tone: "error", message: "Treść strony nie może być pusta." });
            return;
        }
        setSaving(true);
        notifyFeedback(null);
        if (!content.trim()) {
            notifyFeedback({ tone: "error", message: "Treść strony nie może być pusta." });
            setSaving(false);
            return;
        }
        if (!page) {
            notifyFeedback({ tone: "error", message: "Nie znaleziono strony do zapisania." });
            setSaving(false);
            return;
        }
        const { data, error } = await apiRequestResult<ApiStaticPage>(
            `${apiEndpoints.staticPages}/${page.id}`,
            {
                contentJson: JSON.stringify({ version: "1", body_pl: content }),
                version: page.version,
            },
            "PUT",
            navigate,
            fieldsRef.current
        );

        if (data) setPage(data);

        notifyFeedback(
            data === null
                ? {
                      tone: "error",
                      message:
                          error?.message ??
                          "Nie udało się zapisać treści. Wprowadzone zmiany pozostały w edytorze.",
                  }
                : { tone: "success", message: "Treść została zapisana." }
        );
        setSaving(false);
    };

    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main ref={fieldsRef} className="app-admin-page">
                <div className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Strona statyczna
                    </p>
                    <h1 className="mt-1 text-3xl font-bold tracking-tight">{title}</h1>
                    <p className="mt-2 max-w-3xl text-sm text-ink-secondary">{description}</p>
                </div>

                {feedback && (
                    <div
                        role="status"
                        className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
                            feedback.tone === "success" ? "app-status-success" : "app-status-danger"
                        }`}
                    >
                        {feedback.message}
                    </div>
                )}

                {loading ? (
                    <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-ink-muted shadow-sm">
                        Ładowanie treści…
                    </div>
                ) : (
                    <div className="grid gap-8 xl:grid-cols-2">
                        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h2 className="text-xl font-semibold">Edytor</h2>
                                <Button
                                    text={saving ? "Zapisywanie…" : "Zapisz zmiany"}
                                    icon={<FaSave />}
                                    disabled={saving || !page}
                                    onClick={() => void save(markdownBody)}
                                />
                            </div>
                            <p className="mb-5 mt-1 text-sm text-ink-muted">
                                Zmiany są widoczne w podglądzie po prawej stronie.
                            </p>
                            <RecordDates
                                updatedAt={page?.updatedAt}
                                className="mb-4"
                                variant="badge"
                            />
                            <MarkdownEditor
                                required
                                initialValue={markdownBody}
                                onChange={setMarkdownBody}
                                disabled={saving}
                            />
                        </section>

                        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
                            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                        Podgląd strony
                                    </p>
                                    <h2 className="mt-1 text-xl font-semibold">{title}</h2>
                                </div>
                                {pageName === "RULES_PAGE" && (
                                    <MarkdownPdfButton
                                        markdown={markdownBody}
                                        updatedAt={page?.updatedAt}
                                        disabled={saving || !page}
                                        draft={
                                            page !== null &&
                                            markdownBody !== staticPageMarkdown(page)
                                        }
                                    />
                                )}
                            </div>
                            {markdownBody.trim() ? (
                                <MarkdownRenderer content={markdownBody} />
                            ) : (
                                <p className="text-sm text-ink-subtle">
                                    Strona nie zawiera jeszcze treści.
                                </p>
                            )}
                        </section>
                    </div>
                )}
            </main>
        </div>
    );
};

export default StaticPageEditor;
