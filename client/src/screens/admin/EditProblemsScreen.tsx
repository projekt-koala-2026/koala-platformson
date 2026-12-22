import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { FaEdit, FaFilePdf, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import FileUploader from "../../components/FileUploader";
import ImagePicker from "../../components/ImagePicker";
import Modal from "../../components/Modal";
import RecordDates from "../../components/RecordDates";
import SelectListbox from "../../components/SelectListbox";
import { useFeedbackState } from "../../hooks/useFeedbackState";
import type {
    ApiEdition,
    ApiPublicFile,
    ApiStaticPage,
    Edition,
    ManagedFile,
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

const isUsedFromLibrary = (archive: ProblemsByEdition, id: string) =>
    Object.values(archive).some((groups) =>
        Object.values(groups).some((files) => files.some((file) => file.libraryFileId === id))
    );

const archiveEntry = (
    file: ManagedFile,
    title: string,
    description: string,
    referenceId?: string
): ProblemFile => ({
    id: referenceId ?? file.id,
    ...(referenceId ? { libraryFileId: file.id } : {}),
    title,
    fileName: file.filePath.split("/").pop() || file.title,
    url: file.filePath,
    description: description || undefined,
});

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
    const groupLabelId = useId();

    const navigate = useNavigate();
    const canEdit = useMemo(() => isAdmin() || isEditor(), []);
    const [editions, setEditions] = useState<Edition[]>([]);
    const [selectedEditionId, setSelectedEditionId] = useState("");
    const [allProblemsData, setAllProblemsData] = useState<ProblemsByEdition>({});
    const [taskPage, setTaskPage] = useState<ApiStaticPage | null>(null);
    const [groupInputValue, setGroupInputValue] = useState("");
    const [creatingGroup, setCreatingGroup] = useState(false);
    const [titleInputValue, setTitleInputValue] = useState("");
    const [descriptionInputValue, setDescriptionInputValue] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [libraryFile, setLibraryFile] = useState<ManagedFile | null>(null);
    const [showLibrary, setShowLibrary] = useState(false);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<Feedback>(null, "error");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [editingFile, setEditingFile] = useState<ProblemFile | null>(null);
    const [editingGroup, setEditingGroup] = useState("");
    const [pendingArchiveEntry, setPendingArchiveEntry] = useState<ProblemFile | null>(null);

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

    const saveMetadata = async (data: ProblemsByEdition, page = taskPage) => {
        if (!page) return false;
        const { data: response } = await apiRequestResult<ApiStaticPage>(
            `${apiEndpoints.staticPages}/${page.id}`,
            {
                contentJson: JSON.stringify({ version: "1", body_pl: JSON.stringify(data) }),
                version: page.version,
            },
            "PUT",
            navigate
        );
        if (response) setTaskPage(response);
        return response !== null;
    };

    const resetUploadForm = () => {
        setGroupInputValue("");
        setCreatingGroup(false);
        setTitleInputValue("");
        setDescriptionInputValue("");
        setSelectedFile(null);
        setLibraryFile(null);
        setShowLibrary(false);
    };

    const closeAddModal = () => {
        if (uploading) return;
        setIsAddModalOpen(false);
        setEditingFile(null);
        setPendingArchiveEntry(null);
        resetUploadForm();
        if (feedback?.tone === "error") notifyFeedback(null);
    };

    const openAddModal = () => {
        resetUploadForm();
        setCreatingGroup(Object.keys(currentEditionData).length === 0);
        notifyFeedback(null);
        setIsAddModalOpen(true);
    };

    const openEditModal = (group: string, file: ProblemFile) => {
        resetUploadForm();
        notifyFeedback(null);
        setTitleInputValue(file.title || file.fileName);
        setDescriptionInputValue(file.description ?? "");
        setGroupInputValue(group);
        setEditingGroup(group);
        setEditingFile(file);
    };

    const chooseLibraryFile = (file: ManagedFile) => {
        setSelectedFile(null);
        setLibraryFile(file);
        if (!titleInputValue.trim()) setTitleInputValue(file.title);
        if (!editingFile && !descriptionInputValue.trim()) {
            setDescriptionInputValue(file.description ?? "");
        }
        notifyFeedback(null);
        setShowLibrary(false);
    };

    const editEntry = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!editingFile || uploading) return;
        const scope = event.currentTarget;
        const group = groupInputValue.trim();
        const name = titleInputValue.trim();
        const description = descriptionInputValue.trim();
        const fileError = selectedFile && validatePdf(selectedFile);
        if (!isValidEntityName(group) || !isValidEntityName(name) || fileError) {
            notifyFeedback({
                tone: "error",
                message:
                    fileError ||
                    `${!isValidEntityName(group) ? "Nazwa grupy" : "Nazwa dokumentu"}: ${NAME_RULE_HINT}`,
            });
            return;
        }
        setUploading(true);
        notifyFeedback(null);
        try {
            const pages = await apiListRequest<ApiStaticPage>(
                apiEndpoints.staticPages,
                null,
                "GET",
                navigate
            );
            const page = pages?.find((item) => item.name === "TASKS_PAGE");
            if (!page) {
                notifyFeedback({
                    tone: "error",
                    message: "Nie udało się pobrać aktualnej listy dokumentów.",
                });
                return;
            }
            const archive = staticPageProblems(page);
            const groups = new Map(Object.entries(archive[selectedEditionId] ?? {}));
            const oldFiles = groups.get(editingGroup);
            if (!oldFiles?.some((file) => file.id === editingFile.id)) {
                setTaskPage(page);
                setAllProblemsData(archive);
                notifyFeedback({
                    tone: "error",
                    message: "Tego dokumentu nie ma już w wybranej edycji.",
                });
                return;
            }
            let updated = pendingArchiveEntry;
            if (!updated) {
                if (libraryFile) {
                    updated = archiveEntry(libraryFile, name, description, editingFile.id);
                } else if (
                    selectedFile &&
                    (editingFile.libraryFileId || isUsedFromLibrary(archive, editingFile.id))
                ) {
                    const uploaded = await uploadFile(
                        selectedFile,
                        name,
                        "problems",
                        navigate,
                        description || undefined,
                        undefined,
                        scope
                    );
                    if (!uploaded) {
                        notifyFeedback({
                            tone: "error",
                            message: "Nie udało się wysłać pliku PDF.",
                        });
                        return;
                    }
                    updated = archiveEntry(uploaded, name, description);
                } else if (editingFile.libraryFileId) {
                    updated = {
                        ...editingFile,
                        title: name,
                        description: description || undefined,
                    };
                } else {
                    let payload: FormData | { name: string; description: string | null } = {
                        name,
                        description: description || null,
                    };
                    const url = `${apiEndpoints.publicFiles}/${editingFile.id}`;
                    if (selectedFile) {
                        const formData = new FormData();
                        formData.append("Name", name);
                        if (description) formData.append("Description", description);
                        formData.append(
                            "File",
                            selectedFile,
                            selectedFile.name.replace(/\.pdf$/i, ".pdf")
                        );
                        payload = formData;
                    }
                    const result = await apiRequestResult<ApiPublicFile>(
                        selectedFile ? `${url}/file` : url,
                        payload,
                        "PUT",
                        navigate,
                        scope
                    );
                    const legacyLink =
                        !selectedFile && result.error?.code === "KOALA_PUBLIC_FILE_NOT_FOUND";
                    if (!result.data && !legacyLink) {
                        notifyFeedback({
                            tone: "error",
                            message:
                                result.error?.message ?? "Nie udało się zapisać zmian dokumentu.",
                        });
                        return;
                    }
                    updated = {
                        ...editingFile,
                        title: result.data?.name ?? name,
                        description: description || undefined,
                        ...(selectedFile && result.data
                            ? {
                                  fileName: selectedFile.name,
                                  url: `/api/koala/content/${result.data.path}?v=${result.data.version}`,
                              }
                            : {}),
                    };
                }
                setPendingArchiveEntry(updated);
            }
            if (group === editingGroup) {
                groups.set(
                    group,
                    oldFiles.map((file) => (file.id === editingFile.id ? updated : file))
                );
            } else {
                const remaining = oldFiles.filter((file) => file.id !== editingFile.id);
                if (remaining.length) groups.set(editingGroup, remaining);
                else groups.delete(editingGroup);
                groups.set(group, [...(groups.get(group) ?? []), updated]);
            }
            const nextArchive = { ...archive, [selectedEditionId]: Object.fromEntries(groups) };
            if (!(await saveMetadata(nextArchive, page))) {
                notifyFeedback({
                    tone: "error",
                    message:
                        "Nie udało się zaktualizować archiwum. Ponów zapis, aby zsynchronizować wpis z plikiem.",
                });
                return;
            }
            setAllProblemsData(nextArchive);
            resetUploadForm();
            setEditingFile(null);
            setPendingArchiveEntry(null);
            notifyFeedback({ tone: "success", message: "Zapisano zmiany dokumentu." });
        } finally {
            setUploading(false);
        }
    };

    const addEntry = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (uploading) return;
        const group = groupInputValue.trim();
        const title = titleInputValue.trim();
        if (containsEmoji(group) || containsEmoji(title)) {
            setFeedback({ tone: "error", message: EMOJI_NAME_ERROR });
            return;
        }
        if (!selectedEditionId) {
            notifyFeedback({ tone: "error", message: "Wybierz edycję konkursu." });
            return;
        }
        if (!isValidEntityName(group) || !isValidEntityName(title)) {
            notifyFeedback({
                tone: "error",
                message: `${!isValidEntityName(group) ? "Nazwa grupy" : "Nazwa dokumentu"}: ${NAME_RULE_HINT}`,
            });
            return;
        }
        if (!selectedFile && !libraryFile) {
            notifyFeedback({ tone: "error", message: "Wybierz plik PDF." });
            return;
        }
        const description = descriptionInputValue.trim();
        const validationError = selectedFile && validatePdf(selectedFile);
        if (validationError) {
            notifyFeedback({ tone: "error", message: validationError });
            return;
        }

        setUploading(true);
        notifyFeedback(null);
        let uploadError: string | undefined;
        const uploadedFile =
            selectedFile &&
            (await uploadFile(
                selectedFile,
                title,
                "problems",
                navigate,
                description || undefined,
                (message) => {
                    uploadError = message;
                },
                validationScope
            ));
        const source = libraryFile ?? uploadedFile;
        if (!source) {
            notifyFeedback({
                tone: "error",
                message: uploadError ?? "Nie udało się wysłać pliku na serwer.",
            });
            setUploading(false);
            return;
        }

        const newProblem = archiveEntry(
            source,
            title,
            description,
            libraryFile ? crypto.randomUUID() : undefined
        );
        const groups = new Map(Object.entries(allProblemsData[selectedEditionId] ?? {}));
        groups.set(group, [...(groups.get(group) ?? []), newProblem]);
        const updatedData: ProblemsByEdition = {
            ...allProblemsData,
            [selectedEditionId]: Object.fromEntries(groups),
        };

        if (!(await saveMetadata(updatedData))) {
            if (!uploadedFile) {
                notifyFeedback({
                    tone: "error",
                    message: "Nie udało się dodać dokumentu do archiwum.",
                });
                setUploading(false);
                return;
            }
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
        if (pdf.libraryFileId || isUsedFromLibrary(updatedData, pdf.id)) {
            notifyFeedback({ tone: "success", message: "Dokument został usunięty z archiwum." });
            setDeletingId(null);
            return;
        }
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
                                                        <div className="flex shrink-0 flex-wrap justify-end gap-2">
                                                            <Button
                                                                icon={<FaEdit />}
                                                                text={
                                                                    <span className="sr-only">
                                                                        Edytuj{" "}
                                                                        {pdf.title || pdf.fileName}
                                                                    </span>
                                                                }
                                                                title="Edytuj dokument"
                                                                disabled={
                                                                    uploading || deletingId !== null
                                                                }
                                                                onClick={() =>
                                                                    openEditModal(subpoint, pdf)
                                                                }
                                                                className="px-3"
                                                            />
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
                                                                disabled={
                                                                    uploading || deletingId !== null
                                                                }
                                                                onClick={() =>
                                                                    void deletePdf(subpoint, pdf)
                                                                }
                                                                className="shrink-0 px-3"
                                                            />
                                                        </div>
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
                isOpen={(isAddModalOpen || editingFile !== null) && !showLibrary}
                onClose={closeAddModal}
                title={editingFile ? "Edytuj dokument" : "Dodaj dokument"}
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
                            text={
                                uploading
                                    ? "Zapisywanie…"
                                    : pendingArchiveEntry
                                      ? "Ponów zapis archiwum"
                                      : editingFile
                                        ? "Zapisz zmiany"
                                        : "Dodaj dokument"
                            }
                            icon={editingFile ? undefined : <FaPlus />}
                            disabled={uploading || !selectedEditionId}
                        />
                    </div>
                }
            >
                <form
                    id={modalFormId}
                    onSubmit={(event) => void (editingFile ? editEntry(event) : addEntry(event))}
                    className="min-w-0 space-y-5"
                >
                    <p className="rounded-xl border border-line bg-canvas px-4 py-3 text-sm leading-6 text-ink-secondary">
                        {editingFile
                            ? "Edytujesz dokument z edycji "
                            : "Dokument zostanie dodany do edycji "}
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

                    <fieldset
                        disabled={uploading || pendingArchiveEntry !== null}
                        className="min-w-0 space-y-2"
                    >
                        <legend id={groupLabelId} className="pb-2 text-sm font-medium text-ink">
                            Grupa dokumentów
                        </legend>
                        <SelectListbox
                            ariaLabelledBy={groupLabelId}
                            value={
                                creatingGroup
                                    ? "new"
                                    : groupInputValue
                                      ? `group:${groupInputValue}`
                                      : ""
                            }
                            options={[
                                { value: "", label: "Wybierz grupę" },
                                ...Object.keys(currentEditionData).map((group) => ({
                                    value: `group:${group}`,
                                    label: group,
                                })),
                                { value: "new", label: "Utwórz nową grupę" },
                            ]}
                            onChange={(value) => {
                                setCreatingGroup(value === "new");
                                setGroupInputValue(
                                    value.startsWith("group:") ? value.slice("group:".length) : ""
                                );
                            }}
                        />
                        {creatingGroup && (
                            <label className="block text-sm font-medium text-ink">
                                Nazwa nowej grupy
                                <input
                                    data-validation="entity-name"
                                    value={groupInputValue}
                                    onChange={(event) => setGroupInputValue(event.target.value)}
                                    maxLength={NAME_MAX_LENGTH}
                                    placeholder="np. Etap 1"
                                    className="mt-2 block w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink outline-none focus:ring-2 focus:ring-brand-muted"
                                    required
                                />
                            </label>
                        )}
                    </fieldset>
                    <label className="block text-sm font-medium text-ink">
                        Nazwa dokumentu
                        <input
                            data-field="Name"
                            data-validation="entity-name"
                            maxLength={NAME_MAX_LENGTH}
                            type="text"
                            value={titleInputValue}
                            onChange={(event) => setTitleInputValue(event.target.value)}
                            placeholder="np. Zestaw zadań dla szkół podstawowych"
                            disabled={uploading || pendingArchiveEntry !== null}
                            className="mt-2 block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink shadow-sm outline-none transition placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:cursor-not-allowed disabled:bg-surface-muted"
                            required
                        />
                    </label>
                    <label className="block text-sm font-medium text-ink">
                        Opis dokumentu (opcjonalnie)
                        <input
                            type="text"
                            value={descriptionInputValue}
                            onChange={(event) => setDescriptionInputValue(event.target.value)}
                            placeholder="np. Zadania pierwszej serii I etapu dla szkół ponadpodstawowych"
                            disabled={uploading || pendingArchiveEntry !== null}
                            className="mt-2 block w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink shadow-sm outline-none transition placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:cursor-not-allowed disabled:bg-surface-muted"
                        />
                    </label>
                    <div className="min-w-0 space-y-2">
                        <p className="text-sm font-medium text-ink">
                            {editingFile ? "Podmień PDF (opcjonalnie)" : "Plik PDF"}
                        </p>
                        {editingFile && (
                            <a
                                className="inline-flex text-sm text-brand-text underline"
                                href={resolveApiAssetUrl(
                                    pendingArchiveEntry?.url ?? editingFile.url
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Otwórz aktualny PDF
                            </a>
                        )}
                        <FileUploader
                            required={!editingFile && !libraryFile}
                            hasFile={Boolean(selectedFile)}
                            accept="application/pdf,.pdf"
                            label={
                                selectedFile
                                    ? selectedFile.name
                                    : "Kliknij lub przeciągnij plik PDF"
                            }
                            hint="PDF · maksymalnie 10 MB"
                            disabled={uploading || pendingArchiveEntry !== null}
                            validateFile={validatePdf}
                            onValidationError={(message) =>
                                notifyFeedback({ tone: "error", message })
                            }
                            onFileSelect={(file) => {
                                setSelectedFile(file);
                                setLibraryFile(null);
                                notifyFeedback(null);
                            }}
                        />
                        <Button
                            variant="secondary"
                            text="Wybierz PDF z biblioteki"
                            disabled={uploading || pendingArchiveEntry !== null}
                            onClick={() => setShowLibrary(true)}
                        />
                        {libraryFile && (
                            <p className="break-words text-sm text-ink-secondary">
                                PDF z biblioteki: <strong>{libraryFile.title}</strong>
                            </p>
                        )}
                        {editingFile && (selectedFile || libraryFile) && !pendingArchiveEntry && (
                            <Button
                                variant="secondary"
                                text="Zostaw dotychczasowy PDF"
                                disabled={uploading}
                                onClick={() => {
                                    setSelectedFile(null);
                                    setLibraryFile(null);
                                }}
                            />
                        )}
                    </div>
                </form>
            </Modal>
            <Modal
                isOpen={showLibrary}
                onClose={() => setShowLibrary(false)}
                title="Wybierz PDF z biblioteki"
                maxWidth="xl"
            >
                <ImagePicker navigate={navigate} documentsOnly onSelect={chooseLibraryFile} />
            </Modal>
        </div>
    );
};

export default EditProblemsScreen;
