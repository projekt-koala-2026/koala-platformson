import { useEffect, useMemo, useState } from "react";
import { FaCopy, FaEdit, FaEye, FaEyeSlash, FaSave, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import MarkdownEditor from "../../components/MarkdownEditor";
import MarkdownRenderer from "../../components/MarkdownRenderer";
import Modal from "../../components/Modal";
import Pagination from "../../components/Pagination";
import RecordDates from "../../components/RecordDates";
import { useFeedbackState } from "../../hooks/useFeedbackState";
import type { ApiEdition, ApiPost, Edition, Post } from "../../types/models";
import { adaptEdition, adaptPost } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequest, apiRequestResult } from "../../utils/apiFetcher";
import { isAdmin } from "../../utils/authService";
import { containsEmoji, EMOJI_NAME_ERROR } from "../../utils/textValidation";

const POSTS_ENDPOINT = apiEndpoints.posts;
const POSTS_PAGE_SIZE = 10;

type Feedback = { tone: "success" | "error"; message: string } | null;
type SidePanel = "preview" | "posts";

const emptyForm = { name: "", title: "", markdownBody: "", editionId: "", isVisible: false };

const pickDefaultEdition = (editions: Edition[]) => {
    return (
        editions.find((edition) => edition.state === "ACTIVE")?.id ??
        editions.find((edition) => edition.state !== "CLOSED")?.id ??
        ""
    );
};

const EditPostScreen = () => {
    const navigate = useNavigate();
    const isAdminUser = useMemo(() => isAdmin(), []);
    const [posts, setPosts] = useState<Post[]>([]);
    const [postsPage, setPostsPage] = useState(0);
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
    const [form, setForm] = useState(emptyForm);
    const [editForm, setEditForm] = useState(emptyForm);
    const [initialEditForm, setInitialEditForm] = useState(emptyForm);
    const [editingPostId, setEditingPostId] = useState<string | null>(null);
    const [copying, setCopying] = useState(false);
    const [editorRevision, setEditorRevision] = useState(0);
    const [sidePanel, setSidePanel] = useState<SidePanel>("preview");
    const [expandedPosts, setExpandedPosts] = useState<Set<string>>(() => new Set());
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [visibilityId, setVisibilityId] = useState<string | null>(null);
    const busy = saving || deletingId !== null || visibilityId !== null;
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
            setForm((current) => ({
                ...current,
                editionId: current.editionId || pickDefaultEdition(editionsData ?? []),
            }));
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
            if (searchInput.trim() === postsSearch) return;
            setPostsLoading(true);
            setPostsSearch(searchInput.trim());
            setPostsPage(0);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [searchInput, postsSearch]);

    useEffect(() => {
        let active = true;
        void apiRequestResult<ApiPost[]>(
            `${POSTS_ENDPOINT}?PageNumber=${postsPage}&PageSize=${POSTS_PAGE_SIZE}&Search=${encodeURIComponent(postsSearch)}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                const total = result.pagination?.totalNumber ?? result.data.length;
                const lastPage = Math.max(0, Math.ceil(total / POSTS_PAGE_SIZE) - 1);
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
    }, [navigate, postsPage, postsRevision, postsSearch]);

    const refreshPosts = (page = postsPage) => {
        setPostsLoading(true);
        setPostsError(false);
        setPostsPage(page);
        setPostsRevision((revision) => revision + 1);
    };

    const resetForm = () => {
        setEditingPostId(null);
        setForm({ ...emptyForm, editionId: pickDefaultEdition(editions) });
        setEditorRevision((revision) => revision + 1);
    };

    const startEditing = (post: Post) => {
        if (busy) return;
        setCopying(false);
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
        notifyFeedback(null);
    };

    const savePost = async (markdownBody: string, editing = false, publish?: boolean) => {
        if (busy) return;
        const value = editing ? editForm : form;
        const postId = editing && !copying ? editingPostId : null;
        const title = value.title.trim();
        if (containsEmoji(title) || containsEmoji(value.name)) {
            setFeedback({ tone: "error", message: EMOJI_NAME_ERROR });
            return;
        }
        if (title.length < 3 || title.length > 200) {
            notifyFeedback({ tone: "error", message: "Tytuł musi mieć od 3 do 200 znaków." });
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
        if (!name || name.length > 50 || !/^[\p{L}\s-]+$/u.test(name)) {
            notifyFeedback({
                tone: "error",
                message:
                    "Podaj nazwę roboczą: maksymalnie 50 znaków, tylko litery, spacje lub łączniki.",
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
            navigate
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
        if (editing) setEditingPostId(null);
        else resetForm();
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

    const editionTitle = (editionId: string) =>
        editions.find((edition) => edition.id === editionId)?.title ?? "Nieprzypisana";
    const postsNewestFirst = useMemo(
        () =>
            [...posts].sort((first, second) => {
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
        <fieldset disabled={busy} className="min-w-0">
            <div className="space-y-5">
                <label className="block text-sm font-medium text-ink">
                    Nazwa robocza *
                    <input
                        type="text"
                        value={value.name}
                        required
                        maxLength={50}
                        onChange={(event) =>
                            onChange((current) => ({
                                ...current,
                                name: event.target.value,
                            }))
                        }
                        className="mt-2 w-full rounded-xl border border-line-strong px-3 py-2.5"
                    />
                    <span className="mt-1 block text-xs text-ink-muted">
                        Wewnętrzna nazwa do wyszukiwania w panelu: do 50 znaków, tylko litery,
                        spacje i łączniki. Tytuł publiczny wpisz poniżej.
                    </span>
                </label>
                <label className="block text-sm font-medium text-ink">
                    Tytuł *
                    <input
                        type="text"
                        value={value.title}
                        maxLength={200}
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
                        : copying
                          ? "Możesz zapisać kopię jako ukrytą lub od razu ją opublikować."
                          : value.isVisible
                            ? "Wpis jest opublikowany. Zapisanie zmian zachowa jego widoczność."
                            : "Wpis jest ukryty. Możesz go opublikować z listy wpisów."}
                </p>
                <div>
                    <span className="mb-2 block text-sm font-medium text-ink">
                        Treść wpisu (wymagana)
                    </span>
                    <MarkdownEditor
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

                {feedback && !editingPostId && (
                    <div
                        role="status"
                        className={`mb-6 rounded-xl border px-4 py-3 text-sm ${feedback.tone === "success" ? "app-status-success" : "app-status-danger"}`}
                    >
                        {feedback.message}
                    </div>
                )}

                {loading ? (
                    <div className="rounded-2xl border border-line bg-surface p-8 text-center text-ink-muted shadow-sm">
                        Ładowanie wpisów…
                    </div>
                ) : (
                    <div className="grid items-start gap-8 desktop:grid-cols-2">
                        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
                            <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h2 className="text-xl font-semibold">Dodaj wpis</h2>
                                    <p className="mt-1 text-sm text-ink-muted">
                                        Pola oznaczone gwiazdką są wymagane.
                                    </p>
                                </div>
                            </div>

                            <fieldset disabled={busy} className="min-w-0 space-y-5">
                                <label className="block text-sm font-medium text-ink">
                                    Nazwa robocza *
                                    <input
                                        type="text"
                                        required
                                        value={form.name}
                                        maxLength={50}
                                        onChange={(event) =>
                                            setForm((current) => ({
                                                ...current,
                                                name: event.target.value,
                                            }))
                                        }
                                        className="mt-2 w-full rounded-xl border border-line-strong px-3 py-2.5"
                                    />
                                    <span className="mt-1 block text-xs text-ink-muted">
                                        Wewnętrzna nazwa do wyszukiwania w panelu: do 50 znaków,
                                        tylko litery, spacje i łączniki. Tytuł publiczny wpisz
                                        poniżej.
                                    </span>
                                </label>
                                <label className="block text-sm font-medium text-ink">
                                    Tytuł *
                                    <input
                                        type="text"
                                        value={form.title}
                                        maxLength={200}
                                        onChange={(event) =>
                                            setForm((current) => ({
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
                                        value={form.editionId}
                                        onChange={(event) =>
                                            setForm((current) => ({
                                                ...current,
                                                editionId: event.target.value,
                                            }))
                                        }
                                        className="app-select mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted"
                                    >
                                        <option value="">Wybierz edycję konkursu</option>
                                        {editions
                                            .filter((edition) => edition.state !== "CLOSED")
                                            .map((edition) => (
                                                <option key={edition.id} value={edition.id}>
                                                    {edition.title}
                                                </option>
                                            ))}
                                    </select>
                                </label>
                                <p className="text-sm text-ink-secondary">
                                    {editions.find((item) => item.id === form.editionId)?.state ===
                                    "INACTIVE"
                                        ? "Edycja nieaktywna — możesz przygotować ukryty wpis przed jej rozpoczęciem."
                                        : "Zapisz wpis jako ukryty lub opublikuj go od razu."}
                                </p>
                                <div>
                                    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                                        <span className="mb-2 block text-sm font-medium text-ink">
                                            Treść wpisu (wymagana)
                                        </span>
                                        <div className="flex flex-wrap gap-2">
                                            <Button
                                                text={
                                                    saving ? "Zapisywanie…" : "Zapisz jako ukryty"
                                                }
                                                icon={<FaSave />}
                                                onClick={() =>
                                                    void savePost(form.markdownBody, false, false)
                                                }
                                                disabled={busy || !form.editionId}
                                            />
                                            <Button
                                                text="Opublikuj"
                                                icon={<FaEye />}
                                                onClick={() =>
                                                    void savePost(form.markdownBody, false, true)
                                                }
                                                disabled={
                                                    busy ||
                                                    editions.find(
                                                        (item) => item.id === form.editionId
                                                    )?.state !== "ACTIVE"
                                                }
                                            />
                                        </div>
                                    </div>
                                    <MarkdownEditor
                                        key={`${editingPostId ?? "new"}-${editorRevision}`}
                                        initialValue={form.markdownBody}
                                        onChange={(markdownBody) =>
                                            setForm((current) => ({ ...current, markdownBody }))
                                        }
                                        disabled={busy}
                                    />
                                </div>
                            </fieldset>
                        </section>

                        <section className="min-h-0 min-w-0 desktop:sticky desktop:top-24 desktop:flex desktop:max-h-[calc(100dvh-8rem)] desktop:flex-col desktop:overflow-hidden">
                            <div className="mb-4 flex shrink-0 rounded-xl bg-surface-subtle p-1">
                                {(["preview", "posts"] as SidePanel[]).map((panel) => (
                                    <button
                                        key={panel}
                                        type="button"
                                        onClick={() => setSidePanel(panel)}
                                        className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${sidePanel === panel ? "bg-surface text-ink-heading shadow-sm" : "text-ink-secondary hover:text-ink-heading"}`}
                                    >
                                        {panel === "preview" ? "Podgląd" : `Wpisy (${postsTotal})`}
                                    </button>
                                ))}
                            </div>

                            {sidePanel === "posts" && (
                                <label className="mb-4 block shrink-0 text-sm font-medium text-ink">
                                    Wyszukaj wpis
                                    <input
                                        type="search"
                                        value={searchInput}
                                        onChange={(event) => setSearchInput(event.target.value)}
                                        placeholder="Szukaj po nazwie roboczej…"
                                        className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2 text-ink-heading"
                                    />
                                </label>
                            )}
                            {sidePanel === "preview" ? (
                                <article className="min-h-0 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6 desktop:flex-1 desktop:overflow-y-auto desktop:overscroll-contain">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                        {editionTitle(form.editionId)}
                                    </p>
                                    <h2 className="mt-2 break-words text-2xl font-bold">
                                        {form.title.trim() || "Tytuł wpisu"}
                                    </h2>
                                    <p className="mt-2 text-xs text-ink-muted">
                                        {new Date().toLocaleString("pl-PL", {
                                            dateStyle: "long",
                                            timeStyle: "short",
                                        })}
                                    </p>
                                    <div className="mt-6 border-t border-line-subtle pt-5">
                                        {form.markdownBody.trim() ? (
                                            <MarkdownRenderer content={form.markdownBody} />
                                        ) : (
                                            <p className="text-sm text-ink-subtle">
                                                Podgląd treści pojawi się tutaj.
                                            </p>
                                        )}
                                    </div>
                                </article>
                            ) : postsLoading ? (
                                <p role="status" className="p-4 text-ink-secondary">
                                    Ładowanie wpisów…
                                </p>
                            ) : postsError ? (
                                <div
                                    role="alert"
                                    className="app-status-danger rounded-xl border p-4"
                                >
                                    Nie udało się pobrać wpisów.
                                    <Button
                                        text="Spróbuj ponownie"
                                        onClick={() => refreshPosts()}
                                    />
                                </div>
                            ) : posts.length === 0 ? (
                                <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center text-sm text-ink-muted">
                                    {postsSearch
                                        ? "Brak wpisów pasujących do wyszukiwania."
                                        : "Brak wpisów."}
                                </div>
                            ) : (
                                <div
                                    role="region"
                                    aria-label="Lista wpisów"
                                    tabIndex={0}
                                    className="min-h-0 space-y-4 rounded-2xl border border-line bg-canvas p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus desktop:flex-1 desktop:overflow-y-auto desktop:overscroll-contain"
                                >
                                    {postsNewestFirst.map((post) => (
                                        <article
                                            key={post.id}
                                            className="rounded-2xl border border-line bg-surface p-5 shadow-sm"
                                        >
                                            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row">
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                                        {editionTitle(post.editionId)}
                                                    </p>
                                                    <h3 className="mt-1 break-words text-lg font-semibold">
                                                        {post.title}
                                                    </h3>
                                                    <p className="mt-1 break-words text-xs text-ink-muted">
                                                        Nazwa robocza: {postNames[post.id]}
                                                    </p>
                                                    <span
                                                        className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${post.isVisible ? "bg-brand-soft text-brand-text" : "bg-surface-muted text-ink-secondary"}`}
                                                    >
                                                        {post.isVisible ? "Widoczny" : "Ukryty"}
                                                    </span>
                                                    <RecordDates
                                                        createdAt={post.createdAt}
                                                        updatedAt={post.updatedAt}
                                                        className="mt-1"
                                                    />
                                                </div>
                                                <div className="flex shrink-0 flex-wrap gap-2">
                                                    <Button
                                                        text="Edytuj"
                                                        icon={<FaEdit />}
                                                        disabled={busy}
                                                        onClick={() => startEditing(post)}
                                                        className="px-3"
                                                    />
                                                    {isAdminUser && (
                                                        <Button
                                                            text="Usuń"
                                                            icon={<FaTrash />}
                                                            disabled={busy}
                                                            onClick={() => void deletePost(post)}
                                                            className="bg-danger px-3 hover:bg-danger-hover"
                                                        />
                                                    )}
                                                </div>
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
                                                    icon={
                                                        post.isVisible ? <FaEyeSlash /> : <FaEye />
                                                    }
                                                    disabled={
                                                        busy ||
                                                        postsLoading ||
                                                        !editions.some(
                                                            (item) => item.id === post.editionId
                                                        ) ||
                                                        (!post.isVisible &&
                                                            editions.find(
                                                                (item) => item.id === post.editionId
                                                            )?.state === "INACTIVE")
                                                    }
                                                    title={
                                                        !post.isVisible &&
                                                        editions.find(
                                                            (item) => item.id === post.editionId
                                                        )?.state === "INACTIVE"
                                                            ? "Publikacja będzie dostępna po rozpoczęciu edycji."
                                                            : undefined
                                                    }
                                                    onClick={() => void changeVisibility(post)}
                                                />
                                                <Button
                                                    text="Utwórz kopię"
                                                    icon={<FaCopy />}
                                                    disabled={
                                                        busy ||
                                                        !editions.some(
                                                            (item) => item.state !== "CLOSED"
                                                        )
                                                    }
                                                    onClick={() => startCopying(post)}
                                                    title={
                                                        !editions.some(
                                                            (item) => item.state !== "CLOSED"
                                                        )
                                                            ? "Do utworzenia kopii potrzebna jest aktywna lub nieaktywna edycja."
                                                            : undefined
                                                    }
                                                />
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
                                                            if (next.has(post.id))
                                                                next.delete(post.id);
                                                            else next.add(post.id);
                                                            return next;
                                                        })
                                                    }
                                                    className="mt-3 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-text hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus"
                                                >
                                                    {expandedPosts.has(post.id)
                                                        ? "Zwiń treść"
                                                        : "Rozwiń treść"}
                                                </button>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}
                            {sidePanel === "posts" && (
                                <Pagination
                                    label="Strony wpisów"
                                    page={postsPage}
                                    pageSize={POSTS_PAGE_SIZE}
                                    total={postsTotal}
                                    onPage={refreshPosts}
                                    disabled={postsLoading || busy || postsError}
                                    summary={<>{postsTotal} wpisów</>}
                                    className="mt-4 shrink-0"
                                />
                            )}
                        </section>
                    </div>
                )}
            </main>
            <Modal
                isOpen={editingPostId !== null}
                onClose={closeEditing}
                title={copying ? "Utwórz kopię wpisu" : "Edytuj wpis"}
                maxWidth="xl"
                footer={
                    <div className="flex flex-wrap justify-end gap-3">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={closeEditing}
                            className="rounded-xl px-4 py-2 text-ink-secondary hover:bg-surface-muted disabled:opacity-50"
                        >
                            Anuluj
                        </button>
                        <Button
                            text={
                                saving
                                    ? "Zapisywanie…"
                                    : copying
                                      ? "Zapisz kopię jako ukrytą"
                                      : "Zapisz zmiany"
                            }
                            disabled={busy || (copying && !editForm.editionId)}
                            onClick={() =>
                                void savePost(
                                    editForm.markdownBody,
                                    true,
                                    copying ? false : undefined
                                )
                            }
                        />
                        {copying && (
                            <Button
                                text="Opublikuj kopię"
                                icon={<FaEye />}
                                disabled={
                                    busy ||
                                    editions.find((item) => item.id === editForm.editionId)
                                        ?.state !== "ACTIVE"
                                }
                                onClick={() => void savePost(editForm.markdownBody, true, true)}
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
                {renderFields(editForm, setEditForm, copying ? null : editingPostId)}
            </Modal>
        </div>
    );
};

export default EditPostScreen;
