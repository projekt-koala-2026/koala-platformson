import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { FaFilePdf, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import FileUploader from "../../components/FileUploader";
import Modal from "../../components/Modal";
import RecordDates from "../../components/RecordDates";
import { useFeedbackState } from "../../hooks/useFeedbackState";
import type {
    ApiEdition,
    ApiStaticPage,
    Edition,
    ProblemFile,
    ProblemsByEdition,
} from "../../types/models";
import { adaptEdition, staticPageProblems } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import {
    apiListRequest,
    apiRequestResult,
    resolveApiAssetUrl,
    uploadFile,
} from "../../utils/apiFetcher";
import { isAdmin, isEditor } from "../../utils/authService";
import {
    containsEmoji,
    EMOJI_NAME_ERROR,
    isValidEntityName,
    NAME_MAX_LENGTH,
    NAME_RULE_HINT,
} from "../../utils/textValidation";

const MAX_PDF_SIZE = 10 * 1024 * 1024;

type Feedback = { tone: "success" | "warning" | "error"; message: string } | null;

const validatePdf = (file: File) => {
    if (file.size === 0) return "Wybrany plik jest pusty.";
    const hasPdfExtension = file.name.toLowerCase().endsWith(".pdf");
    const hasPdfMime = file.type === "application/pdf";
    if (!hasPdfExtension || !hasPdfMime) return "Dozwolone są wyłącznie pliki PDF.";
    if (file.size > MAX_PDF_SIZE) return "Plik przekracza maksymalny rozmiar 10 MB.";
    return null;
};

const EditProblemsScreen = () => {
    const modalFormId = useId();

    const navigate = useNavigate();
    const canEdit = useMemo(() => isAdmin() || isEditor(), []);
    const [editions, setEditions] = useState<Edition[]>([]);
    const [selectedEditionId, setSelectedEditionId] = useState("");
    const [allProblemsData, setAllProblemsData] = useState<ProblemsByEdition>({});
    const [taskPage, setTaskPage] = useState<ApiStaticPage | null>(null);
    const [titleInputValue, setTitleInputValue] = useState("");
    const [descriptionInputValue, setDescriptionInputValue] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<Feedback>(null, "error");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);

    useEffect(() => {
        if (!canEdit) {
            navigate("/admin/login");
            return;
        }

        let active = true;
        void Promise.all([
            apiListRequest<ApiEdition>(
                `${apiEndpoints.editions}?${firstPage}&States=CLOSED`,
                null,
                "GET",
                navigate
            ),
            apiListRequest<ApiStaticPage>(apiEndpoints.staticPages, null, "GET", navigate),
        ]).then(([editionsData, staticPages]) => {
            if (!active) return;
            const loadedEditions = (editionsData ?? []).map(adaptEdition);
            const loadedTaskPage = staticPages?.find((page) => page.name === "TASKS_PAGE") ?? null;
            setEditions(loadedEditions);
            setSelectedEditionId(loadedEditions[0]?.id ?? "");
            setTaskPage(loadedTaskPage);
            setAllProblemsData(staticPageProblems(loadedTaskPage ?? undefined));
            if (!editionsData || !loadedTaskPage) {
                setFeedback({
                    tone: "error",
                    message: "Nie udało się pobrać wszystkich danych o zadaniach.",
                });
            }
            setLoading(false);
        });

        return () => {
            active = false;
        };
    }, [canEdit, navigate, setFeedback]);

    const saveMetadata = async (data: ProblemsByEdition) => {
        if (!taskPage) return false;
        const { data: response } = await apiRequestResult<ApiStaticPage>(
            `${apiEndpoints.staticPages}/${taskPage.id}`,
            {
                contentJson: JSON.stringify({ version: "1", body_pl: JSON.stringify(data) }),
                version: taskPage.version,
            },
            "PUT",
            navigate
        );
        if (response) setTaskPage(response);
        return response !== null;
    };

    const resetUploadForm = () => {
        setTitleInputValue("");
        setDescriptionInputValue("");
        setSelectedFile(null);
    };

    const closeAddModal = () => {
        if (uploading) return;
        setIsAddModalOpen(false);
        resetUploadForm();
        if (feedback?.tone === "error") notifyFeedback(null);
    };

    const openAddModal = () => {
        resetUploadForm();
        notifyFeedback(null);
        setIsAddModalOpen(true);
    };

    const addEntry = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        const subpoint = titleInputValue.trim();
        if (containsEmoji(subpoint)) {
            setFeedback({ tone: "error", message: EMOJI_NAME_ERROR });
            return;
        }
        if (!selectedEditionId) {
            notifyFeedback({ tone: "error", message: "Wybierz edycję konkursu." });
            return;
        }
        if (!isValidEntityName(subpoint)) {
            notifyFeedback({ tone: "error", message: `Nazwa dokumentu: ${NAME_RULE_HINT}` });
            return;
        }
        if (!selectedFile) {
            notifyFeedback({ tone: "error", message: "Wybierz plik PDF." });
            return;
        }
        const description = descriptionInputValue.trim();
        const validationError = validatePdf(selectedFile);
        if (validationError) {
            notifyFeedback({ tone: "error", message: validationError });
            return;
        }

        setUploading(true);
        notifyFeedback(null);
        let uploadError: string | undefined;
        const uploadedFile = await uploadFile(
            selectedFile,
            subpoint,
            "problems",
            navigate,
            description || undefined,
            (message) => {
                uploadError = message;
            },
            validationScope
        );
        if (!uploadedFile) {
            notifyFeedback({
                tone: "error",
                message: uploadError ?? "Nie udało się wysłać pliku na serwer.",
            });
            setUploading(false);
            return;
        }

        const fileUrl =
            uploadedFile.filePath ||
            uploadedFile.url ||
            `/api/koala/content/${uploadedFile.id}.pdf`;
        const newProblem: ProblemFile = {
            id: uploadedFile.id,
            title: uploadedFile.title,
            fileName: fileUrl.split("/").pop() || selectedFile.name,
            url: fileUrl,
            description: uploadedFile.description || description || undefined,
        };
        const editionData = allProblemsData[selectedEditionId] ?? {};
        const updatedData: ProblemsByEdition = {
            ...allProblemsData,
            [selectedEditionId]: {
                ...editionData,
                [subpoint]: [...(editionData[subpoint] ?? []), newProblem],
            },
        };

        if (!(await saveMetadata(updatedData))) {
            const rollback = await apiRequestResult(
                `${apiEndpoints.publicFiles}/${uploadedFile.id}`,
                null,
                "DELETE",
                navigate,
                validationScope
            );
            notifyFeedback({
                tone: "error",
                message:
                    rollback.status === 200 || rollback.status === 204
                        ? "Nie udało się zapisać metadanych. Wysłany plik został wycofany."
                        : "Nie udało się zapisać metadanych ani wycofać wysłanego pliku. Sprawdź pliki na serwerze.",
            });
            setUploading(false);
            return;
        }

        setAllProblemsData(updatedData);
        resetUploadForm();
        setIsAddModalOpen(false);
        notifyFeedback({ tone: "success", message: "Dokument został dodany." });
        setUploading(false);
    };

    const deletePdf = async (subpoint: string, pdf: ProblemFile) => {
        if (!window.confirm(`Czy na pewno chcesz usunąć plik „${pdf.title}”?`)) return;
        setDeletingId(pdf.id);
        notifyFeedback(null);

        const editionData = allProblemsData[selectedEditionId] ?? {};
        const remainingFiles = (editionData[subpoint] ?? []).filter((item) => item.id !== pdf.id);
        const updatedEditionData = { ...editionData };
        if (remainingFiles.length > 0) updatedEditionData[subpoint] = remainingFiles;
        else delete updatedEditionData[subpoint];
        const updatedData = { ...allProblemsData, [selectedEditionId]: updatedEditionData };

        if (!(await saveMetadata(updatedData))) {
            notifyFeedback({
                tone: "error",
                message: "Nie udało się zaktualizować listy. Plik nie został usunięty.",
            });
            setDeletingId(null);
            return;
        }

        setAllProblemsData(updatedData);
        const { status } = await apiRequestResult<null>(
            `${apiEndpoints.publicFiles}/${pdf.id}`,
            null,
            "DELETE",
            navigate
        );
        if (status !== 200 && status !== 204) {
            notifyFeedback({
                tone: "warning",
                message: "Dokument usunięto z listy, ale serwer nie potwierdził usunięcia pliku.",
            });
        } else notifyFeedback({ tone: "success", message: "Dokument został usunięty." });
        setDeletingId(null);
    };

    const currentEditionData = allProblemsData[selectedEditionId] ?? {};
    const documentCount = Object.values(currentEditionData).reduce(
        (sum, files) => sum + files.length,
        0
    );
    const selectedEdition = editions.find((edition) => edition.id === selectedEditionId);

    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <div className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Materiały konkursowe
                    </p>
                    <h1 className="mt-1 text-3xl font-bold tracking-tight">Poprzednie zadania</h1>
                    <p className="mt-2 max-w-3xl text-sm text-ink-secondary">
                        Porządkuj pliki dla każdej edycji konkursu.
                    </p>
                    <RecordDates updatedAt={taskPage?.updatedAt} className="mt-4" variant="badge" />
                </div>

                {feedback && (
                    <div
                        role="status"
                        className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
                            feedback.tone === "success"
                                ? "app-status-success"
                                : feedback.tone === "warning"
                                  ? "app-status-warning"
                                  : "app-status-danger"
                        }`}
                    >
                        {feedback.message}
                    </div>
                )}

                {loading ? (
                    <div className="rounded-2xl border border-line bg-surface p-8 text-center text-ink-muted shadow-sm">
                        Ładowanie dokumentów…
                    </div>
                ) : (
                    <div className="space-y-6">
                        <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:flex sm:items-end sm:justify-between sm:gap-6 sm:p-6">
                            <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm font-medium text-ink">
                                <h2 className="text-xl font-semibold">Dokumenty dla edycji</h2>
                                <select
                                    value={selectedEditionId}
                                    disabled={uploading || deletingId !== null}
                                    onChange={(event) => setSelectedEditionId(event.target.value)}
                                    className="app-select w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:cursor-not-allowed disabled:bg-surface-muted sm:max-w-xl"
                                >
                                    {editions.length === 0 && (
                                        <option value="">Brak dostępnych edycji</option>
                                    )}
                                    {editions.map((edition) => (
                                        <option key={edition.id} value={edition.id}>
                                            {edition.title}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <div className="mt-4 flex shrink-0 items-center justify-between gap-4 sm:mt-0 sm:justify-end">
                                <p className="text-sm text-ink-muted">
                                    {documentCount}{" "}
                                    {documentCount === 1
                                        ? "dokument"
                                        : documentCount < 5 && documentCount > 0
                                          ? "dokumenty"
                                          : "dokumentów"}
                                </p>
                                <Button
                                    text="Dodaj dokument"
                                    icon={<FaPlus />}
                                    disabled={editions.length === 0 || !selectedEditionId}
                                    onClick={openAddModal}
                                />
                            </div>
                        </section>

                        <section>
                            {Object.keys(currentEditionData).length === 0 ? (
                                <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center text-sm text-ink-muted">
                                    Brak dokumentów dla wybranej edycji.
                                </div>
                            ) : (
                                <div className="space-y-5">
                                    {Object.entries(currentEditionData).map(([subpoint, files]) => (
                                        <article
                                            key={subpoint}
                                            className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm"
                                        >
                                            <div className="border-b border-line-subtle bg-canvas px-5 py-4">
                                                <h3 className="font-semibold">{subpoint}</h3>
                                            </div>
                                            <ul className="divide-y divide-line-subtle">
                                                {files.map((pdf) => (
                                                    <li
                                                        key={pdf.id}
                                                        className="flex items-center justify-between gap-4 px-5 py-4"
                                                    >
                                                        <a
                                                            href={resolveApiAssetUrl(pdf.url)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="group flex min-w-0 items-center gap-3 text-sm font-medium text-ink hover:text-brand-text"
                                                        >
                                                            <FaFilePdf className="shrink-0 text-xl text-danger-icon" />
                                                            <span className="min-w-0">
                                                                <span className="block truncate group-hover:underline">
                                                                    {pdf.title || pdf.fileName}
                                                                </span>
                                                                <span className="mt-1 block text-sm font-bold text-ink-muted">
                                                                    PDF
                                                                </span>
                                                                {pdf.description && (
                                                                    <span className="mt-1 block overflow-x-auto whitespace-nowrap text-sm text-ink">
                                                                        {pdf.description}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </a>
                                                        <Button
                                                            variant="danger"
                                                            text={
                                                                <>
                                                                    <FaTrash />
                                                                    <span className="sr-only">
                                                                        Usuń {pdf.title}
                                                                    </span>
                                                                </>
                                                            }
                                                            disabled={deletingId === pdf.id}
                                                            onClick={() =>
                                                                void deletePdf(subpoint, pdf)
                                                            }
                                                            className="shrink-0 px-3"
                                                        />
                                                    </li>
                                                ))}
                                            </ul>
                                        </article>
                                    ))}
                                </div>
                            )}
                        </section>
                    </div>
                )}
            </main>

            <Modal
                isOpen={isAddModalOpen}
                onClose={closeAddModal}
                title="Dodaj dokument"
                maxWidth="lg"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            disabled={uploading}
                            onClick={closeAddModal}
                        />
                        <Button
                            type="submit"
                            form={modalFormId}
                            text={uploading ? "Zapisywanie…" : "Dodaj dokument"}
                            icon={<FaPlus />}
                            disabled={uploading || !selectedEditionId}
                        />
                    </div>
                }
            >
                <form
                    id={modalFormId}
                    onSubmit={(event) => void addEntry(event)}
                    className="min-w-0 space-y-5"
                >
                    <p className="rounded-xl border border-line bg-canvas px-4 py-3 text-sm leading-6 text-ink-secondary">
                        Dokument zostanie dodany do edycji{" "}
                        <strong className="font-semibold text-ink-heading">
                            {selectedEdition?.title ?? "—"}
                        </strong>
                        .
                    </p>

                    {feedback?.tone === "error" && (
                        <p
                            role="alert"
                            className="rounded-xl border px-4 py-3 text-sm leading-6 app-status-danger"
                        >
                            {feedback.message}
                        </p>
                    )}

                    <label className="block text-sm font-medium text-ink">
                        Nazwa pliku
                        <input
                            data-field="Name"
                            data-validation="entity-name"
                            maxLength={NAME_MAX_LENGTH}
                            type="text"
                            value={titleInputValue}
                            onChange={(event) => setTitleInputValue(event.target.value)}
                            placeholder="np. Seria pierwsza"
                            autoFocus
                            disabled={uploading}
                            className="mt-2 block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink shadow-sm outline-none transition placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:cursor-not-allowed disabled:bg-surface-muted"
                            required
                        />
                    </label>
                    <label className="block text-sm font-medium text-ink">
                        Opis pliku (opcjonalnie)
                        <input
                            type="text"
                            value={descriptionInputValue}
                            onChange={(event) => setDescriptionInputValue(event.target.value)}
                            placeholder="np. Zadania pierwszej serii I etapu dla szkół ponadpodstawowych"
                            disabled={uploading}
                            className="mt-2 block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink shadow-sm outline-none transition placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:cursor-not-allowed disabled:bg-surface-muted"
                        />
                    </label>
                    <div className="min-w-0 space-y-2">
                        <p className="text-sm font-medium text-ink">Plik PDF</p>
                        <FileUploader
                            required
                            hasFile={Boolean(selectedFile)}
                            accept="application/pdf,.pdf"
                            label={
                                selectedFile
                                    ? selectedFile.name
                                    : "Kliknij lub przeciągnij plik PDF"
                            }
                            hint="PDF · maksymalnie 10 MB"
                            disabled={uploading}
                            validateFile={validatePdf}
                            onValidationError={(message) =>
                                notifyFeedback({ tone: "error", message })
                            }
                            onFileSelect={(file) => {
                                setSelectedFile(file);
                                notifyFeedback(null);
                            }}
                        />
                    </div>
                </form>
            </Modal>
        </div>
    );
};

export default EditProblemsScreen;
