import { useState, type FormEvent } from "react";
import { FaEdit, FaFilePdf, FaTrash, FaUpload } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import type { ApiEdition } from "../types/models";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiRequestResult, apiUrl } from "../utils/apiFetcher";
import { clearStoredSession } from "../utils/authService";
import { localTimeHint, parseLocalDateTime, toDateTimeLocal } from "../utils/localDateTime";
import Button from "./Button";
import FileUploader from "./FileUploader";
import Modal from "./Modal";

const inputClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading focus:outline-none focus:ring-2 focus:ring-brand-muted";

export default function EditionTaskFilePanel({
    edition,
    onSaved,
    onBusyChange,
    disabled = false,
}: {
    edition: ApiEdition;
    onSaved: () => void;
    onBusyChange: (busy: boolean) => void;
    disabled?: boolean;
}) {
    const navigate = useNavigate();
    const [mode, setMode] = useState<"upload" | "window" | "delete" | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [start, setStart] = useState("");
    const [end, setEnd] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const open = (next: typeof mode) => {
        setMode(next);
        setFile(null);
        setError("");
        setNotice("");
        setStart(toDateTimeLocal(edition.taskFileTimeWindowOpen));
        setEnd(toDateTimeLocal(edition.taskFileTimeWindowClose));
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy || !mode) return;
        let from = new Date(0),
            to = new Date(0);
        if (mode !== "delete") {
            try {
                from = parseLocalDateTime(start, edition.taskFileTimeWindowOpen);
                to = parseLocalDateTime(end, edition.taskFileTimeWindowClose);
            } catch (error) {
                setError((error as Error).message);
                return;
            }
        }
        if (
            mode !== "delete" &&
            (!start ||
                !end ||
                !Number.isFinite(from.getTime()) ||
                !Number.isFinite(to.getTime()) ||
                from >= to)
        ) {
            setError("Podaj poprawny przedział dostępności: początek przed końcem.");
            return;
        }
        if (mode === "upload" && !file) {
            setError("Wybierz plik PDF.");
            return;
        }
        setBusy(true);
        onBusyChange(true);
        setError("");
        let status: number | null = null,
            message = "Nie udało się zapisać pliku. Odśwież dane i spróbuj ponownie.";
        if (mode === "upload" && file) {
            const data = new FormData();
            data.set("File", file);
            data.set("WindowOpen", from.toISOString());
            data.set("WindowClose", to.toISOString());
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
            navigate("/admin/login");
            return;
        }
        if (status !== null && status >= 200 && status < 300) {
            setMode(null);
            setNotice(
                mode === "delete"
                    ? "Usunięto plik zadań edycji."
                    : "Zapisano plik lub jego dostępność."
            );
            onSaved();
        } else setError(message);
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
                    <Button
                        text={edition.hasTaskFile ? "Zmień PDF" : "Wgraj PDF"}
                        icon={<FaUpload />}
                        disabled={disabled || busy || edition.state === "CLOSED"}
                        onClick={() => open("upload")}
                    />
                    {edition.hasTaskFile && (
                        <>
                            <Button
                                text="Dostępność"
                                icon={<FaEdit />}
                                disabled={disabled || busy || edition.state === "CLOSED"}
                                onClick={() => open("window")}
                            />
                            <Button
                                text="Usuń PDF"
                                icon={<FaTrash />}
                                disabled={disabled || busy || edition.state === "CLOSED"}
                                className="bg-danger hover:bg-danger-hover"
                                onClick={() => open("delete")}
                            />
                        </>
                    )}
                </div>
            </div>
            <p className="mt-3 text-sm text-ink-secondary">
                {edition.hasTaskFile
                    ? `Dostępny od ${edition.taskFileTimeWindowOpen ? new Date(edition.taskFileTimeWindowOpen).toLocaleString("pl-PL") : "—"} do ${edition.taskFileTimeWindowClose ? new Date(edition.taskFileTimeWindowClose).toLocaleString("pl-PL") : "—"}. Administrator i recenzenci mogą otwierać plik poza tym przedziałem.`
                    : "Nie wgrano jeszcze pliku z zadaniami."}
            </p>
            {notice && (
                <p role="status" className="app-status-success mt-4 rounded-xl border p-3">
                    {notice}
                </p>
            )}
            <Modal
                isOpen={mode !== null}
                onClose={() => {
                    if (!busy) setMode(null);
                }}
                title={mode === "delete" ? "Usuń plik zadań" : "Plik zadań i dostępność"}
                maxWidth="lg"
            >
                <form onSubmit={(event) => void submit(event)} className="space-y-4">
                    {mode !== "delete" && (
                        <p className="text-xs text-ink-secondary">{localTimeHint}</p>
                    )}
                    {error && (
                        <p role="alert" className="app-status-danger rounded-xl border p-3">
                            {error}
                        </p>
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
                                            onValidationError={setError}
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
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <label className="block text-sm font-medium">
                                        Dostępny od
                                        <input
                                            required
                                            type="datetime-local"
                                            value={start}
                                            onChange={(event) => setStart(event.target.value)}
                                            className={inputClass}
                                        />
                                    </label>
                                    <label className="block text-sm font-medium">
                                        Dostępny do
                                        <input
                                            required
                                            type="datetime-local"
                                            value={end}
                                            onChange={(event) => setEnd(event.target.value)}
                                            className={inputClass}
                                        />
                                    </label>
                                </div>
                            </>
                        )}
                        <div className="flex flex-wrap justify-end gap-3">
                            <Button text="Anuluj" onClick={() => setMode(null)} />
                            <Button
                                text={
                                    busy
                                        ? "Zapisywanie…"
                                        : mode === "delete"
                                          ? "Usuń PDF"
                                          : "Zapisz"
                                }
                                type="submit"
                                disabled={busy || (mode === "upload" && !file)}
                            />
                        </div>
                    </fieldset>
                </form>
            </Modal>
        </section>
    );
}
