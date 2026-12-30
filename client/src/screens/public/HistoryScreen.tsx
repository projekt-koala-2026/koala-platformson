import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import KoalaIllustration from "../../components/KoalaIllustration";
import MarkdownRenderer from "../../components/MarkdownRenderer";
import PublicFooter from "../../components/PublicFooter";
import PublicHeader from "../../components/PublicHeader";
import RecordDates from "../../components/RecordDates";
import type { ApiEdition, ApiPost, ApiStaticPage, Edition, Post } from "../../types/models";
import { adaptEdition, adaptPost, staticPageMarkdown } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequest } from "../../utils/apiFetcher";
import { useLanguage } from "../../utils/languageService";

const HistoryScreen = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [history, setHistory] = useState("");
    const [historyUpdatedAt, setHistoryUpdatedAt] = useState<string | null>(null);
    const [editions, setEditions] = useState<Edition[]>([]);
    const [posts, setPosts] = useState<Post[]>([]);
    const [selectedEditionId, setSelectedEditionId] = useState("");
    const [loading, setLoading] = useState(true);
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
        let active = true;
        void Promise.all([
            apiListRequest<ApiStaticPage>(apiEndpoints.staticPages, null, "GET", navigate),
            apiListRequest<ApiEdition>(
                `${apiEndpoints.editions}?${firstPage}&States=CLOSED`,
                null,
                "GET",
                navigate
            ),
            apiListRequest<ApiPost>(
                `${apiEndpoints.posts}?${firstPage}&ShowHidden=false`,
                null,
                "GET",
                navigate
            ),
        ]).then(([staticPages, editionData, postData]) => {
            if (!active) return;
            const historyPage = staticPages?.find((item) => item.name === "HISTORY_PAGE");
            const pastEditions = (editionData ?? [])
                .map(adaptEdition)
                .filter((edition) => edition.state === "CLOSED")
                .sort(
                    (first, second) =>
                        new Date(second.endDate).getTime() - new Date(first.endDate).getTime()
                );
            setHistory(staticPageMarkdown(historyPage));
            setHistoryUpdatedAt(historyPage?.updatedAt ?? null);
            setEditions(pastEditions);
            setPosts((postData ?? []).map(adaptPost));
            setSelectedEditionId(pastEditions[0]?.id ?? "");
            setHasError(!historyPage || !editionData || !postData);
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate]);

    const selectedPosts = useMemo(
        () =>
            posts
                .filter((post) => post.editionId === selectedEditionId)
                .sort(
                    (first, second) =>
                        Number(Boolean(second.isPinned)) - Number(Boolean(first.isPinned)) ||
                        new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()
                ),
        [posts, selectedEditionId]
    );

    return (
        <div className="flex min-h-screen flex-col bg-canvas">
            <PublicHeader navigate={navigate} />
            <main className="app-public-page">
                <header className="mb-8 flex items-start justify-between gap-4 sm:gap-8">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold uppercase tracking-wider text-brand-text">
                            {t("O konkursie")}
                        </p>
                        <h1 className="mt-2 text-3xl font-bold text-ink-heading">
                            {t("Historia")}
                        </h1>
                        <RecordDates
                            updatedAt={historyUpdatedAt}
                            className="mt-4"
                            dateOnly
                            variant="badge"
                            translateStaticLabels
                        />
                    </div>
                    <KoalaIllustration
                        src={`${import.meta.env.BASE_URL}images/koala/koala_mis2d.png`}
                    />
                </header>

                {hasError && (
                    <p
                        role="status"
                        className="mb-5 rounded-xl border px-4 py-3 text-sm app-status-warning"
                    >
                        {t(
                            "Nie udało się pobrać wszystkich danych. Część strony może być niedostępna."
                        )}
                    </p>
                )}

                <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
                    <div>
                        {loading ? (
                            <p className="text-sm text-ink-muted">{t("Ładowanie historii…")}</p>
                        ) : history.trim() ? (
                            <>
                                <MarkdownRenderer content={history} />
                            </>
                        ) : (
                            <p className="text-sm text-ink-muted">
                                {t("Historia konkursu nie została jeszcze opublikowana.")}
                            </p>
                        )}
                    </div>
                </section>

                <section className="mt-10" aria-labelledby="archive-heading">
                    <h2 id="archive-heading" className="text-xl font-semibold text-ink-heading">
                        {t("Wpisy z poprzednich edycji")}
                    </h2>
                    {loading ? (
                        <p className="mt-4 text-sm text-ink-muted">{t("Ładowanie archiwum…")}</p>
                    ) : editions.length === 0 ? (
                        <div className="mt-4 rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center text-sm text-ink-muted">
                            {t("Brak zakończonych edycji konkursu.")}
                        </div>
                    ) : (
                        <>
                            <div
                                className="mt-4 flex gap-2 overflow-x-auto rounded-xl bg-surface-subtle p-1"
                                role="tablist"
                                aria-label={t("Edycje konkursu")}
                            >
                                {editions.map((edition) => {
                                    const isSelected = selectedEditionId === edition.id;
                                    return (
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={isSelected}
                                            key={edition.id}
                                            onClick={() => setSelectedEditionId(edition.id)}
                                            className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-focus ${
                                                isSelected
                                                    ? "bg-surface text-brand-text-strong shadow-sm"
                                                    : "text-ink-secondary hover:text-ink-heading"
                                            }`}
                                        >
                                            {edition.title}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="mt-6 space-y-4" role="tabpanel">
                                {selectedPosts.length === 0 ? (
                                    <p className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center text-sm text-ink-muted">
                                        {t("Brak wpisów dla tej edycji.")}
                                    </p>
                                ) : (
                                    selectedPosts.map((post) => (
                                        <article
                                            key={post.id}
                                            className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
                                        >
                                            {post.isPinned && (
                                                <p className="mb-2 inline-flex rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text">
                                                    {t("Przypięty")}
                                                </p>
                                            )}
                                            <h3 className="mt-2 break-words text-xl font-semibold text-ink-heading">
                                                {post.title}
                                            </h3>
                                            <RecordDates
                                                createdAt={post.createdAt}
                                                updatedAt={post.updatedAt}
                                                className="mt-1"
                                                dateOnly
                                                translateStaticLabels
                                            />
                                            <div className="mt-4">
                                                <MarkdownRenderer content={post.markdownBody} />
                                            </div>
                                        </article>
                                    ))
                                )}
                            </div>
                        </>
                    )}
                </section>
            </main>
            <PublicFooter />
        </div>
    );
};

export default HistoryScreen;
