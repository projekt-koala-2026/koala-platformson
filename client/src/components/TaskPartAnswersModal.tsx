import { useEffect, useId, useState, type FormEvent } from "react";
import { FaEdit, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier, useFeedbackState } from "../hooks/useFeedbackState";
import type { ApiTaskAnswer, ApiTaskPart } from "../types/models";
import { apiEndpoints, firstPage } from "../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../utils/apiFetcher";
import Button from "./Button";
import Modal from "./Modal";

export default function TaskPartAnswersModal({
    part,
    canEditExisting,
    onClose,
    onSaved,
}: {
    part: ApiTaskPart;
    canEditExisting: boolean;
    onClose: () => void;
    onSaved: () => void;
}) {
    const modalFormId = useId();

    const navigate = useNavigate();
    const notifySuccess = useFeedbackNotifier<string>("success");
    const [answers, setAnswers] = useState<ApiTaskAnswer[]>([]);
    const [value, setValue] = useState("");
    const [editing, setEditing] = useState<ApiTaskAnswer | null>(null);
    const [deleting, setDeleting] = useState<ApiTaskAnswer | null>(null);
    const [loaded, setLoaded] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError, notifyError] = useFeedbackState<string>("", "error");
    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiTaskAnswer>(
            `${apiEndpoints.taskAnswers(part.id)}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                setAnswers(result.data);
                setLoaded(true);
            } else setError("Nie udało się pobrać wzorców.");
        });
        return () => {
            active = false;
        };
    }, [part.id, navigate, setError]);
    const submit = async (event: FormEvent) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (busy || !loaded) return;
        if (!deleting && (!value.trim() || value.trim().length > part.maxSubmissionLength)) {
            notifyError("Podaj wzorzec nieprzekraczający limitu odpowiedzi.");
            return;
        }
        if (
            !deleting &&
            answers.some(
                (answer) => answer.id !== editing?.id && answer.answer.trim() === value.trim()
            )
        ) {
            notifyError("Taki wzorzec odpowiedzi już istnieje dla tego pola.");
            return;
        }
        setBusy(true);
        notifyError("");
        const target = deleting ?? editing;
        const result = await apiRequestResult<ApiTaskAnswer>(
            apiEndpoints.taskAnswers(part.id) + (target ? `/${target.id}` : ""),
            deleting
                ? null
                : { answer: value.trim(), ...(editing ? { version: editing.version } : {}) },
            deleting ? "DELETE" : editing ? "PUT" : "POST",
            navigate,
            validationScope
        );
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            notifySuccess(
                deleting ? "Usunięto wzorzec odpowiedzi." : "Zapisano wzorzec odpowiedzi."
            );
            const refreshed = await apiListRequestResult<ApiTaskAnswer>(
                `${apiEndpoints.taskAnswers(part.id)}?${firstPage}`,
                null,
                "GET",
                navigate
            );
            if (refreshed.data) setAnswers(refreshed.data);
            else {
                setLoaded(false);
                notifyError(
                    "Zapisano zmianę, ale nie udało się odświeżyć wzorców. Zamknij okno i otwórz je ponownie."
                );
            }
            setValue("");
            setEditing(null);
            setDeleting(null);
            onSaved();
        } else
            notifyError(
                result.error?.code === "KOALA_TASK_ANSWER_ALREADY_EXISTS"
                    ? "Taki wzorzec odpowiedzi już istnieje dla tego pola."
                    : (result.error?.message ?? "Nie udało się zapisać wzorca.")
            );
        setBusy(false);
    };
    return (
        <Modal
            isOpen
            onClose={() => {
                if (!busy) onClose();
            }}
            title={`Wzorce odpowiedzi — ${part.name}`}
            maxWidth="lg"
            footer={
                <div className="flex flex-wrap items-center justify-end gap-3">
                    {(editing || deleting) && (
                        <button
                            type="button"
                            disabled={busy || !loaded}
                            className="rounded-xl border border-line-strong px-4 py-2 text-sm text-ink hover:bg-surface-muted"
                            onClick={() => {
                                setEditing(null);
                                setDeleting(null);
                                setValue("");
                            }}
                        >
                            Anuluj edycję
                        </button>
                    )}
                    <Button
                        variant={deleting ? "danger" : "primary"}
                        text={
                            deleting
                                ? "Potwierdź usunięcie"
                                : editing
                                  ? "Zapisz wzorzec"
                                  : "Dodaj wzorzec"
                        }
                        icon={deleting ? <FaTrash /> : editing ? <FaEdit /> : <FaPlus />}
                        type="submit"
                        form={modalFormId}
                        disabled={busy || !loaded || (!deleting && !value.trim())}
                    />
                </div>
            }
        >
            <form id={modalFormId} onSubmit={(event) => void submit(event)} className="space-y-4">
                <p className="text-sm text-ink-secondary">
                    Każdy wpis to równoważna poprawna odpowiedź, np. „1/2” i „0,5”. Porównanie
                    pomija wielkość liter i skrajne spacje. Bez wzorców odpowiedź wymaga ręcznej
                    oceny.
                </p>
                {error && (
                    <p role="alert" className="app-status-danger rounded-xl border p-3">
                        {error}
                    </p>
                )}
                {!loaded ? (
                    <p role="status">{error ? "Dane niedostępne." : "Ładowanie wzorców…"}</p>
                ) : (
                    <ul className="space-y-3">
                        {answers.map((answer) => (
                            <li
                                key={answer.id}
                                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line p-4"
                            >
                                <span className="min-w-0 break-words text-ink-heading">
                                    {answer.answer}
                                </span>
                                {canEditExisting && (
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            className="inline-flex items-center gap-2 rounded-lg border border-line-strong px-3 py-2 text-sm text-ink hover:bg-surface-muted disabled:opacity-50"
                                            disabled={busy}
                                            onClick={() => {
                                                setEditing(answer);
                                                setDeleting(null);
                                                setValue(answer.answer);
                                            }}
                                        >
                                            <FaEdit aria-hidden="true" />
                                            Edytuj
                                        </button>
                                        <button
                                            type="button"
                                            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger-text hover:bg-danger-soft disabled:opacity-50"
                                            disabled={busy}
                                            onClick={() => {
                                                setDeleting(answer);
                                                setEditing(null);
                                            }}
                                        >
                                            <FaTrash aria-hidden="true" />
                                            Usuń
                                        </button>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                <fieldset
                    disabled={busy || !loaded}
                    className="space-y-4 border-t border-line pt-5"
                >
                    {deleting ? (
                        <p>Usunąć wzorzec „{deleting.answer}”?</p>
                    ) : (
                        <label className="block text-sm font-medium">
                            Poprawna odpowiedź
                            <input
                                required
                                value={value}
                                maxLength={part.maxSubmissionLength}
                                onChange={(event) => setValue(event.target.value)}
                                className="mt-2 w-full rounded-xl border border-line-strong bg-surface p-3 text-ink-heading"
                            />
                        </label>
                    )}
                </fieldset>
            </form>
        </Modal>
    );
}
