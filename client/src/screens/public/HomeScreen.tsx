import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import KoalaIllustration from "../../components/KoalaIllustration";
import MarkdownRenderer from "../../components/MarkdownRenderer";
import PublicFooter from "../../components/PublicFooter";
import PublicHeader from "../../components/PublicHeader";
import RecordDates from "../../components/RecordDates";
import type { ApiEdition, ApiPost, ApiStaticPage, Edition, Post } from "../../types/models";
import {
    adaptEdition,
    adaptPost,
    defaultHomeKoalaSrc,
    homePageDescription,
    homePageKoalaPath,
    homePageName,
} from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, resolveApiAssetUrl } from "../../utils/apiFetcher";
import { useLanguage } from "../../utils/languageService";

const ACTIVE_EDITION_ENDPOINT = apiEndpoints.activeEdition;

const HomeScreen = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [posts, setPosts] = useState<Post[]>([]);
    const [editions, setEditions] = useState<Edition[]>([]);
    const [loadedAt, setLoadedAt] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [koalaPath, setKoalaPath] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiStaticPage>(apiEndpoints.staticPages, null, "GET").then(
            ({ data }) => {
                if (!active) return;
                const page = data?.find((item) => item.name === homePageName);
                if (page) setKoalaPath(homePageKoalaPath(page));
            }
        );
        void (async () => {
            const editionResult = await apiRequestResult<ApiEdition>(
                ACTIVE_EDITION_ENDPOINT,
                null,
                "GET",
                navigate
            );
            const postsResult = editionResult.data
                ? await apiListRequestResult<ApiPost>(
                      `${apiEndpoints.posts}?${firstPage}&ShowHidden=false&EditionId=${editionResult.data.id}`,
                      null,
                      "GET",
                      navigate
                  )
                : {
                      data: [] as ApiPost[],
                      status: editionResult.status === 404 ? 200 : editionResult.status,
                  };
            if (!active) return;
            const postData = postsResult.data ?? [];
            const editionData = editionResult.data;
            setPosts((postData ?? []).filter((post) => post.isVisible).map(adaptPost));
            setEditions(editionData ? [adaptEdition(editionData)] : []);
            setLoadedAt(Date.now());
            setHasError(
                postsResult.status !== 200 ||
                    (editionResult.status !== 200 && editionResult.status !== 404)
            );
            setLoading(false);
        })();
        return () => {
            active = false;
        };
    }, [navigate]);

    const visiblePosts = useMemo(() => {
        const editionsById = new Map(editions.map((edition) => [edition.id, edition]));
        return posts
            .filter((post) => {
                const edition = editionsById.get(post.editionId);
                if (!edition) return false;
                return loadedAt !== null && edition.state === "ACTIVE";
            })
            .sort(
                (first, second) =>
                    Number(Boolean(second.isPinned)) - Number(Boolean(first.isPinned)) ||
                    new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()
            );
    }, [editions, loadedAt, posts]);

    const editionNames = useMemo(
        () => new Map(editions.map((edition) => [edition.id, edition.title])),
        [editions]
    );

    return (
        <div className="flex min-h-screen flex-col bg-canvas">
            <PublicHeader navigate={navigate} />
            <main className="app-public-page">
                <header className="mb-8 flex items-start justify-between gap-4 sm:gap-8">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold uppercase tracking-wider text-brand-text">
                            {t(homePageDescription)}
                        </p>
                        <h1 className="mt-2 text-3xl font-bold text-ink-heading">
                            {t("Aktualności")}
                        </h1>
                    </div>
                    <KoalaIllustration
                        src={koalaPath ? resolveApiAssetUrl(koalaPath) : defaultHomeKoalaSrc}
                        fallbackSrc={defaultHomeKoalaSrc}
                    />
                </header>

                {hasError && (
                    <p
                        role="status"
                        className="mb-5 rounded-xl border px-4 py-3 text-sm app-status-warning"
                    >
                        {t(
                            "Nie udało się pobrać wszystkich danych. Wyświetlana lista może być niepełna."
                        )}
                    </p>
                )}

                <section aria-label={t("Aktualności konkursu")} className="space-y-5">
                    {loading ? (
                        <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-ink-muted shadow-sm">
                            {t("Ładowanie aktualności…")}
                        </div>
                    ) : visiblePosts.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-10 text-center">
                            <h2 className="text-lg font-semibold text-ink-strong">
                                {t("Brak aktualności")}
                            </h2>
                            <p className="mt-2 text-sm text-ink-muted">
                                {editions.length === 0
                                    ? t("Nie rozpoczęto jeszcze aktywnej edycji konkursu.")
                                    : t(
                                          "Dla trwającej edycji nie opublikowano jeszcze żadnych wiadomości."
                                      )}
                            </p>
                        </div>
                    ) : (
                        visiblePosts.map((post) => (
                            <article
                                key={post.id}
                                className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8"
                            >
                                {post.isPinned && (
                                    <p className="mb-4 inline-flex rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text">
                                        {t("Przypięty")}
                                    </p>
                                )}
                                <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                    {editionNames.get(post.editionId) ?? t("Aktualność")}
                                </p>

                                <h2 className="mt-2 break-words text-xl font-semibold text-ink-heading">
                                    {post.title}
                                </h2>
                                <RecordDates
                                    createdAt={post.createdAt}
                                    updatedAt={post.updatedAt}
                                    className="mt-1"
                                    dateOnly
                                    translateStaticLabels
                                />
                                <div className="mt-5">
                                    <MarkdownRenderer content={post.markdownBody} />
                                </div>
                            </article>
                        ))
                    )}
                </section>
            </main>
            <PublicFooter />
        </div>
    );
};

export default HomeScreen;
