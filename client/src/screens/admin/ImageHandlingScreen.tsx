import { useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import FileUploader from "../../components/FileUploader";
import ImagePicker, { type ImagePickerHandle } from "../../components/ImagePicker";
import Modal from "../../components/Modal";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import type { ApiPublicFile, ManagedFile } from "../../types/models";
import { apiEndpoints } from "../../utils/apiEndpoints";
import { apiRequestResult } from "../../utils/apiFetcher";
import { isValidEntityName, NAME_MAX_LENGTH, NAME_RULE_HINT } from "../../utils/textValidation";

const maxFileSize = 10 * 1024 * 1024;
const types: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    pdf: "application/pdf",
};
const mimeType = (file: File) => types[file.name.split(".").pop()?.toLowerCase() ?? ""];
const validateFile = (file: File) => {
    if (file.size === 0) return "Wybrany plik jest pusty.";
    if (file.size > maxFileSize) return "Plik przekracza maksymalny rozmiar 10 MB.";
    const expected = mimeType(file);
    if (!expected || (file.type && file.type !== expected))
        return "Dozwolone formaty to JPG, PNG, WebP i PDF. Typ pliku musi odpowiadać rozszerzeniu.";
    return null;
};
type Feedback = { tone: "success" | "error"; message: string } | null;

const ImageHandlingScreen = () => {
    const navigate = useNavigate();
    const editFormId = useId();
    const pickerRef = useRef<ImagePickerHandle>(null);
    const notifyFeedback = useFeedbackNotifier<Feedback>("error");
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [name, setName] = useState("");
    const [editing, setEditing] = useState<{
        id: string;
        name: string;
        description: string;
    } | null>(null);
    const [saving, setSaving] = useState(false);
    const busy = uploading || deletingId !== null || saving;

    const editFile = (file: ManagedFile) => {
        setEditing({ id: file.id, name: file.title, description: file.description ?? "" });
    };

    const closeEdit = () => {
        if (!saving) setEditing(null);
    };

    const saveMetadata = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!editing || busy) return;
        const name = editing.name.trim();
        if (!isValidEntityName(name)) {
            notifyFeedback({ tone: "error", message: `Nazwa pliku: ${NAME_RULE_HINT}` });
            return;
        }
        setSaving(true);
        const result = await apiRequestResult<ApiPublicFile>(
            `${apiEndpoints.publicFiles}/${editing.id}`,
            { name, description: editing.description.trim() || null },
            "PUT",
            navigate,
            event.currentTarget
        );
        if (!result.data) {
            notifyFeedback({
                tone: "error",
                message: result.error?.message ?? "Nie udało się zapisać danych pliku.",
            });
        } else {
            notifyFeedback({ tone: "success", message: "Zapisano dane pliku." });
            setEditing(null);
            pickerRef.current?.refresh();
        }
        setSaving(false);
    };

    const addFile = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (busy) return;
        if (!selectedFile) {
            notifyFeedback({ tone: "error", message: "Wybierz plik do przesłania." });
            return;
        }
        const error = validateFile(selectedFile);
        if (error || !isValidEntityName(name.trim())) {
            notifyFeedback({
                tone: "error",
                message: error ?? `Nazwa pliku: ${NAME_RULE_HINT}`,
            });
            return;
        }
        setUploading(true);
        const data = new FormData();
        const file = selectedFile.type
            ? selectedFile
            : new File([selectedFile], selectedFile.name, { type: mimeType(selectedFile) });
        data.append("File", file);
        data.append("Name", name.trim());
        const result = await apiRequestResult<ApiPublicFile>(
            apiEndpoints.publicFiles,
            data,
            "POST",
            navigate,
            validationScope
        );
        if (!result.data)
            notifyFeedback({
                tone: "error",
                message: result.error?.message ?? "Nie udało się przesłać pliku.",
            });
        else {
            notifyFeedback({ tone: "success", message: `Dodano plik ${result.data.name}.` });
            setSelectedFile(null);
            setName("");
            pickerRef.current?.refresh();
        }
        setUploading(false);
    };
    const deleteFile = async (file: ManagedFile) => {
        if (
            busy ||
            !window.confirm(
                `Czy na pewno chcesz usunąć plik „${file.title}”? Odnośniki do tego pliku przestaną działać.`
            )
        )
            return;
        setDeletingId(file.id);
        const result = await apiRequestResult(
            `${apiEndpoints.publicFiles}/${file.id}`,
            null,
            "DELETE",
            navigate
        );
        if (result.status !== 200 && result.status !== 204)
            notifyFeedback({
                tone: "error",
                message: result.error?.message ?? "Nie udało się usunąć pliku.",
            });
        else {
            notifyFeedback({ tone: "success", message: `Usunięto plik ${file.title}.` });
            pickerRef.current?.refresh();
        }
        setDeletingId(null);
    };
    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <header className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Materiały
                    </p>
                    <h1 className="mt-1 text-3xl font-bold tracking-tight">Biblioteka plików</h1>
                    <p className="mt-2 max-w-3xl text-sm text-ink-secondary">
                        Przechowuj obrazy i dokumenty PDF używane w treściach konkursu.
                    </p>
                </header>
                <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
                    <h2 className="text-xl font-semibold">Dodaj plik</h2>
                    <p className="mb-5 mt-1 text-sm text-ink-muted">
                        Pliki w tej bibliotece są publiczne. Dokumenty zgód RODO przesyłaj w panelu
                        zgód.
                    </p>
                    <form onSubmit={(event) => void addFile(event)} className="space-y-4">
                        <FileUploader
                            required
                            hasFile={Boolean(selectedFile)}
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            label="Kliknij lub przeciągnij obraz albo PDF"
                            hint="JPG, PNG, WebP, PDF · maksymalnie 10 MB"
                            disabled={busy}
                            validateFile={validateFile}
                            onValidationError={(message) =>
                                notifyFeedback({ tone: "error", message })
                            }
                            onFileSelect={(file) => {
                                setSelectedFile(file);
                                setName(file.name.slice(0, 100));
                            }}
                        />
                        {selectedFile && (
                            <p className="break-words text-sm text-ink-secondary [overflow-wrap:anywhere]">
                                Wybrany plik: {selectedFile.name} ·{" "}
                                {(selectedFile.size / 1024 / 1024).toLocaleString("pl", {
                                    maximumFractionDigits: 2,
                                })}{" "}
                                MB
                            </p>
                        )}
                        <label className="block text-sm font-medium text-ink">
                            Nazwa w bibliotece (wymagana)
                            <input
                                data-field="Name"
                                data-validation="entity-name"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                maxLength={100}
                                required
                                disabled={busy}
                                className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink outline-none focus:ring-2 focus:ring-brand-focus"
                            />
                        </label>
                        <div className="flex flex-wrap gap-3">
                            <Button
                                type="submit"
                                text={uploading ? "Przesyłanie…" : "Dodaj plik"}
                                disabled={busy || !selectedFile || !name.trim()}
                            />
                            {selectedFile && (
                                <Button
                                    variant="secondary"
                                    text="Anuluj wybór"
                                    disabled={busy}
                                    onClick={() => {
                                        setSelectedFile(null);
                                        setName("");
                                    }}
                                />
                            )}
                        </div>
                    </form>
                </section>
                <section className="mt-8" aria-labelledby="files-heading">
                    <h2 id="files-heading" className="mb-4 text-xl font-semibold">
                        Przesłane pliki
                    </h2>
                    <ImagePicker
                        ref={pickerRef}
                        navigate={navigate}
                        mode="manage"
                        disabled={uploading || saving}
                        busyId={deletingId}
                        onSelect={deleteFile}
                        onEdit={editFile}
                    />
                </section>
            </main>
            <Modal
                isOpen={editing !== null}
                onClose={closeEdit}
                title="Edytuj plik"
                footer={
                    <div className="flex flex-wrap justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            onClick={closeEdit}
                            disabled={saving}
                        />
                        <Button
                            type="submit"
                            form={editFormId}
                            text={saving ? "Zapisywanie…" : "Zapisz"}
                            disabled={saving}
                        />
                    </div>
                }
            >
                {editing && (
                    <form id={editFormId} onSubmit={(event) => void saveMetadata(event)}>
                        <fieldset disabled={saving} className="space-y-4">
                            <label className="block text-sm font-medium text-ink">
                                Nazwa w bibliotece <span className="text-danger">*</span>
                                <input
                                    data-field="Name"
                                    data-validation="entity-name"
                                    value={editing.name}
                                    onChange={(event) =>
                                        setEditing({ ...editing, name: event.target.value })
                                    }
                                    maxLength={NAME_MAX_LENGTH}
                                    required
                                    className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink outline-none focus:ring-2 focus:ring-brand-focus"
                                />
                            </label>
                            <label className="block text-sm font-medium text-ink">
                                Opis (opcjonalnie)
                                <textarea
                                    data-field="Description"
                                    value={editing.description}
                                    onChange={(event) =>
                                        setEditing({ ...editing, description: event.target.value })
                                    }
                                    rows={4}
                                    className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink outline-none focus:ring-2 focus:ring-brand-focus"
                                />
                            </label>
                        </fieldset>
                    </form>
                )}
            </Modal>
        </div>
    );
};
export default ImageHandlingScreen;
