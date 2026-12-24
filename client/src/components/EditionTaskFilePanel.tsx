import { useId, useState, type FormEvent } from "react";
import { FaEdit, FaFilePdf, FaTrash, FaUpload } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier } from "../hooks/useFeedbackState";
import type { ApiEdition } from "../types/models";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiRequestResult, apiUrl } from "../utils/apiFetcher";
import { clearStoredSession } from "../utils/authService";
import { formatDateTime } from "../utils/dateFormat";
import { reportDateIssues } from "../utils/formValidation";
import { localTimeHint, parseLocalDateTime, toDateTimeLocal } from "../utils/localDateTime";
import Button from "./Button";
import DateTimeInput from "./DateTimeInput";
import FileUploader from "./FileUploader";
import Modal from "./Modal";

export default function EditionTaskFilePanel({
    edition,
    canManageAvailability,
    onSaved,
    onBusyChange,
    disabled = false,
}: {
    edition: ApiEdition;
    canManageAvailability: boolean;
    onSaved: () => void;
    onBusyChange: (busy: boolean) => void;
    disabled?: boolean;
}) {
    const modalFormId = useId();

    const navigate = useNavigate();
    const [mode, setMode] = useState<"upload" | "window" | "delete" | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [start, setStart] = useState("");
    const [end, setEnd] = useState("");
    const [busy, setBusy] = useState(false);
    const notifyError = useFeedbackNotifier<string>("error");
    const notifyNotice = useFeedbackNotifier<string>("success");
    const showWindowFields = canManageAvailability && mode !== "delete";
    const open = (next: typeof mode) => {
        setMode(next);
        setFile(null);
        notifyError("");
        notifyNotice("");
        setStart(toDateTimeLocal(edition.taskFileTimeWindowOpen));
        setEnd(toDateTimeLocal(edition.taskFileTimeWindowClose));
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy || !mode) return;
        let from = new Date(0),
            to = new Date(0);
        if (showWindowFields) {
            try {
                from = parseLocalDateTime(start, edition.taskFileTimeWindowOpen);
                to = parseLocalDateTime(end, edition.taskFileTimeWindowClose);
            } catch (error) {
                reportDateIssues(event.currentTarget, (error as Error).message);
                return;
            }
        }
        if (
            showWindowFields &&
            (!start ||
                !end ||
                !Number.isFinite(from.getTime()) ||
                !Number.isFinite(to.getTime()) ||
                from >= to)
        ) {
            reportDateIssues(
                event.currentTarget,
                "Podaj poprawny przedział dostępności: początek przed końcem."
            );
            return;
        }
        if (mode === "upload" && !file) {
            notifyError("Wybierz plik PDF.");
            return;
        }
        setBusy(true);
        onBusyChange(true);
        notifyError("");
        let status: number | null = null,
            message = "Nie udało się zapisać pliku. Odśwież dane i spróbuj ponownie.";
        if (mode === "upload" && file) {
            const data = new FormData();
            data.set("File", file);
            data.set(
                "WindowOpen",
                showWindowFields
                    ? from.toISOString()
                    : (edition.taskFileTimeWindowOpen ?? from.toISOString())
            );
            data.set(
                "WindowClose",
                showWindowFields
                    ? to.toISOString()
                    : (edition.taskFileTimeWindowClose ?? to.toISOString())
            );
            data.set("Version", String(edition.version));
            try {
                // This endpoint returns the PDF, so avoid decoding binary data as text.
                const response = await fetch(apiUrl + apiEndpoints.editionTaskFile(edition.id), {
                    method: "PUT",
                    credentials: "include",
                    body: data,
                });
                status = response.status;
                if (!response.ok) {
                    const body = await response.json().catch(() => null);
                    message = body?.detail ?? body?.error?.message ?? message;
                } else await response.blob();
            } catch {
                /* Keep the form available for retry. */
            }
        } else {
            const result = await apiRequestResult(
                mode === "delete"
                    ? apiEndpoints.editionTaskFile(edition.id)
                    : apiEndpoints.editionTaskFileWindow(edition.id),
                mode === "delete"
                    ? null
                    : { windowOpen: from.toISOString(), windowClose: to.toISOString() },
                mode === "delete" ? "DELETE" : "PUT"
            );
            status = result.status;
            message = result.error?.message ?? message;
        }
        setBusy(false);
        onBusyChange(false);
        if (status === 401) {
            clearStoredSession();
            navigate("/login");
            return;
        }
        if (status !== null && status >= 200 && status < 300) {
            setMode(null);
            notifyNotice(
                mode === "delete"
                    ? "Usunięto plik zadań edycji."
                    : mode === "upload"
                      ? "Zapisano plik zadań edycji."
                      : "Zapisano godziny dostępności pliku."
            );
            onSaved();
        } else notifyError(message);
    };
    return (
        <section className="mb-6 rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h2 className="text-xl font-semibold">Plik z zadaniami całej edycji</h2>
                    <p className="mt-2 text-sm text-ink-secondary">
                        Jeden wspólny PDF zawiera treści zadań. Poniżej przygotujesz wyłącznie
                        formularze odpowiedzi.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {edition.hasTaskFile && edition.state !== "CLOSED" && (
                        <a
                            href={`${apiUrl}${apiEndpoints.editionTaskFile(edition.id)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-xl border border-line-strong px-4 py-2 text-sm font-medium"
                        >
                            <FaFilePdf aria-hidden="true" />
                            Otwórz PDF
                        </a>
                    )}
                    {(canManageAvailability || edition.hasTaskFile) && (
                        <Button
                            text={edition.hasTaskFile ? "Zmień PDF" : "Wgraj PDF"}
                            icon={<FaUpload />}
                            disabled={disabled || busy || edition.state === "CLOSED"}
                            onClick={() => open("upload")}
                        />
                    )}
                    {canManageAvailability && edition.hasTaskFile && (
                        <>
                            <Button
                                text="Dostępność"
                                icon={<FaEdit />}
                                disabled={disabled || busy || edition.state === "CLOSED"}
                                onClick={() => open("window")}
                            />
                            <Button
                                variant="danger"
                                text="Usuń PDF"
                                icon={<FaTrash />}
                                disabled={disabled || busy || edition.state === "CLOSED"}
                                onClick={() => open("delete")}
                            />
                        </>
                    )}
                </div>
            </div>
            <p className="mt-3 text-sm text-ink-secondary">
                {edition.hasTaskFile
                    ? `Dostępny dla drużyn od ${edition.taskFileTimeWindowOpen ? formatDateTime(edition.taskFileTimeWindowOpen) : "—"} do ${edition.taskFileTimeWindowClose ? formatDateTime(edition.taskFileTimeWindowClose) : "—"}.`
                    : "Nie wgrano jeszcze pliku z zadaniami."}
            </p>

            <Modal
                isOpen={mode !== null}
                onClose={() => {
                    if (!busy) setMode(null);
                }}
                title={
                    mode === "delete"
                        ? "Usuń plik zadań"
                        : canManageAvailability
                          ? "Plik zadań i dostępność"
                          : "Zmień PDF z zadaniami"
                }
                maxWidth="lg"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            disabled={busy}
                            onClick={() => setMode(null)}
                        />
                        <Button
                            variant={mode === "delete" ? "danger" : "primary"}
                            text={busy ? "Zapisywanie…" : mode === "delete" ? "Usuń PDF" : "Zapisz"}
                            type="submit"
                            form={modalFormId}
                            disabled={busy || (mode === "upload" && !file)}
                        />
                    </div>
                }
            >
                <form
                    id={modalFormId}
                    onSubmit={(event) => void submit(event)}
                    className="space-y-4"
                >
                    {showWindowFields && (
                        <p className="text-xs text-ink-secondary">{localTimeHint}</p>
                    )}

                    <fieldset disabled={busy} className="space-y-4">
                        {mode === "delete" ? (
                            <p>
                                Usunąć wspólny plik zadań edycji „{edition.name}”? Formularze
                                odpowiedzi pozostaną w systemie.
                            </p>
                        ) : (
                            <>
                                {mode === "upload" && (
                                    <>
                                        <FileUploader
                                            accept=".pdf,application/pdf"
                                            label="Wybierz lub przeciągnij PDF"
                                            hint="PDF, maksymalnie 10 MB"
                                            disabled={busy}
                                            onFileSelect={setFile}
                                            onValidationError={notifyError}
                                            validateFile={(candidate) =>
                                                !/\.pdf$/i.test(candidate.name)
                                                    ? "Wybierz plik PDF."
                                                    : candidate.size === 0 ||
                                                        candidate.size > 10 * 1024 * 1024
                                                      ? "Plik musi mieć od 1 bajta do 10 MB."
                                                      : null
                                            }
                                        />
                                        {file && (
                                            <p className="break-words text-sm text-ink-secondary">
                                                Wybrano: {file.name}
                                            </p>
                                        )}
                                    </>
                                )}
                                {showWindowFields && (
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <DateTimeInput
                                            label="Dostępny od"
                                            value={start}
                                            onChange={(value) => setStart(value)}
                                            disabled={busy}
                                            required
                                        />
                                        <DateTimeInput
                                            label="Dostępny do"
                                            value={end}
                                            onChange={(value) => setEnd(value)}
                                            disabled={busy}
                                            required
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </fieldset>
                </form>
            </Modal>
        </section>
    );
}
