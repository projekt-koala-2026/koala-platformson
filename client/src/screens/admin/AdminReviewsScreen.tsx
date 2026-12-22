import { useEffect, useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import Modal from "../../components/Modal";
import Pagination from "../../components/Pagination";
import SelectListbox from "../../components/SelectListbox";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import { usePaginationScroll } from "../../hooks/usePaginationScroll";
import type { ApiAdminTaskReview, ApiEdition, ApiSubedition, ApiTeam } from "../../types/models";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../../utils/apiFetcher";

const scoreLabel = (score: boolean | null) =>
    score === null ? "Brak oceny" : score ? "Poprawna" : "Niepoprawna";
const states = {
    UNANSWERED: "Nie przesłano odpowiedzi",
    SUBMITTED: "Oczekuje na komplet ocen",
    CONFLICT: "Rozbieżne oceny",
    PASS: "Poprawna",
    FAIL: "Niepoprawna",
};

export default function AdminReviewsScreen() {
    const navigate = useNavigate();
    const formId = useId();
    const notify = useFeedbackNotifier<{
        tone: "error" | "success" | "warning";
        message: string;
    }>();
    const [editions, setEditions] = useState<ApiEdition[]>([]);
    const [editionId, setEditionId] = useState("");
    const [series, setSeries] = useState<ApiSubedition[]>([]);
    const [teams, setTeams] = useState<ApiTeam[]>([]);
    const [seriesId, setSeriesId] = useState("");
    const [teamId, setTeamId] = useState("");
    const [contextKey, setContextKey] = useState("");
    const [bootLoading, setBootLoading] = useState(true);
    const [contextError, setContextError] = useState("");
    const [mode, setMode] = useState<"conflicts" | "team">("conflicts");
    const [taskId, setTaskId] = useState("");
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [revision, setRevision] = useState(0);
    const [data, setData] = useState({
        key: "",
        rows: [] as ApiAdminTaskReview[],
        total: 0,
        error: "",
    });
    const [selected, setSelected] = useState<ApiAdminTaskReview | null>(null);
    const [decision, setDecision] = useState<"correct" | "incorrect" | "">("");
    const [saving, setSaving] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    const apiPage = mode === "conflicts" ? page : 0;
    const apiPageSize = mode === "conflicts" ? pageSize : 0;
    const requestKey = `${mode}/${seriesId}/${teamId}/${apiPage}/${apiPageSize}/${revision}`;

    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiEdition>(
            `${apiEndpoints.editions}?${firstPage}&States=ACTIVE&States=INACTIVE`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            setBootLoading(false);
            if (!result.data) {
                setContextError("Nie udało się pobrać edycji.");
                return;
            }
            const available = result.data.filter((e) => e.state !== "CLOSED");
            setEditions(available);
            setEditionId((current) =>
                available.some((e) => e.id === current)
                    ? current
                    : (available.find((e) => e.state === "ACTIVE")?.id ?? available[0]?.id ?? "")
            );
        });
        return () => {
            active = false;
        };
    }, [navigate, revision]);

    useEffect(() => {
        if (!editionId) return;
        let active = true;
        void Promise.all([
            apiListRequestResult<ApiSubedition>(
                `${apiEndpoints.rankingSeries(editionId)}?${firstPage}`,
                null,
                "GET",
                navigate
            ),
            apiListRequestResult<ApiTeam>(
                `${apiEndpoints.teams}?${firstPage}&EditionId=${editionId}`,
                null,
                "GET",
                navigate
            ),
        ]).then(([seriesResult, teamResult]) => {
            if (!active) return;
            setContextKey(editionId);
            if (!seriesResult.data || !teamResult.data) {
                setContextError("Nie udało się pobrać serii lub drużyn.");
                return;
            }
            setContextError("");
            const ordered = [...seriesResult.data].sort((a, b) =>
                a.answerOpen.localeCompare(b.answerOpen)
            );
            setSeries(ordered);
            setTeams(teamResult.data);
            setSeriesId((current) =>
                ordered.some((s) => s.id === current)
                    ? current
                    : (ordered.find((s) => s.state === "ACTIVE")?.id ?? ordered[0]?.id ?? "")
            );
            setTeamId((current) =>
                teamResult.data!.some((t) => t.id === current)
                    ? current
                    : (teamResult.data![0]?.id ?? "")
            );
        });
        return () => {
            active = false;
        };
    }, [editionId, navigate, revision]);

    useEffect(() => {
        if (!seriesId || contextKey !== editionId || (mode === "team" && !teamId)) return;
        let active = true;
        const request =
            mode === "conflicts"
                ? apiRequestResult<ApiAdminTaskReview[]>(
                      `${apiEndpoints.adminReviewConflicts}?PageNumber=${apiPage}&PageSize=${apiPageSize}&etap1SeriesId=${seriesId}`,
                      null,
                      "GET",
                      navigate
                  )
                : apiListRequestResult<ApiAdminTaskReview>(
                      `${apiEndpoints.adminTeamSubmissions(seriesId, teamId)}?${firstPage}`,
                      null,
                      "GET",
                      navigate
                  );
        void request.then((result) => {
            if (!active) return;
            if (
                mode === "conflicts" &&
                result.data &&
                result.pagination &&
                apiPage > 0 &&
                apiPage * apiPageSize >= result.pagination.totalNumber
            ) {
                setPage(Math.max(0, Math.ceil(result.pagination.totalNumber / apiPageSize) - 1));
                return;
            }
            setData({
                key: requestKey,
                rows: result.data ?? [],
                total: result.pagination?.totalNumber ?? result.data?.length ?? 0,
                error: result.data
                    ? ""
                    : result.status === 404
                      ? "Odpowiedzi są niedostępne. Drużyna lub seria mogła zostać usunięta albo edycja została zamknięta."
                      : "Nie udało się pobrać odpowiedzi.",
            });
        });
        return () => {
            active = false;
        };
    }, [contextKey, editionId, seriesId, teamId, mode, apiPage, apiPageSize, requestKey, navigate]);

    const contextReady = contextKey === editionId && !contextError;
    const loading = !contextReady || data.key !== requestKey;
    const { paginationRef, requestScroll } = usePaginationScroll(loading);
    const rows = data.key === requestKey ? data.rows : [];
    const taskOptions = [
        ...new Map(rows.map((row) => [row.taskItemId, row.taskName])).entries(),
    ].map(([value, label]) => ({ value, label }));
    const filtered =
        mode === "team" && taskId ? rows.filter((row) => row.taskItemId === taskId) : rows;
    const total = mode === "team" ? filtered.length : data.total;
    const visiblePage = Math.min(page, Math.max(0, Math.ceil(total / pageSize) - 1));
    const visible =
        mode === "team"
            ? filtered.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize)
            : filtered;
    const groups = useMemo(() => {
        const result = new Map<string, ApiAdminTaskReview[]>();
        for (const row of visible)
            result.set(row.taskItemId, [...(result.get(row.taskItemId) ?? []), row]);
        return [...result.values()];
    }, [visible]);
    const selectedSeries = series.find((s) => s.id === seriesId);
    const canCorrect = (row: ApiAdminTaskReview) =>
        selectedSeries &&
        ["ACTIVE", "CLOSED"].includes(selectedSeries.state) &&
        now > Date.parse(selectedSeries.answerClose) &&
        row.submission !== null &&
        row.version !== null &&
        row.review1Score !== null &&
        row.review2Score !== null &&
        row.reviewer1Id &&
        row.reviewer2Id &&
        row.reviewer1Id !== row.reviewer2Id;
    const renderPagination = (position: "top" | "bottom") => (
        <Pagination
            anchorRef={paginationRef}
            onNavigate={requestScroll}
            position={position}
            label="Strony odpowiedzi"
            page={visiblePage}
            pageSize={pageSize}
            total={total}
            visibleCount={visible.length}
            onPage={setPage}
            onPageSize={(size) => {
                setPageSize(size);
                setPage(0);
            }}
            disabled={saving}
            className={position === "top" ? "mb-4" : "mt-4"}
        />
    );
    const reset = () => {
        setPage(0);
        setTaskId("");
        setSelected(null);
    };
    const save = async () => {
        if (!selected || !decision || saving || !canCorrect(selected)) return;
        setSaving(true);
        const result = await apiRequestResult<ApiAdminTaskReview>(
            apiEndpoints.adminReview(
                selected.etap1SeriesId,
                selected.teamId,
                selected.taskPartId,
                mode === "conflicts"
            ),
            { score: decision === "correct", version: selected.version },
            "PUT",
            navigate
        );
        if (result.data) {
            setSelected(null);
            setPage(0);
            setRevision((n) => n + 1);
            notify({
                tone: "success",
                message:
                    "Zapisano ocenę. Istniejące rankingi wymagają osobnego przeliczenia: najpierw seria, potem suma I etapu.",
            });
        } else if (result.status === 409 || result.status === 404) {
            setSelected(null);
            setPage(0);
            setRevision((n) => n + 1);
            notify({
                tone: "warning",
                message:
                    result.error?.code === "KOALA_RESOURCE_VERSION_CONFLICT"
                        ? "Odpowiedź została zmieniona przez inną osobę. Odświeżono dane — sprawdź je i ponownie wybierz ocenę."
                        : result.status === 404
                          ? "Odpowiedź jest już niedostępna. Odświeżono dane."
                          : "Nie można zapisać tej korekty. Konflikt mógł zostać rozstrzygnięty lub nie ma jeszcze kompletu ocen. Odświeżono dane.",
            });
        } else
            notify({
                tone: "error",
                message: result.error?.message ?? "Nie udało się zapisać oceny.",
            });
        setSaving(false);
    };
    return (
        <>
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <h1 className="text-3xl font-bold text-ink-heading">Odpowiedzi i korekty ocen</h1>
                <p className="mt-2 text-sm text-ink-secondary">
                    Rozstrzygaj rozbieżności i poprawiaj oceny odpowiedzi przed zakończeniem edycji.
                </p>
                <div className="mt-5 rounded-xl border border-brand-border bg-brand-soft p-4 text-sm text-ink">
                    Korekta nie aktualizuje istniejących rankingów. Po zakończeniu zmian{" "}
                    <Link to="/admin/rankings" className="font-semibold text-brand-text underline">
                        przelicz ranking serii, a następnie sumę I etapu
                    </Link>
                    . Przeliczenie zastępuje ręczne zmiany wyników i kwalifikacji.
                </div>
                <div className="my-5 flex flex-wrap gap-3">
                    <Button
                        text="Konflikty ocen"
                        variant={mode === "conflicts" ? "selected" : "secondary"}
                        onClick={() => {
                            setMode("conflicts");
                            reset();
                        }}
                    />
                    <Button
                        text="Odpowiedzi drużyny"
                        variant={mode === "team" ? "selected" : "secondary"}
                        onClick={() => {
                            setMode("team");
                            reset();
                        }}
                    />
                </div>
                {contextError && (
                    <div role="alert" className="app-status-danger rounded-xl border p-4">
                        {contextError}
                        <Button text="Spróbuj ponownie" onClick={() => setRevision((n) => n + 1)} />
                    </div>
                )}
                {bootLoading ? (
                    <p role="status">Ładowanie edycji…</p>
                ) : !editions.length && !contextError ? (
                    <p>Brak dostępnej edycji. Odpowiedzi zakończonych edycji są usuwane.</p>
                ) : (
                    <>
                        <div className="mb-5 grid gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2">
                            <div>
                                <p id={`${formId}-edition`} className="mb-2 text-sm font-medium">
                                    Edycja
                                </p>
                                <SelectListbox
                                    value={editionId}
                                    options={editions.map((e) => ({ value: e.id, label: e.name }))}
                                    ariaLabelledBy={`${formId}-edition`}
                                    onChange={(id) => {
                                        setEditionId(id);
                                        setSeriesId("");
                                        setTeamId("");
                                        reset();
                                    }}
                                />
                            </div>
                            <div>
                                <p id={`${formId}-series`} className="mb-2 text-sm font-medium">
                                    Seria I etapu
                                </p>
                                <SelectListbox
                                    value={contextReady ? seriesId : ""}
                                    options={
                                        contextReady
                                            ? series.map((s) => ({
                                                  value: s.id,
                                                  label: `${s.name}${s.state === "CLOSED" ? " — zakończona" : ""}`,
                                              }))
                                            : []
                                    }
                                    ariaLabelledBy={`${formId}-series`}
                                    onChange={(id) => {
                                        setSeriesId(id);
                                        reset();
                                    }}
                                />
                            </div>
                            {mode === "team" && (
                                <>
                                    <div>
                                        <p
                                            id={`${formId}-team`}
                                            className="mb-2 text-sm font-medium"
                                        >
                                            Drużyna
                                        </p>
                                        <SelectListbox
                                            value={contextReady ? teamId : ""}
                                            options={
                                                contextReady
                                                    ? teams.map((t) => ({
                                                          value: t.id,
                                                          label: t.name,
                                                      }))
                                                    : []
                                            }
                                            ariaLabelledBy={`${formId}-team`}
                                            onChange={(id) => {
                                                setTeamId(id);
                                                reset();
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <p
                                            id={`${formId}-task`}
                                            className="mb-2 text-sm font-medium"
                                        >
                                            Zadanie
                                        </p>
                                        <SelectListbox
                                            value={taskId}
                                            options={[
                                                { value: "", label: "Wszystkie zadania" },
                                                ...taskOptions,
                                            ]}
                                            ariaLabelledBy={`${formId}-task`}
                                            onChange={(id) => {
                                                setTaskId(id);
                                                setPage(0);
                                            }}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                        {contextReady && !series.length ? (
                            <p>Brak serii w wybranej edycji.</p>
                        ) : contextReady && mode === "team" && !teams.length ? (
                            <p>Brak drużyn w wybranej edycji.</p>
                        ) : loading ? (
                            <p role="status">Ładowanie odpowiedzi…</p>
                        ) : data.error ? (
                            <div role="alert" className="app-status-danger rounded-xl border p-4">
                                {data.error}
                                <Button
                                    text="Spróbuj ponownie"
                                    onClick={() => setRevision((n) => n + 1)}
                                />
                            </div>
                        ) : (
                            <>
                                {renderPagination("top")}
                                {!visible.length && (
                                    <p className="rounded-xl border border-dashed border-line p-6 text-center text-ink-muted">
                                        {mode === "conflicts"
                                            ? "Brak konfliktów ocen w wybranej serii."
                                            : "Brak podpunktów dla wybranej drużyny i zadania."}
                                    </p>
                                )}
                                <div className="space-y-5">
                                    {groups.map((group) => (
                                        <section
                                            key={group[0].taskItemId}
                                            className="rounded-2xl border border-line bg-surface p-5"
                                        >
                                            <h2 className="text-xl font-semibold text-ink-heading">
                                                {group[0].taskName}
                                            </h2>
                                            <div className="mt-4 space-y-4">
                                                {group.map((row) => (
                                                    <article
                                                        key={`${row.teamId}-${row.taskPartId}`}
                                                        className="rounded-xl border border-line p-4"
                                                    >
                                                        <h3 className="font-semibold text-ink-heading">
                                                            {row.taskPartName}
                                                        </h3>
                                                        {mode === "conflicts" && (
                                                            <p className="text-sm text-ink-secondary">
                                                                Drużyna:{" "}
                                                                {teams.find(
                                                                    (t) => t.id === row.teamId
                                                                )?.name ?? row.teamId}
                                                            </p>
                                                        )}
                                                        {row.taskPartDescription && (
                                                            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-secondary">
                                                                {row.taskPartDescription}
                                                            </p>
                                                        )}
                                                        <p className="my-3 whitespace-pre-wrap break-words rounded-lg bg-canvas p-3 [overflow-wrap:anywhere]">
                                                            {row.submission ??
                                                                "Nie przesłano odpowiedzi."}
                                                        </p>
                                                        <p
                                                            className={`text-sm font-semibold ${row.state === "CONFLICT" ? "text-danger-text" : "text-ink-secondary"}`}
                                                        >
                                                            {states[row.state]}
                                                        </p>
                                                        <p className="mt-1 text-sm text-ink-secondary">
                                                            Recenzent 1:{" "}
                                                            {scoreLabel(row.review1Score)} ·
                                                            Recenzent 2:{" "}
                                                            {scoreLabel(row.review2Score)}
                                                        </p>
                                                        <Button
                                                            className="mt-4"
                                                            text={
                                                                row.state === "CONFLICT"
                                                                    ? "Rozstrzygnij konflikt"
                                                                    : "Zmień ocenę"
                                                            }
                                                            variant="secondary"
                                                            disabled={saving || !canCorrect(row)}
                                                            title={
                                                                !canCorrect(row)
                                                                    ? "Korekta jest dostępna po terminie odpowiedzi, gdy dwaj różni recenzenci wystawili oceny."
                                                                    : undefined
                                                            }
                                                            onClick={() => {
                                                                setSelected(row);
                                                                setDecision("");
                                                            }}
                                                        />
                                                    </article>
                                                ))}
                                            </div>
                                        </section>
                                    ))}
                                </div>
                                {renderPagination("bottom")}
                            </>
                        )}
                    </>
                )}
            </main>
            <Modal
                isOpen={selected !== null}
                onClose={() => {
                    if (!saving) setSelected(null);
                }}
                title={mode === "conflicts" ? "Rozstrzygnij konflikt" : "Zmień ocenę odpowiedzi"}
                maxWidth="lg"
                footer={
                    <div className="flex justify-end gap-3">
                        <Button
                            text="Anuluj"
                            variant="secondary"
                            disabled={saving}
                            onClick={() => setSelected(null)}
                        />
                        <Button
                            text={saving ? "Zapisywanie…" : "Zapisz ocenę"}
                            type="submit"
                            form={formId}
                            disabled={saving || !decision}
                        />
                    </div>
                }
            >
                {selected && (
                    <form
                        id={formId}
                        onSubmit={(event) => {
                            event.preventDefault();
                            void save();
                        }}
                        className="space-y-4"
                    >
                        <p className="font-semibold">
                            {selected.taskName} · {selected.taskPartName}
                        </p>
                        <p className="whitespace-pre-wrap break-words rounded-xl bg-canvas p-4 [overflow-wrap:anywhere]">
                            {selected.submission}
                        </p>
                        <p className="text-sm">
                            Dotychczas: recenzent 1 — {scoreLabel(selected.review1Score)}, recenzent
                            2 — {scoreLabel(selected.review2Score)}.
                        </p>
                        <fieldset disabled={saving} className="space-y-3">
                            <legend className="mb-2 font-semibold">Ocena ostateczna</legend>
                            {(["correct", "incorrect"] as const).map((value) => (
                                <label key={value} className="flex items-center gap-3">
                                    <input
                                        type="radio"
                                        name="final-review"
                                        checked={decision === value}
                                        onChange={() => setDecision(value)}
                                    />
                                    {value === "correct" ? "Poprawna" : "Niepoprawna"}
                                </label>
                            ))}
                        </fieldset>
                        <p className="text-sm text-ink-muted">
                            Zapis zastąpi obie oceny oraz wynik sprawdzarki. Przypisani recenzenci
                            pozostaną bez zmian.
                        </p>
                    </form>
                )}
            </Modal>
        </>
    );
}
