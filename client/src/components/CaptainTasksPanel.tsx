import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type {
    ApiEdition,
    ApiSubedition,
    ApiTaskItem,
    ApiTaskPartSubmission,
    ApiTeam,
} from "../types/models";
import { apiEndpoints, firstPage } from "../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, apiUrl } from "../utils/apiFetcher";
import { sortTaskParts } from "../utils/taskPartOrder";
import Button from "./Button";
import RecordDates from "./RecordDates";
import SelectListbox from "./SelectListbox";

type Draft = { value: string; version: number; loaded: boolean; error: string; saved: boolean };
export default function CaptainTasksPanel({ team }: { team: ApiTeam }) {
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
    const [now, setNow] = useState(() => Date.now());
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
            if (
                !seriesResult.data ||
                (!taskResult.data && taskResult.status !== 404) ||
                !ownEdition
            )
                setMessage(
                    "Nie udało się pobrać formularzy odpowiedzi. Odśwież stronę, aby spróbować ponownie."
                );
            else {
                const available = seriesResult.data.filter(
                    (s) =>
                        ownEdition.state === "ACTIVE" &&
                        s.state === "ACTIVE" &&
                        Date.parse(s.answerOpen) <= Date.now() &&
                        Date.parse(s.answerClose) > Date.now()
                );
                setSeries(available);
                setSeriesId(available[0]?.id ?? "");
                if (!taskResult.data && available.length)
                    setMessage(
                        "Nie udało się pobrać zadań dostępnej serii. Odśwież stronę, aby spróbować ponownie."
                    );
                setTasks(
                    (taskResult.data ?? []).filter(
                        (t) =>
                            available.some((s) => s.id === t.etap1SeriesId) &&
                            (t.isPrimarySchoolTask ||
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
    const availableSeries = series.filter((s) => Date.parse(s.answerClose) > now);
    const selectedSeries = availableSeries.find((s) => s.id === seriesId);
    const visibleTasks = selectedSeries ? tasks.filter((t) => t.etap1SeriesId === seriesId) : [];
    const task = visibleTasks.find((t) => t.id === taskId) ?? visibleTasks[0];
    useEffect(() => {
        let active = true;
        setDrafts({});
        if (!task || !selectedSeries) return;
        for (const part of task.taskPartDtos ?? []) {
            void apiRequestResult<ApiTaskPartSubmission>(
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
            !part ||
            now >= Date.parse(selectedSeries.answerClose)
        )
            return;
        if (!draft.value.trim() || draft.value.length > part.maxSubmissionLength) {
            setDrafts((current) => ({
                ...current,
                [partId]: { ...draft, error: "Wpisz odpowiedź mieszczącą się w limicie znaków." },
            }));
            return;
        }
        setBusy(true);
        const result = await apiRequestResult<ApiTaskPartSubmission>(
            apiEndpoints.teamTaskSubmission(partId, team.id, selectedSeries.id),
            { submission: draft.value, version: draft.version },
            "PUT",
            navigate
        );
        if (result.data)
            setDrafts((current) => ({
                ...current,
                [partId]: {
                    value: result.data!.submission,
                    version: result.data!.version,
                    loaded: true,
                    saved: true,
                    error: "",
                },
            }));
        else
            setDrafts((current) => ({
                ...current,
                [partId]: {
                    ...draft,
                    error:
                        result.status === 409
                            ? "Odpowiedź zmieniono w innym oknie. Skopiuj swoją treść i odśwież stronę przed ponownym zapisem."
                            : (result.error?.message ??
                              "Nie udało się zapisać odpowiedzi. Twoja treść pozostała w formularzu."),
                },
            }));
        setBusy(false);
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
                <p className="text-ink-secondary">Ładowanie formularzy…</p>
            ) : availableSeries.length === 0 ? (
                <p className="text-ink-secondary">Nie ma obecnie serii przyjmującej odpowiedzi.</p>
            ) : (
                <>
                    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                id="captain-series-label"
                                className="block text-sm font-semibold text-ink"
                            >
                                Seria I etapu
                            </label>
                            <SelectListbox
                                value={seriesId}
                                onChange={(id) => {
                                    setSeriesId(id);
                                    setTaskId("");
                                }}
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
                                    Zadanie
                                </label>
                                <SelectListbox
                                    value={task?.id ?? ""}
                                    onChange={setTaskId}
                                    options={visibleTasks.map((t) => ({
                                        value: t.id,
                                        label: t.name,
                                    }))}
                                    ariaLabelledBy="captain-task-label"
                                />
                            </div>
                        )}
                    </fieldset>
                    {selectedSeries && (
                        <p className="text-sm text-ink-secondary">
                            Odpowiedzi można zmieniać do{" "}
                            {new Date(selectedSeries.answerClose).toLocaleString("pl-PL")}.
                            Obowiązuje ostatnia zapisana odpowiedź na każdy podpunkt.
                        </p>
                    )}
                    {task ? (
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
                                        {part.name}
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
                                                    saved: false,
                                                    error: "",
                                                },
                                            }))
                                        }
                                        className="mt-3 min-h-28 w-full rounded-xl border border-line-strong bg-surface-muted p-3 text-ink outline-none focus:border-brand-focus"
                                    />
                                    <p className="mt-1 text-xs text-ink-secondary">
                                        {draft?.value.length ?? 0} / {part.maxSubmissionLength}{" "}
                                        znaków
                                    </p>
                                    <RecordDates
                                        createdAt={part.createdAt}
                                        updatedAt={part.updatedAt}
                                        className="mt-2"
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
                                            Odpowiedź zapisana.
                                        </p>
                                    )}
                                    <Button
                                        type="submit"
                                        disabled={busy || !draft?.loaded}
                                        className="mt-3"
                                        text="Zapisz odpowiedź"
                                    />
                                </form>
                            );
                        })
                    ) : (
                        <p className="text-ink-secondary">
                            Brak zadań dla wybranej serii i poziomu szkoły.
                        </p>
                    )}
                </>
            )}
        </div>
    );
}
