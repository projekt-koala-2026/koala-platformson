import { useEffect, useMemo, useRef, useState } from "react";
import {
    FaCopy,
    FaEdit,
    FaEye,
    FaEyeSlash,
    FaImage,
    FaPlus,
    FaThumbtack,
    FaTrash,
} from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import HomeKoalaEditor from "../../components/HomeKoalaEditor";
import MarkdownEditor from "../../components/MarkdownEditor";
import MarkdownRenderer from "../../components/MarkdownRenderer";
import Modal from "../../components/Modal";
import Pagination from "../../components/Pagination";
import RecordDates from "../../components/RecordDates";
import SelectListbox from "../../components/SelectListbox";
import { useFeedbackState } from "../../hooks/useFeedbackState";
import { usePaginationScroll } from "../../hooks/usePaginationScroll";
import type { ApiEdition, ApiPost, Edition, Post } from "../../types/models";
import { adaptEdition, adaptPost } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequest, apiRequestResult } from "../../utils/apiFetcher";
import { isAdmin } from "../../utils/authService";
import { validateFields } from "../../utils/formValidation";
import {
    containsEmoji,
    EMOJI_NAME_ERROR,
    isValidEntityName,
    NAME_MAX_LENGTH,
    NAME_RULE_HINT,
} from "../../utils/textValidation";

const POSTS_ENDPOINT = apiEndpoints.posts;

type Feedback = { tone: "success" | "error"; message: string } | null;

const emptyForm = { name: "", title: "", markdownBody: "", editionId: "", isVisible: false };

const pickDefaultEdition = (editions: Edition[]) => {
    return (
        editions.find((edition) => edition.state === "ACTIVE")?.id ??
        editions.find((edition) => edition.state !== "CLOSED")?.id ??
        ""
    );
};

const EditPostScreen = () => {
    const fieldsRef = useRef<HTMLFieldSetElement>(null);
    const navigate = useNavigate();
    const isAdminUser = useMemo(() => isAdmin(), []);
    const [isKoalaEditorOpen, setIsKoalaEditorOpen] = useState(false);
    const [posts, setPosts] = useState<Post[]>([]);
    const [postsPage, setPostsPage] = useState(0);
    const [postsPageSize, setPostsPageSize] = useState(10);
    const [postsTotal, setPostsTotal] = useState(0);
    const [postsLoading, setPostsLoading] = useState(true);
    const [postsError, setPostsError] = useState(false);
    const [postsRevision, setPostsRevision] = useState(0);
    const [searchInput, setSearchInput] = useState("");
    const [postsSearch, setPostsSearch] = useState("");
    const [postNames, setPostNames] = useState<Record<string, string>>({});
    const [postVersions, setPostVersions] = useState<Record<string, number>>({});
    const [rawPosts, setRawPosts] = useState<Record<string, ApiPost>>({});
    const [editions, setEditions] = useState<Edition[]>([]);
    const [creating, setCreating] = useState(false);
    const [preview, setPreview] = useState(false);
    const [editionFilter, setEditionFilter] = useState("");
    const [titleInput, setTitleInput] = useState("");
    const [postsTitle, setPostsTitle] = useState("");
    const [editForm, setEditForm] = useState(emptyForm);
    const [initialEditForm, setInitialEditForm] = useState(emptyForm);
    const [editingPostId, setEditingPostId] = useState<string | null>(null);
    const [copying, setCopying] = useState(false);
    const [editorRevision, setEditorRevision] = useState(0);
    const [expandedPosts, setExpandedPosts] = useState<Set<string>>(() => new Set());
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [visibilityId, setVisibilityId] = useState<string | null>(null);
    const [pinningId, setPinningId] = useState<string | null>(null);
    const busy = saving || deletingId !== null || visibilityId !== null || pinningId !== null;
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<Feedback>(null, "error");

    useEffect(() => {
        let active = true;
        void Promise.all([
            apiListRequest<ApiEdition>(
                `${apiEndpoints.editions}?${firstPage}&States=CLOSED`,
                null,
                "GET",
                navigate
            ),
            apiListRequest<ApiEdition>(
                `${apiEndpoints.editions}?${firstPage}&States=ACTIVE&States=INACTIVE`,
                null,
                "GET",
                navigate
            ),
        ]).then(([pastEditionsData, activeEditionData]) => {
            if (!active) return;
            const editionsData = [...(activeEditionData ?? []), ...(pastEditionsData ?? [])].map(
                adaptEdition
            );
            setEditions(editionsData);
            if (!pastEditionsData || !activeEditionData) {
                setFeedback({ tone: "error", message: "Nie udało się pobrać wszystkich danych." });
            }
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate, setFeedback]);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (searchInput.trim() === postsSearch && titleInput.trim() === postsTitle) return;
            setPostsLoading(true);
            setPostsSearch(searchInput.trim());
            setPostsTitle(titleInput.trim());
            setPostsPage(0);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [searchInput, postsSearch, titleInput, postsTitle]);

    useEffect(() => {
        let active = true;
        void apiRequestResult<ApiPost[]>(
            `${POSTS_ENDPOINT}?PageNumber=${postsPage}&PageSize=${postsPageSize}&Search=${encodeURIComponent(postsSearch)}&Title=${encodeURIComponent(postsTitle)}${editionFilter ? `&EditionId=${encodeURIComponent(editionFilter)}` : ""}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                const total = result.pagination?.totalNumber ?? result.data.length;
                const lastPage = Math.max(0, Math.ceil(total / postsPageSize) - 1);
                if (postsPage > lastPage) {
                    setPostsPage(lastPage);
                    return;
                }
                setPosts(result.data.map(adaptPost));
                setPostsTotal(total);
                setPostNames(Object.fromEntries(result.data.map((post) => [post.id, post.name])));
                setPostVersions(
                    Object.fromEntries(result.data.map((post) => [post.id, post.version]))
                );
                setRawPosts(Object.fromEntries(result.data.map((post) => [post.id, post])));
                setExpandedPosts(new Set());
            } else setPosts([]);
            setPostsError(!result.data);
            setPostsLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate, postsPage, postsPageSize, postsRevision, postsSearch, postsTitle, editionFilter]);

    const refreshPosts = (page = postsPage) => {
        setPostsLoading(true);
        setPostsError(false);
        setPostsPage(page);
        setPostsRevision((revision) => revision + 1);
    };

    const resetForm = () => {
        setEditingPostId(null);
        setCreating(false);
        setEditorRevision((revision) => revision + 1);
    };

    const startCreating = () => {
        if (busy) return;
        const value = { ...emptyForm, editionId: pickDefaultEdition(editions) };
        setEditForm(value);
        setInitialEditForm(value);
        setCopying(false);
        setCreating(true);
        setPreview(false);
        setEditingPostId(null);
        setEditorRevision((revision) => revision + 1);
        notifyFeedback(null);
    };
    const startEditing = (post: Post) => {
        if (busy) return;
        setCopying(false);
        setCreating(false);
        setPreview(false);
        setEditorRevision((revision) => revision + 1);
        const value = {
            name: postNames[post.id] ?? post.title,
            title: post.title,
            markdownBody: post.markdownBody,
            editionId: post.editionId,
            isVisible: post.isVisible,
        };
        setEditForm(value);
        setInitialEditForm(value);
        setEditingPostId(post.id);
        notifyFeedback(null);
    };
    const startCopying = (post: Post) => {
        if (busy) return;
        const value = {
            ...emptyForm,
            markdownBody: post.markdownBody,
            editionId: pickDefaultEdition(editions),
        };
        setCopying(true);
        setCreating(false);
        setPreview(false);
        setEditorRevision((revision) => revision + 1);
        setEditForm(value);
        setInitialEditForm(value);
        setEditingPostId(post.id);
        notifyFeedback(null);
    };
    const closeEditing = () => {
        if (busy) return;
        if (
            JSON.stringify(editForm) !== JSON.stringify(initialEditForm) &&
            !window.confirm("Porzucić niezapisane zmiany?")
        )
            return;
        setEditingPostId(null);
        setCreating(false);
        notifyFeedback(null);
    };

    const savePost = async (markdownBody: string, publish?: boolean) => {
        if (!validateFields(fieldsRef.current)) {
            setPreview(false);
            return;
        }
        if (busy) return;
        const value = editForm;
        const postId = !creating && !copying ? editingPostId : null;
        const title = value.title.trim();
        if (containsEmoji(title) || containsEmoji(value.name)) {
            notifyFeedback({ tone: "error", message: EMOJI_NAME_ERROR });
            return;
        }
        if (!title) {
            notifyFeedback({ tone: "error", message: "Tytuł nie może być pusty." });
            return;
        }
        if (!markdownBody.trim()) {
            notifyFeedback({ tone: "error", message: "Treść wpisu nie może być pusta." });
            return;
        }
        if (!value.editionId) {
            notifyFeedback({ tone: "error", message: "Wybierz edycję konkursu." });
            return;
        }

        const name = value.name.trim();
        if (!isValidEntityName(name)) {
            notifyFeedback({
                tone: "error",
                message: `Nazwa robocza: ${NAME_RULE_HINT}`,
            });
            return;
        }
        const edition = editions.find((item) => item.id === value.editionId);
        if (!edition || (!postId && edition.state === "CLOSED")) {
            notifyFeedback({
                tone: "error",
                message: "Wybierz edycję dostępną dla tego wpisu.",
            });
            return;
        }
        const isVisible = publish ?? value.isVisible;
        if (isVisible && edition.state === "INACTIVE") {
            notifyFeedback({
                tone: "error",
                message: "W nieaktywnej edycji można zapisać tylko ukryty wpis.",
            });
            return;
        }
        setSaving(true);
        notifyFeedback(null);
        const payload = {
            name,
            contentJson: JSON.stringify({ version: "1", title_pl: title, body_pl: markdownBody }),
            editionId: value.editionId,
            isVisible,
            ...(postId ? { version: postVersions[postId] ?? 0 } : {}),
        };
        const endpoint = postId ? `${POSTS_ENDPOINT}/${postId}` : POSTS_ENDPOINT;
        const method = postId ? "PUT" : "POST";
        const { data, error } = await apiRequestResult<ApiPost>(
            endpoint,
            payload,
            method,
            navigate,
            fieldsRef.current
        );

        if (!data) {
            notifyFeedback({
                tone: "error",
                message:
                    error?.message ?? "Nie udało się zapisać wpisu. Formularz został zachowany.",
            });
            setSaving(false);
            return;
        }

        const adapted = adaptPost(data);
        setPostNames((current) => ({ ...current, [data.id]: data.name }));
        setPostVersions((current) => ({ ...current, [data.id]: data.version }));
        setRawPosts((current) => ({ ...current, [data.id]: data }));
        setPosts((current) =>
            postId
                ? current.map((post) => (post.id === postId ? adapted : post))
                : [adapted, ...current]
        );
        notifyFeedback({
            tone: "success",
            message: postId
                ? "Zmiany zostały zapisane."
                : isVisible
                  ? "Wpis został utworzony i opublikowany."
                  : "Wpis został zapisany jako ukryty.",
        });
        resetForm();
        refreshPosts(postId ? postsPage : 0);
        setSaving(false);
    };

    const deletePost = async (post: Post) => {
        if (busy) return;
        if (!window.confirm(`Czy na pewno chcesz usunąć wpis „${post.title}”?`)) return;
        setDeletingId(post.id);
        notifyFeedback(null);
        const { status } = await apiRequestResult(
            `${POSTS_ENDPOINT}/${post.id}`,
            null,
            "DELETE",
            navigate
        );
        if (status !== 200 && status !== 204) {
            notifyFeedback({ tone: "error", message: "Nie udało się usunąć wpisu." });
        } else {
            setPosts((current) => current.filter((item) => item.id !== post.id));
            if (editingPostId === post.id) resetForm();
            notifyFeedback({ tone: "success", message: "Wpis został usunięty." });
            refreshPosts();
        }
        setDeletingId(null);
    };

    const changeVisibility = async (post: Post) => {
        if (busy) return;
        const source = rawPosts[post.id];
        const edition = editions.find((item) => item.id === post.editionId);
        if (!source || !edition) {
            notifyFeedback({
                tone: "error",
                message: "Odśwież listę przed zmianą widoczności wpisu.",
            });
            return;
        }
        if (!post.isVisible && edition.state === "INACTIVE") return;
        setVisibilityId(post.id);
        const { data, error } = await apiRequestResult<ApiPost>(
            `${POSTS_ENDPOINT}/${post.id}`,
            {
                name: source.name,
                editionId: source.editionId,
                contentJson: source.contentJson,
                isVisible: !source.isVisible,
                version: source.version,
            },
            "PUT",
            navigate
        );
        if (data) {
            setPosts((current) =>
                current.map((item) => (item.id === data.id ? adaptPost(data) : item))
            );
            setRawPosts((current) => ({ ...current, [data.id]: data }));
            setPostVersions((current) => ({ ...current, [data.id]: data.version }));
            notifyFeedback({
                tone: "success",
                message: data.isVisible ? "Wpis został opublikowany." : "Wpis został ukryty.",
            });
        } else {
            notifyFeedback({
                tone: "error",
                message: error?.message ?? "Nie udało się zmienić widoczności wpisu.",
            });
            // In particular, refresh a stale version without retrying the update automatically.
            refreshPosts();
        }
        setVisibilityId(null);
    };

    const changePin = async (post: Post) => {
        if (busy) return;
        setPinningId(post.id);
        const result = await apiRequestResult<ApiPost>(
            apiEndpoints.postPin(post.id, !post.isPinned),
            null,
            "PUT",
            navigate
        );
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            if (result.data) {
                const updated = result.data;
                setPosts((current) =>
                    current.map((item) => (item.id === updated.id ? adaptPost(updated) : item))
                );
                setRawPosts((current) => ({ ...current, [updated.id]: updated }));
                setPostVersions((current) => ({ ...current, [updated.id]: updated.version }));
            }
            const isArchived = editions.some(
                (edition) => edition.id === post.editionId && edition.state === "CLOSED"
            );
            notifyFeedback({
                tone: "success",
                message: post.isPinned
                    ? "Wpis został odpięty."
                    : isArchived
                      ? "Wpis będzie wyświetlany na początku listy swojej edycji w Historii."
                      : "Wpis będzie wyświetlany na początku aktualności swojej edycji.",
            });
        } else {
            notifyFeedback({
                tone: "error",
                message:
                    result.error?.code === "KOALA_EDITION_HAS_A_PINNED_POST"
                        ? "Ta edycja ma już przypięty wpis. Odepnij go przed przypięciem kolejnego."
                        : (result.error?.message ?? "Nie udało się zmienić przypięcia wpisu."),
            });
        }
        refreshPosts();
        setPinningId(null);
    };

    const editionTitle = (editionId: string) =>
        editions.find((edition) => edition.id === editionId)?.title ?? "Nieprzypisana";
    const postsNewestFirst = useMemo(
        () =>
            [...posts].sort((first, second) => {
                const pinned = Number(Boolean(second.isPinned)) - Number(Boolean(first.isPinned));
                if (pinned) return pinned;
                const difference = Date.parse(second.createdAt) - Date.parse(first.createdAt);
                return Number.isFinite(difference) ? difference : 0;
            }),
        [posts]
    );

    const renderFields = (
        value: typeof emptyForm,
        onChange: React.Dispatch<React.SetStateAction<typeof emptyForm>>,
        sourceId: string | null
    ) => (
        <fieldset ref={fieldsRef} disabled={busy} className="min-w-0">
            <div className="space-y-5">
                <label className="block text-sm font-medium text-ink">
                    Nazwa robocza *
                    <input
                        data-field="Name"
                        data-validation="entity-name"
                        type="text"
                        value={value.name}
                        required
                        maxLength={NAME_MAX_LENGTH}
                        onChange={(event) =>
                            onChange((current) => ({
                                ...current,
                                name: event.target.value,
                            }))
                        }
                        className="mt-2 w-full rounded-xl border border-line-strong px-3 py-2.5"
                    />
                    <span className="mt-1 block text-xs text-ink-muted">
                        Wewnętrzna nazwa do wyszukiwania w panelu. {NAME_RULE_HINT} Tytuł publiczny
                        wpisz poniżej.
                    </span>
                </label>
                <label className="block text-sm font-medium text-ink">
                    Tytuł *
                    <input
                        data-field="Title"
                        data-validation="no-emoji"
                        required
                        type="text"
                        value={value.title}
                        onChange={(event) =>
                            onChange((current) => ({
                                ...current,
                                title: event.target.value,
                            }))
                        }
                        className="mt-2 w-full rounded-xl border border-line-strong px-3 py-2.5 shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted"
                        placeholder="Tytuł wpisu"
                    />
                </label>
                <label className="block text-sm font-medium text-ink">
                    Edycja *
                    <select
                        data-field="EditionId"
                        required
                        value={value.editionId}
                        onChange={(event) =>
                            onChange((current) => ({
                                ...current,
                                editionId: event.target.value,
                                isVisible:
                                    editions.find((edition) => edition.id === event.target.value)
                                        ?.state === "INACTIVE"
                                        ? false
                                        : current.isVisible,
                            }))
                        }
                        className="app-select mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted"
                    >
                        <option value="">Wybierz edycję konkursu</option>
                        {editions
                            .filter(
                                (edition) =>
                                    edition.state !== "CLOSED" ||
                                    (sourceId &&
                                        posts.find((post) => post.id === sourceId)?.editionId ===
                                            edition.id)
                            )
                            .map((edition) => (
                                <option key={edition.id} value={edition.id}>
                                    {edition.title}
                                </option>
                            ))}
                    </select>
                </label>
                <p className="rounded-xl border border-line bg-canvas p-4 text-sm text-ink-secondary">
                    {editions.find((item) => item.id === value.editionId)?.state === "INACTIVE"
                        ? "Edycja nieaktywna — wpis pozostanie ukryty."
                        : copying || creating
                          ? "Możesz zapisać wpis jako ukryty lub od razu go opublikować."
                          : value.isVisible
                            ? "Wpis jest opublikowany. Zapisanie zmian zachowa jego widoczność."
                            : "Wpis jest ukryty. Możesz go opublikować z listy wpisów."}
                </p>
                <div>
                    <span className="mb-2 block text-sm font-medium text-ink">
                        Treść wpisu (wymagana)
                    </span>
                    <MarkdownEditor
                        required
                        key={`${sourceId ?? "new"}-${editorRevision}`}
                        initialValue={value.markdownBody}
                        onChange={(markdownBody) =>
                            onChange((current) => ({ ...current, markdownBody }))
                        }
                        disabled={busy}
                    />
                </div>
            </div>
        </fieldset>
    );

    const { paginationRef, requestScroll } = usePaginationScroll(postsLoading);
    const renderPagination = (position: "top" | "bottom") => (
        <Pagination
            anchorRef={paginationRef}
            onNavigate={requestScroll}
            position={position}
            onPageSize={(size) => {
                setPostsPageSize(size);
                setPostsPage(0);
                setPostsLoading(true);
            }}
            label="Strony wpisów"
            page={postsPage}
            pageSize={postsPageSize}
            total={postsTotal}
            visibleCount={posts.length}
            onPage={refreshPosts}
            disabled={loading || postsLoading || busy || postsError}
            className={position === "top" ? "mb-4" : "mt-4"}
        />
    );
    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <div className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Treści
                    </p>
                    <h1 className="mt-1 text-3xl font-bold tracking-tight">Zarządzanie wpisami</h1>
                    <p className="mt-2 max-w-3xl text-sm text-ink-secondary">
                        Twórz komunikaty przypisane do konkretnej edycji i sprawdzaj ich wygląd
                        przed publikacją.
                    </p>
                </div>
                <section
                    aria-labelledby="home-illustration-title"
                    className="mb-6 rounded-2xl border border-line bg-surface p-5"
                >
                    <h2 id="home-illustration-title" className="text-xl font-semibold">
                        Ilustracja strony głównej
                    </h2>
                    <p className="mb-4 mt-2 text-sm text-ink-secondary">
                        Wybierz z biblioteki obraz wyświetlany obok nagłówka „Aktualności”.
                    </p>
                    <Button
                        variant="secondary"
                        text="Zmień ilustrację"
                        icon={<FaImage />}
                        onClick={() => setIsKoalaEditorOpen(true)}
                    />
                </section>
                {isKoalaEditorOpen && (
                    <HomeKoalaEditor onClose={() => setIsKoalaEditorOpen(false)} />
                )}

                {feedback && !editingPostId && (
                    <div
                        role="status"
                        className={`mb-6 rounded-xl border px-4 py-3 text-sm ${feedback.tone === "success" ? "app-status-success" : "app-status-danger"}`}
                    >
                        {feedback.message}
                    </div>
                )}

                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-semibold">Wpisy ({postsTotal})</h2>
                    <Button
                        text="Dodaj wpis"
                        icon={<FaPlus />}
                        onClick={startCreating}
                        disabled={
                            loading || busy || !editions.some((item) => item.state !== "CLOSED")
                        }
                        title={
                            !loading && !editions.some((item) => item.state !== "CLOSED")
                                ? "Do utworzenia wpisu potrzebna jest aktywna lub nieaktywna edycja."
                                : undefined
                        }
                    />
                </div>
                <fieldset
                    disabled={busy || loading}
                    className="mb-6 grid min-w-0 gap-4 rounded-2xl border border-line bg-surface p-5 md:grid-cols-3"
                >
                    <div className="min-w-0">
                        <p id="post-filter-edition" className="mb-2 text-sm font-medium">
                            Edycja
                        </p>
                        <SelectListbox
                            value={editionFilter}
                            options={[
                                { value: "", label: "Wszystkie edycje" },
                                ...editions.map((item) => ({ value: item.id, label: item.title })),
                            ]}
                            onChange={(value) => {
                                setEditionFilter(value);
                                setPostsPage(0);
                                setPostsLoading(true);
                            }}
                            ariaLabelledBy="post-filter-edition"
                        />
                    </div>
                    <label className="block min-w-0 text-sm font-medium">
                        Tytuł wpisu
                        <input
                            type="search"
                            value={titleInput}
                            onChange={(event) => setTitleInput(event.target.value)}
                            placeholder="Szukaj po tytule…"
                            className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2.5"
                        />
                    </label>
                    <label className="block min-w-0 text-sm font-medium">
                        Wyszukaj wpis
                        <input
                            type="search"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            placeholder="Szukaj po nazwie roboczej…"
                            className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2.5"
                        />
                    </label>
                </fieldset>
                {renderPagination("top")}
                {loading || postsLoading ? (
                    <p role="status" className="p-4 text-ink-secondary">
                        Ładowanie wpisów…
                    </p>
                ) : postsError ? (
                    <div role="alert" className="app-status-danger rounded-xl border p-4">
                        Nie udało się pobrać wpisów.
                        <Button text="Spróbuj ponownie" onClick={() => refreshPosts()} />
                    </div>
                ) : posts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center text-sm text-ink-muted">
                        {postsSearch || postsTitle || editionFilter
                            ? "Brak wpisów pasujących do wybranych filtrów."
                            : "Brak wpisów."}
                    </div>
                ) : (
                    <section aria-label="Lista wpisów" className="min-w-0 space-y-4">
                        {postsNewestFirst.map((post) => (
                            <article
                                key={post.id}
                                className="admin-record-card rounded-2xl border border-line bg-surface p-5 shadow-sm"
                            >
                                <div className="admin-record-card-header grid items-start gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                            {editionTitle(post.editionId)}
                                        </p>
                                        <h3 className="mt-1 break-words text-lg font-semibold">
                                            {post.title}
                                        </h3>
                                        {post.isPinned && (
                                            <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text">
                                                <FaThumbtack aria-hidden="true" />
                                                Przypięty
                                            </p>
                                        )}
                                        <p className="mt-1 break-words text-xs text-ink-muted">
                                            Nazwa robocza: {postNames[post.id]}
                                        </p>
                                    </div>
                                    <div className="admin-record-card-meta flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                        <span
                                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${post.isVisible ? "bg-brand-soft text-brand-text" : "bg-surface-muted text-ink-secondary"}`}
                                        >
                                            {post.isVisible ? "Widoczny" : "Ukryty"}
                                        </span>
                                        <RecordDates
                                            createdAt={post.createdAt}
                                            updatedAt={post.updatedAt}
                                        />
                                    </div>
                                </div>
                                <div className="mt-4 border-t border-line-subtle pt-4 text-sm">
                                    <div
                                        id={`post-content-${post.id}`}
                                        className={
                                            expandedPosts.has(post.id)
                                                ? ""
                                                : "max-h-40 overflow-hidden"
                                        }
                                    >
                                        <MarkdownRenderer content={post.markdownBody} />
                                    </div>
                                    <button
                                        type="button"
                                        aria-expanded={expandedPosts.has(post.id)}
                                        aria-controls={`post-content-${post.id}`}
                                        onClick={() =>
                                            setExpandedPosts((current) => {
                                                const next = new Set(current);
                                                if (next.has(post.id)) next.delete(post.id);
                                                else next.add(post.id);
                                                return next;
                                            })
                                        }
                                        className="mt-3 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-text hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus"
                                    >
                                        {expandedPosts.has(post.id) ? "Zwiń treść" : "Rozwiń treść"}
                                    </button>
                                </div>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <Button
                                        text={
                                            visibilityId === post.id
                                                ? "Zapisywanie…"
                                                : post.isVisible
                                                  ? "Ukryj"
                                                  : "Opublikuj"
                                        }
                                        icon={post.isVisible ? <FaEyeSlash /> : <FaEye />}
                                        disabled={
                                            busy ||
                                            postsLoading ||
                                            !editions.some((item) => item.id === post.editionId) ||
                                            (!post.isVisible &&
                                                editions.find((item) => item.id === post.editionId)
                                                    ?.state === "INACTIVE")
                                        }
                                        title={
                                            !post.isVisible &&
                                            editions.find((item) => item.id === post.editionId)
                                                ?.state === "INACTIVE"
                                                ? "Publikacja będzie dostępna po rozpoczęciu edycji."
                                                : undefined
                                        }
                                        onClick={() => void changeVisibility(post)}
                                    />
                                    <Button
                                        text={
                                            pinningId === post.id
                                                ? "Zapisywanie…"
                                                : post.isPinned
                                                  ? "Odepnij"
                                                  : "Przypnij"
                                        }
                                        icon={<FaThumbtack />}
                                        variant={post.isPinned ? "selected" : "secondary"}
                                        disabled={busy}
                                        onClick={() => void changePin(post)}
                                        title="W jednej edycji może być przypięty jeden wpis."
                                    />
                                    <Button
                                        text="Utwórz kopię"
                                        icon={<FaCopy />}
                                        disabled={
                                            busy ||
                                            !editions.some((item) => item.state !== "CLOSED")
                                        }
                                        onClick={() => startCopying(post)}
                                        title={
                                            !editions.some((item) => item.state !== "CLOSED")
                                                ? "Do utworzenia kopii potrzebna jest aktywna lub nieaktywna edycja."
                                                : undefined
                                        }
                                    />
                                    <Button
                                        text="Edytuj"
                                        icon={<FaEdit />}
                                        disabled={busy}
                                        onClick={() => startEditing(post)}
                                        className="px-3"
                                    />
                                    {isAdminUser && (
                                        <Button
                                            variant="danger"
                                            text="Usuń"
                                            icon={<FaTrash />}
                                            disabled={busy}
                                            onClick={() => void deletePost(post)}
                                            className="px-3"
                                        />
                                    )}
                                </div>
                            </article>
                        ))}
                    </section>
                )}
                {renderPagination("bottom")}
            </main>
            <Modal
                isOpen={editingPostId !== null || creating}
                onClose={closeEditing}
                title={creating ? "Dodaj wpis" : copying ? "Utwórz kopię wpisu" : "Edytuj wpis"}
                maxWidth="xl"
                footer={
                    <div className="flex flex-wrap justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            disabled={busy}
                            onClick={closeEditing}
                        />
                        <Button
                            variant="secondary"
                            text={preview ? "Wróć do edytora" : "Podgląd"}
                            icon={<FaEye />}
                            onClick={() => setPreview((value) => !value)}
                            disabled={busy}
                        />
                        <Button
                            text={
                                saving
                                    ? "Zapisywanie…"
                                    : creating
                                      ? "Zapisz jako ukryty"
                                      : copying
                                        ? "Zapisz kopię jako ukrytą"
                                        : "Zapisz zmiany"
                            }
                            disabled={busy || (copying && !editForm.editionId)}
                            onClick={() =>
                                void savePost(
                                    editForm.markdownBody,
                                    creating || copying ? false : undefined
                                )
                            }
                        />
                        {(creating || copying) && (
                            <Button
                                text={creating ? "Opublikuj" : "Opublikuj kopię"}
                                icon={<FaEye />}
                                disabled={
                                    busy ||
                                    editions.find((item) => item.id === editForm.editionId)
                                        ?.state !== "ACTIVE"
                                }
                                onClick={() => void savePost(editForm.markdownBody, true)}
                            />
                        )}
                    </div>
                }
            >
                {feedback?.tone === "error" && (
                    <p role="alert" className="app-status-danger mb-5 rounded-xl border p-3">
                        {feedback.message}
                    </p>
                )}
                {copying && (
                    <p className="mb-4 text-sm text-ink-secondary">
                        Treść została skopiowana. Nadaj kopii nową nazwę roboczą i tytuł, sprawdź
                        edycję i wprowadź potrzebne poprawki. Oryginał pozostanie bez zmian.
                    </p>
                )}
                <div hidden={preview}>
                    {renderFields(editForm, setEditForm, copying ? null : editingPostId)}
                </div>
                {preview && (
                    <article
                        aria-label="Podgląd wpisu"
                        className="min-w-0 rounded-2xl border border-line bg-surface p-5 sm:p-6"
                    >
                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                            {editionTitle(editForm.editionId)}
                        </p>
                        <h2 className="mt-2 break-words text-2xl font-bold">
                            {editForm.title.trim() || "Tytuł wpisu"}
                        </h2>
                        <p className="mt-2 text-xs text-ink-muted">Podgląd niezapisanych zmian</p>
                        <div className="mt-6 border-t border-line-subtle pt-5">
                            {editForm.markdownBody.trim() ? (
                                <MarkdownRenderer content={editForm.markdownBody} />
                            ) : (
                                <p>Podgląd treści pojawi się tutaj.</p>
                            )}
                        </div>
                    </article>
                )}
            </Modal>
        </div>
    );
};

export default EditPostScreen;
