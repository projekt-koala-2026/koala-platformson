import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../contexts/NotificationContext";
import { usePaginationScroll } from "../hooks/usePaginationScroll";
import type { ApiEdition, ApiSubedition, ApiTaskItem, ApiTeam } from "../types/models";
import { apiEndpoints, firstPage } from "../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, apiUrl } from "../utils/apiFetcher";
import { formatDateTime } from "../utils/dateFormat";
import { useLanguage } from "../utils/languageService";
import { sortTaskParts } from "../utils/taskPartOrder";
import Button from "./Button";
import Modal from "./Modal";
import Pagination from "./Pagination";
import RecordDates from "./RecordDates";
import SelectListbox from "./SelectListbox";

type Draft = {
    value: string;
    savedValue: string;
    version: number;
    loaded: boolean;
    error: string;
    saved: boolean;
};
type Selection = { kind: "series" | "task"; id: string };
type ApiTeamTaskSubmission = {
    taskPartId: string;
    taskName: string;
    taskPartName: string;
    submission: string;
    state: "SUBMITTED" | "PASS" | "FAIL";
    version: number | null;
};

function SavedAnswers({ teamId, seriesId }: { teamId: string; seriesId: string }) {
    const navigate = useNavigate();
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState<{
        page: number;
        pageSize: number;
        revision: number;
        rows: ApiTeamTaskSubmission[];
        total: number;
        error: boolean;
    }>();

    useEffect(() => {
        let active = true;
        const url = `${apiEndpoints.teamSeriesSubmissions(teamId, seriesId)}?PageNumber=${page}&PageSize=${pageSize}`;
        void apiRequestResult<ApiTeamTaskSubmission[]>(url, null, "GET", navigate).then(
            (response) => {
                if (!active) return;
                const empty =
                    response.status === 404 &&
                    response.error?.code === "KOALA_TASK_SUBMISSION_NOT_FOUND";
                if (empty && page > 0) {
                    setPage(0);
                    return;
                }
                setResult({
                    page,
                    pageSize,
                    revision,
                    rows: response.data ?? [],
                    total: response.pagination?.totalNumber ?? response.data?.length ?? 0,
                    error: !response.data && !empty,
                });
            }
        );
        return () => {
            active = false;
        };
    }, [teamId, seriesId, page, pageSize, revision, navigate]);

    const loading =
        !result ||
        result.page !== page ||
        result.pageSize !== pageSize ||
        result.revision !== revision;
    const { paginationRef, requestScroll } = usePaginationScroll(loading);
    if (loading) return <p role="status">Ładowanie odpowiedzi…</p>;
    if (result.error)
        return (
            <div role="alert" className="app-status-danger space-y-3 rounded-xl border p-4">
                <p>Nie udało się pobrać przesłanych odpowiedzi.</p>
                <Button text="Spróbuj ponownie" onClick={() => setRevision((value) => value + 1)} />
            </div>
        );
    if (!result.rows.length) return <p>Nie przesłano odpowiedzi w tej serii.</p>;
    const renderPagination = (position: "top" | "bottom") => (
        <Pagination
            anchorRef={paginationRef}
            onNavigate={requestScroll}
            position={position}
            label="Strony przesłanych odpowiedzi"
            page={page}
            pageSize={pageSize}
            total={result.total}
            visibleCount={result.rows.length}
            onPage={setPage}
            onPageSize={(size) => {
                setPageSize(size);
                setPage(0);
            }}
        />
    );
    return (
        <div className="space-y-3">
            {renderPagination("top")}
            {result.rows.map((row) => (
                <article
                    key={row.taskPartId}
                    className="rounded-xl border border-line bg-surface p-4"
                >
                    <h3 className="break-words font-semibold text-ink-heading">
                        {row.taskName} · {row.taskPartName}
                    </h3>
                    <p className="my-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {row.submission}
                    </p>
                    <p className="text-sm text-ink-secondary">
                        {row.state === "PASS"
                            ? "Poprawna"
                            : row.state === "FAIL"
                              ? "Niepoprawna"
                              : "Przesłano"}
                    </p>
                </article>
            ))}
            {renderPagination("bottom")}
        </div>
    );
}
export default function CaptainTasksPanel({ team }: { team: ApiTeam }) {
    const { t } = useLanguage();
    const notify = useNotifications();
    const navigate = useNavigate();
    const [edition, setEdition] = useState<ApiEdition | null>(null);
    const [series, setSeries] = useState<ApiSubedition[]>([]);
    const [seriesId, setSeriesId] = useState("");
    const [tasks, setTasks] = useState<ApiTaskItem[]>([]);
    const [taskId, setTaskId] = useState("");
    const [drafts, setDrafts] = useState<Record<string, Draft>>({});
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [pendingSelection, setPendingSelection] = useState<Selection | null>(null);
    const [now, setNow] = useState(() => Date.now());
    const hasUnsavedChanges = Object.values(drafts).some(
        (draft) => draft.loaded && draft.value !== draft.savedValue
    );
    useEffect(() => {
        if (!hasUnsavedChanges) return;
        const preventUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", preventUnload);
        return () => window.removeEventListener("beforeunload", preventUnload);
    }, [hasUnsavedChanges]);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        let active = true;
        setLoading(true);
        setMessage("");
        setSeries([]);
        setTasks([]);
        setSeriesId("");
        setTaskId("");
        setEdition(null);
        void Promise.all([
            apiListRequestResult<ApiEdition>(
                `${apiEndpoints.editions}?${firstPage}&States=ACTIVE&States=INACTIVE&States=CLOSED`,
                null,
                "GET",
                navigate
            ),
            apiListRequestResult<ApiSubedition>(
                `${apiEndpoints.subeditions(team.editionId)}?${firstPage}`,
                null,
                "GET",
                navigate
            ),
            apiListRequestResult<ApiTaskItem>(
                `${apiEndpoints.activeTaskItems}?${firstPage}`,
                null,
                "GET",
                navigate
            ),
        ]).then(([editionResult, seriesResult, taskResult]) => {
            if (!active) return;
            const ownEdition = editionResult.data?.find((item) => item.id === team.editionId);
            setEdition(ownEdition ?? null);
            if (!seriesResult.data || !ownEdition)
                setMessage(
                    "Nie udało się pobrać formularzy odpowiedzi. Odśwież stronę, aby spróbować ponownie."
                );
            else {
                const available = seriesResult.data.filter(
                    (s) =>
                        ownEdition.state === "ACTIVE" &&
                        (s.state === "ACTIVE" || s.state === "CLOSED") &&
                        Date.parse(s.answerOpen) <= Date.now()
                );
                setSeries(available);
                const accepting = available.find(
                    (s) => s.state === "ACTIVE" && Date.parse(s.answerClose) > Date.now()
                );
                setSeriesId(accepting?.id ?? available[0]?.id ?? "");
                if (!taskResult.data && accepting)
                    setMessage(
                        "Nie udało się pobrać zadań dostępnej serii. Odśwież stronę, aby spróbować ponownie."
                    );
                setTasks(
                    (taskResult.data ?? []).filter(
                        (t) =>
                            available.some((s) => s.id === t.etap1SeriesId) &&
                            ((team.tier === "TIER_1" && t.isPrimarySchoolTask) ||
                                (team.tier === "TIER_2" && t.isSecondarySchoolTask))
                    )
                );
            }
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [team.id, team.editionId, team.tier, navigate]);
    const availableSeries = series;
    const selectedSeries = availableSeries.find((s) => s.id === seriesId);
    const canAnswer =
        selectedSeries?.state === "ACTIVE" && Date.parse(selectedSeries.answerClose) > now;
    const visibleTasks = canAnswer ? tasks.filter((t) => t.etap1SeriesId === seriesId) : [];
    const task = visibleTasks.find((t) => t.id === taskId) ?? visibleTasks[0];
    useEffect(() => {
        let active = true;
        setDrafts({});
        if (!task || !selectedSeries) return;
        for (const part of task.taskPartDtos ?? []) {
            void apiRequestResult<ApiTeamTaskSubmission>(
                apiEndpoints.teamTaskSubmission(part.id, team.id, selectedSeries.id),
                null,
                "GET",
                navigate
            ).then((result) => {
                if (!active) return;
                const loaded = result.data !== null || result.status === 404;
                setDrafts((current) => ({
                    ...current,
                    [part.id]: {
                        value: result.data?.submission ?? "",
                        savedValue: result.data?.submission ?? "",
                        version: result.data?.version ?? 0,
                        loaded,
                        saved: result.data !== null,
                        error: loaded
                            ? ""
                            : (result.error?.message ??
                              "Nie udało się pobrać odpowiedzi. Odśwież stronę przed zapisem."),
                    },
                }));
            });
        }
        return () => {
            active = false;
        };
    }, [task, selectedSeries, team.id, navigate]);
    const save = async (partId: string) => {
        const draft = drafts[partId];
        const part = task?.taskPartDtos?.find((p) => p.id === partId);
        if (
            busy ||
            !draft?.loaded ||
            !selectedSeries ||
            !canAnswer ||
            !part ||
            now >= Date.parse(selectedSeries.answerClose)
        )
            return;
        if (!draft.value.trim() || draft.value.length > part.maxSubmissionLength) {
            notify({
                tone: "error",
                message: t("Wpisz odpowiedź mieszczącą się w limicie znaków."),
            });
            return;
        }
        setBusy(true);
        const result = await apiRequestResult<ApiTeamTaskSubmission>(
            apiEndpoints.teamTaskSubmission(partId, team.id, selectedSeries.id),
            { submission: draft.value, version: draft.version },
            "PUT",
            navigate
        );
        if (result.data) {
            setDrafts((current) => ({
                ...current,
                [partId]: {
                    value: result.data!.submission,
                    savedValue: result.data!.submission,
                    version: result.data!.version ?? current[partId]?.version ?? 0,
                    loaded: true,
                    saved: true,
                    error: "",
                },
            }));
            notify({ tone: "success", message: t("Odpowiedź została zapisana.") });
        } else
            notify({
                tone: "error",
                message:
                    result.status === 409
                        ? t(
                              "Odpowiedź zmieniono w innym oknie. Skopiuj swoją treść i odśwież stronę przed ponownym zapisem."
                          )
                        : (result.error?.message ??
                          "Nie udało się zapisać odpowiedzi. Twoja treść pozostała w formularzu."),
            });
        setBusy(false);
    };
    const applySelection = ({ kind, id }: Selection) => {
        if (kind === "series") {
            setSeriesId(id);
            setTaskId("");
        } else setTaskId(id);
        setPendingSelection(null);
    };
    const requestSelection = (selection: Selection) => {
        if (selection.id === (selection.kind === "series" ? seriesId : task?.id)) return;
        if (hasUnsavedChanges) setPendingSelection(selection);
        else applySelection(selection);
    };
    const fileAvailable =
        edition?.hasTaskFile &&
        edition.state !== "CLOSED" &&
        Date.parse(edition.taskFileTimeWindowOpen ?? "") <= now &&
        Date.parse(edition.taskFileTimeWindowClose ?? "") > now;
    return (
        <div className="space-y-6">
            {fileAvailable && (
                <a
                    className="inline-flex items-center rounded-xl border border-brand-border bg-brand-soft px-4 py-2.5 text-sm font-semibold text-brand-text hover:bg-brand-muted"
                    href={`${apiUrl}${apiEndpoints.editionTaskFile(team.editionId)}`}
                    target="_blank"
                    rel="noreferrer"
                >
                    Otwórz plik z zadaniami (PDF)
                </a>
            )}
            {message && (
                <p role="alert" className="app-status-danger rounded-xl border p-4">
                    {message}
                </p>
            )}
            {loading ? (
                <p className="text-ink-secondary">{t("Ładowanie formularzy…")}</p>
            ) : availableSeries.length === 0 ? (
                <p className="text-ink-secondary">
                    {t("Nie ma obecnie serii dostępnych dla tej drużyny.")}
                </p>
            ) : (
                <>
                    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                id="captain-series-label"
                                className="block text-sm font-semibold text-ink"
                            >
                                {t("Seria I etapu")}
                            </label>
                            <SelectListbox
                                value={seriesId}
                                onChange={(id) => requestSelection({ kind: "series", id })}
                                options={availableSeries.map((s) => ({
                                    value: s.id,
                                    label: s.name,
                                }))}
                                ariaLabelledBy="captain-series-label"
                            />
                        </div>
                        {visibleTasks.length > 0 && (
                            <div>
                                <label
                                    id="captain-task-label"
                                    className="block text-sm font-semibold text-ink"
                                >
                                    {t("Zadanie")}
                                </label>
                                <SelectListbox
                                    value={task?.id ?? ""}
                                    onChange={(id) => requestSelection({ kind: "task", id })}
                                    options={visibleTasks.map((t) => ({
                                        value: t.id,
                                        label: t.name,
                                    }))}
                                    ariaLabelledBy="captain-task-label"
                                />
                            </div>
                        )}
                    </fieldset>
                    {selectedSeries && canAnswer && (
                        <p className="text-sm text-ink-secondary">
                            {t("Odpowiedzi można zmieniać do")}{" "}
                            {formatDateTime(selectedSeries.answerClose)}.{" "}
                            {t("Obowiązuje ostatnia zapisana odpowiedź na każdy podpunkt.")}
                        </p>
                    )}
                    {selectedSeries && !canAnswer ? (
                        <>
                            <p className="text-sm text-ink-secondary">
                                {t("Termin minął. Możesz przeglądać zapisane odpowiedzi.")}
                            </p>
                            <SavedAnswers
                                key={selectedSeries.id}
                                teamId={team.id}
                                seriesId={selectedSeries.id}
                            />
                        </>
                    ) : task ? (
                        sortTaskParts(task.taskPartDtos).map((part) => {
                            const draft = drafts[part.id];
                            return (
                                <form
                                    key={part.id}
                                    className="rounded-2xl border border-line bg-surface p-5"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        void save(part.id);
                                    }}
                                >
                                    <label
                                        htmlFor={`part-${part.id}`}
                                        className="font-semibold text-ink-heading"
                                    >
                                        {t(part.name)}
                                    </label>
                                    {part.description && (
                                        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-secondary">
                                            {part.description}
                                        </p>
                                    )}
                                    <textarea
                                        id={`part-${part.id}`}
                                        disabled={busy || !draft?.loaded}
                                        maxLength={part.maxSubmissionLength}
                                        value={draft?.value ?? ""}
                                        onChange={(event) =>
                                            setDrafts((current) => ({
                                                ...current,
                                                [part.id]: {
                                                    ...current[part.id],
                                                    value: event.target.value,
                                                    saved:
                                                        event.target.value ===
                                                            current[part.id].savedValue &&
                                                        current[part.id].version > 0,
                                                    error: "",
                                                },
                                            }))
                                        }
                                        className="mt-3 min-h-28 w-full rounded-xl border border-line-strong bg-surface-muted p-3 text-ink outline-none focus:border-brand-focus"
                                    />
                                    <p className="mt-1 text-xs text-ink-secondary">
                                        {draft?.value.length ?? 0} / {part.maxSubmissionLength}{" "}
                                        {t("znaków")}
                                    </p>
                                    <RecordDates
                                        createdAt={part.createdAt}
                                        updatedAt={part.updatedAt}
                                        className="mt-2"
                                        translateStaticLabels
                                    />
                                    {draft?.error && (
                                        <p
                                            role="alert"
                                            className="app-status-danger mt-3 rounded-xl border p-3"
                                        >
                                            {draft.error}
                                        </p>
                                    )}
                                    {draft?.saved && (
                                        <p role="status" className="mt-3 text-brand">
                                            {t("Odpowiedź zapisana.")}
                                        </p>
                                    )}
                                    {draft?.loaded && draft.value !== draft.savedValue && (
                                        <p role="status" className="mt-3 text-warning-text">
                                            {t(
                                                "Niezapisane zmiany. Zapisz odpowiedź przed przejściem dalej."
                                            )}
                                        </p>
                                    )}
                                    <Button
                                        type="submit"
                                        disabled={busy || !draft?.loaded}
                                        className="mt-3"
                                        text={t("Zapisz odpowiedź")}
                                    />
                                </form>
                            );
                        })
                    ) : (
                        <p className="text-ink-secondary">
                            {t("Brak zadań dla wybranej serii i poziomu szkoły.")}
                        </p>
                    )}
                </>
            )}
            <Modal
                isOpen={pendingSelection !== null}
                onClose={() => setPendingSelection(null)}
                title="Niezapisane odpowiedzi"
                maxWidth="md"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Wróć do odpowiedzi"
                            onClick={() => setPendingSelection(null)}
                        />
                        <Button
                            variant="danger"
                            text="Odrzuć zmiany i przejdź"
                            onClick={() => pendingSelection && applySelection(pendingSelection)}
                        />
                    </div>
                }
            >
                <p className="text-ink-secondary">
                    Nie wszystkie zmiany odpowiedzi zostały zapisane. Wróć do formularza i zapisz
                    zmienione pola albo odrzuć zmiany, aby przejść dalej.
                </p>
            </Modal>
        </div>
    );
}
