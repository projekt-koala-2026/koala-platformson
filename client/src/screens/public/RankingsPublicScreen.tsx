import { useNavigate } from "react-router-dom";
import Button from "../../components/Button";
import KoalaIllustration from "../../components/KoalaIllustration";
import PublicFooter from "../../components/PublicFooter";
import PublicHeader from "../../components/PublicHeader";
import RankingResults from "../../components/RankingResults";
import SelectListbox from "../../components/SelectListbox";
import { useRankingBrowser } from "../../hooks/useRankingBrowser";
import { useLanguage } from "../../utils/languageService";

export default function RankingsPublicScreen() {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const browser = useRankingBrowser(true);
    return (
        <div className="flex min-h-screen flex-col bg-canvas">
            <PublicHeader navigate={navigate} />
            <main className="app-public-page">
                <header className="mb-8 flex items-start justify-between gap-4 sm:gap-8">
                    <div>
                        <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                            {t("Sprawdź wyniki poszczególnych serii i sumę I etapu konkursu.")}
                        </p>
                        <h1 className="mt-2 text-3xl font-bold text-ink-heading">
                            {t("Wyniki I etapu")}
                        </h1>
                    </div>
                    <KoalaIllustration
                        src={`${import.meta.env.BASE_URL}images/koala/koala_mis2d.png`}
                    />
                </header>
                <section
                    className={`mb-6 grid gap-4 rounded-2xl border border-line bg-surface p-5 ${browser.rankings.length > 0 ? "sm:grid-cols-2" : ""}`}
                >
                    <div>
                        <p
                            id="public-ranking-edition"
                            className="mb-2 text-sm font-semibold text-ink-heading"
                        >
                            {t("Edycja")}
                        </p>
                        <SelectListbox
                            value={browser.editionId}
                            options={browser.editions.map((e) => ({ value: e.id, label: e.name }))}
                            onChange={browser.chooseEdition}
                            ariaLabelledBy="public-ranking-edition"
                        />
                    </div>
                    {browser.rankings.length > 0 && (
                        <div>
                            <p
                                id="public-ranking-name"
                                className="mb-2 text-sm font-semibold text-ink-heading"
                            >
                                {t("Ranking serii lub suma I etapu")}
                            </p>
                            <SelectListbox
                                value={browser.rankingId}
                                options={browser.rankings.map((r) => ({
                                    value: r.rankingId,
                                    label: r.etap1SeriesId
                                        ? r.name
                                        : `${t("Suma I etapu")} · ${t(r.tier === "TIER_1" ? "szkoły podstawowe" : "szkoły ponadpodstawowe")}`,
                                }))}
                                onChange={browser.chooseRanking}
                                ariaLabelledBy="public-ranking-name"
                            />
                        </div>
                    )}
                </section>
                {browser.error ? (
                    <div role="alert" className="app-status-warning mb-6 rounded-xl border p-4">
                        {browser.error}
                        <Button text={t("Spróbuj ponownie")} onClick={browser.refresh} />
                    </div>
                ) : browser.loading ? (
                    <p role="status" className="py-6 text-ink-secondary">
                        {t("Ładowanie wyników…")}
                    </p>
                ) : !browser.ranking ? (
                    <p className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center text-ink-muted">
                        {t("Brak opublikowanych rankingów w wybranej edycji.")}
                    </p>
                ) : (
                    <section>
                        <h2 className="text-xl font-semibold text-ink-heading">
                            {browser.ranking.name}
                        </h2>
                        <p className="mb-4 mt-2 text-sm text-ink-secondary">
                            {browser.ranking.etap1SeriesId
                                ? t("Wyniki serii I etapu.")
                                : t("Łączne wyniki serii I etapu.")}{" "}
                            {t(
                                "Kolumna awansu pokazuje kwalifikację oznaczoną przez organizatorów w tym rankingu."
                            )}
                        </p>
                        {browser.ownPointsCensored && (
                            <p
                                role="status"
                                className="app-status-warning my-4 rounded-xl border p-4"
                            >
                                {t(
                                    "Punkty Twojej drużyny są ukryte w tym rankingu. Skontaktuj się z organizatorami, jeśli potrzebujesz wyjaśnienia."
                                )}
                            </p>
                        )}
                        <RankingResults
                            paginationRef={browser.paginationRef}
                            onNavigate={browser.requestScroll}
                            rows={browser.rows}
                            total={browser.total}
                            page={browser.page}
                            pageSize={browser.pageSize}
                            onPageSize={browser.changePageSize}
                            onPage={browser.setPage}
                        />
                    </section>
                )}
            </main>
            <PublicFooter />
        </div>
    );
}
