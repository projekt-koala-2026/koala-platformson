import { useEffect, useRef, useState } from "react";
import { FaEdit, FaExclamationTriangle, FaRedo } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import Modal from "../../components/Modal";
import RecordDates from "../../components/RecordDates";
import { useFeedbackNotifier, useFeedbackState } from "../../hooks/useFeedbackState";
import type {
    ApiEdition,
    ApiSubedition,
    ApiTaskItem,
    ApiTaskPartSubmission,
} from "../../types/models";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, apiUrl } from "../../utils/apiFetcher";
import { getStoredUserId } from "../../utils/authService";

type TaskWithContext = { task: ApiTaskItem; subedition: ApiSubedition; edition: ApiEdition };
const scoreLabel = (score: boolean | null) =>
    score === null ? "Brak" : score ? "Poprawna" : "Niepoprawna";
export default function ReviewerTasksScreen() {
    const fieldsRef = useRef<HTMLFieldSetElement>(null);
    const navigate = useNavigate();
    const userId = getStoredUserId();
    const [submissions, setSubmissions] = useState<ApiTaskPartSubmission[]>([]);
    const [taskMap, setTaskMap] = useState<Record<string, TaskWithContext>>({});
    const [editions, setEditions] = useState<ApiEdition[]>([]);
    const [subeditions, setSubeditions] = useState<ApiSubedition[]>([]);
    const [editionId, setEditionId] = useState("");
    const [subeditionId, setSubeditionId] = useState("");
    const [selected, setSelected] = useState<ApiTaskPartSubmission | null>(null);
    const [score, setScore] = useState<"correct" | "incorrect" | "">("");
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError, notifyError] = useFeedbackState<string>("", "error");
    const notifyNotice = useFeedbackNotifier<string>("success");
    const [revision, setRevision] = useState(0);
    const selectedStageRef = useRef("");
    useEffect(() => {
        let active = true;
        const load = async () => {
            const [assignments, editions] = await Promise.all([
                apiListRequestResult<ApiTaskPartSubmission>(
                    `${apiEndpoints.reviewerSubmissions}?${firstPage}`,
                    null,
                    "GET",
                    navigate
                ),
                apiListRequestResult<ApiEdition>(
                    `${apiEndpoints.editions}?${firstPage}&States=ACTIVE&States=INACTIVE&States=CLOSED`,
                    null,
                    "GET",
                    navigate
                ),
            ]);
            if (!assignments.data || !editions.data) throw new Error();
            const allSubsByEdition = await Promise.all(
                editions.data.map(async (edition) => {
                    const result = await apiListRequestResult<ApiSubedition>(
                        `${apiEndpoints.subeditions(edition.id)}?${firstPage}`,
                        null,
                        "GET",
                        navigate
                    );
                    if (!result.data) return [];
                    return result.data.map((subedition) => ({ subedition, edition }));
                })
            );
            const allSubs = allSubsByEdition.flat();
            const allTasks = await Promise.all(
                allSubs
                    .filter(({ subedition }) => subedition.state !== "CLOSED")
                    .map(async ({ subedition, edition }) => {
                        const result = await apiListRequestResult<ApiTaskItem>(
                            `${apiEndpoints.competitionTasks(subedition.editionId, subedition.id)}?${firstPage}`,
                            null,
                            "GET",
                            navigate
                        );
                        if (!result.data) return [];
                        return result.data.map((task) => ({ task, subedition, edition }));
                    })
            );
            const flatTasks = allTasks.flat();
            if (!active) return;
            const loadedTaskIds = new Set(flatTasks.map(({ task }) => task.id));
            const missingAssignments = assignments.data.some(
                (assignment) => !loadedTaskIds.has(assignment.taskItemId)
            );
            if (missingAssignments)
                setError("Nie udało się pobrać treści części przydzielonych zadań.");
            setTaskMap(Object.fromEntries(flatTasks.map((item) => [item.task.id, item])));
            setEditions(editions.data);
            setSubeditions(allSubs.map(({ subedition }) => subedition));
            setSubmissions(assignments.data);
            const assignedTaskIds = new Set(assignments.data.map((item) => item.taskItemId));
            const latestClosed = allSubs
                .filter(({ subedition }) => Date.parse(subedition.answerClose) <= Date.now())
                .filter(({ subedition }) =>
                    flatTasks.some(
                        ({ task }) =>
                            task.etap1SeriesId === subedition.id && assignedTaskIds.has(task.id)
                    )
                )
                .sort(
                    (a, b) =>
                        Date.parse(b.subedition.answerClose) - Date.parse(a.subedition.answerClose)
                )[0];
            const initial =
                latestClosed ??
                allSubs.find(({ subedition }) =>
                    flatTasks.some(
                        ({ task }) =>
                            task.etap1SeriesId === subedition.id && assignedTaskIds.has(task.id)
                    )
                );
            // Keep edition and stage together when refreshing or losing an assignment.
            const selection =
                flatTasks.find(
                    ({ task, subedition }) =>
                        subedition.id === selectedStageRef.current && assignedTaskIds.has(task.id)
                ) ?? initial;
            setEditionId(selection?.edition.id ?? "");
            setSubeditionId(selection?.subedition.id ?? "");
            selectedStageRef.current = selection?.subedition.id ?? "";
        };
        void load()
            .catch(() => {
                if (active)
                    setError("Nie udało się pobrać przydzielonych odpowiedzi lub treści zadań.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [navigate, revision, setError]);
    const ownScore = (item: ApiTaskPartSubmission) =>
        item.reviewer1Id === userId
            ? item.review1Score
            : item.reviewer2Id === userId
              ? item.review2Score
              : null;
    const conflict = (item: ApiTaskPartSubmission) =>
        item.review1Score !== null &&
        item.review2Score !== null &&
        item.review1Score !== item.review2Score;
    const assignedTaskIds = new Set(submissions.map((item) => item.taskItemId));
    const assignedContexts = Object.values(taskMap).filter(({ task }) =>
        assignedTaskIds.has(task.id)
    );
    const visibleEditions = editions.filter((edition) =>
        assignedContexts.some((context) => context.edition.id === edition.id)
    );
    const visibleSubeditions = subeditions
        .filter((item) => item.editionId === editionId)
        .filter((item) => assignedContexts.some((context) => context.subedition.id === item.id))
        .sort((a, b) => Date.parse(b.answerClose) - Date.parse(a.answerClose));
    const visibleSubmissions = submissions
        .filter((item) => {
            const context = taskMap[item.taskItemId];
            return context?.edition.id === editionId && context.subedition.id === subeditionId;
        })
        .sort((a, b) => {
            const first = taskMap[a.taskItemId]?.task.name ?? "";
            const second = taskMap[b.taskItemId]?.task.name ?? "";
            return first.localeCompare(second);
        });
    const open = (item: ApiTaskPartSubmission) => {
        const current = ownScore(item);
        setSelected(item);
        setScore(current === null ? "" : current ? "correct" : "incorrect");
        notifyError("");
        notifyNotice("");
    };
    const save = async () => {
        if (busy) return;
        if (!selected || !score) {
            notifyError("Wybierz ocenę odpowiedzi.");
            return;
        }
        const context = taskMap[selected.taskItemId];
        if (!context) {
            notifyError("Nie udało się odnaleźć zadania. Odśwież stronę.");
            return;
        }
        setBusy(true);
        notifyError("");
        const result = await apiRequestResult<ApiTaskPartSubmission>(
            apiEndpoints.reviewerScore(selected.taskPartId, selected.teamId, context.subedition.id),
            { score: score === "correct" },
            "PUT",
            navigate,
            fieldsRef.current
        );
        if (result.data) {
            setSubmissions((current) =>
                current.map((item) =>
                    item.taskPartId === selected.taskPartId && item.teamId === selected.teamId
                        ? result.data!
                        : item
                )
            );
            setSelected(null);
            notifyNotice("Zapisano ocenę odpowiedzi.");
        } else
            notifyError(
                result.error?.validationErrors?.length
                    ? result.error.message
                    : result.status === 409
                      ? "Odpowiedź została zmieniona. Odśwież stronę i spróbuj ponownie."
                      : "Nie udało się zapisać oceny."
            );
        setBusy(false);
    };
    return (
        <div className="min-h-screen bg-canvas">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                    Panel recenzenta
                </p>
                <h1 className="mt-2 text-3xl font-bold text-ink-heading">Odpowiedzi do oceny</h1>
                <p className="mt-3 text-ink-secondary">
                    Sprawdź przydzielone odpowiedzi. W razie konfliktu uzgodnij ocenę z drugim
                    recenzentem.
                </p>
                <div className="mt-4">
                    <Button
                        text="Odśwież odpowiedzi i oceny"
                        icon={<FaRedo />}
                        disabled={loading || busy}
                        onClick={() => {
                            setLoading(true);
                            notifyError("");
                            notifyNotice("");
                            setRevision((current) => current + 1);
                        }}
                    />
                </div>

                {error && !selected && (
                    <p role="alert" className="app-status-danger mt-6 rounded-xl border p-3">
                        {error}
                    </p>
                )}
                {loading ? (
                    <p className="mt-8 text-ink-secondary">Ładowanie odpowiedzi…</p>
                ) : submissions.length === 0 ? (
                    <p className="mt-8 text-ink-secondary">Nie masz przydzielonych odpowiedzi.</p>
                ) : (
                    <>
                        <div className="mt-8 grid gap-4 sm:grid-cols-2">
                            <label className="text-sm font-medium text-ink">
                                Edycja
                                <select
                                    className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2.5"
                                    value={editionId}
                                    onChange={(event) => {
                                        const nextEdition = event.target.value;
                                        const nextSubedition = subeditions
                                            .filter((item) => item.editionId === nextEdition)
                                            .filter((item) =>
                                                assignedContexts.some(
                                                    (context) => context.subedition.id === item.id
                                                )
                                            )
                                            .sort(
                                                (a, b) =>
                                                    Date.parse(b.answerClose) -
                                                    Date.parse(a.answerClose)
                                            )[0];
                                        setEditionId(nextEdition);
                                        setSubeditionId(nextSubedition?.id ?? "");
                                        selectedStageRef.current = nextSubedition?.id ?? "";
                                    }}
                                >
                                    {visibleEditions.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="text-sm font-medium text-ink">
                                Seria I etapu
                                <select
                                    className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2.5"
                                    value={subeditionId}
                                    onChange={(event) => {
                                        setSubeditionId(event.target.value);
                                        selectedStageRef.current = event.target.value;
                                    }}
                                >
                                    {visibleSubeditions.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        {visibleSubmissions.length === 0 ? (
                            <p className="mt-6 text-ink-secondary">
                                Brak przydzielonych odpowiedzi w tej serii.
                            </p>
                        ) : (
                            <div className="mt-4 space-y-3">
                                {visibleSubmissions.map((item, index) => (
                                    <article
                                        key={`${item.taskPartId}-${item.teamId}`}
                                        className={`rounded-2xl border p-5 ${conflict(item) ? "border-danger-border bg-danger-soft" : "border-line bg-surface"}`}
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-4">
                                            <div>
                                                <h2 className="font-semibold text-ink-heading">
                                                    {taskMap[item.taskItemId]?.task.name ??
                                                        "Treść zadania niedostępna"}
                                                </h2>
                                                <p className="mt-1 font-medium text-ink">
                                                    {taskMap[
                                                        item.taskItemId
                                                    ]?.task.taskPartDtos?.find(
                                                        (part) => part.id === item.taskPartId
                                                    )?.name ?? "Podpunkt"}
                                                </p>
                                                <p className="mt-1 text-sm text-ink-secondary">
                                                    Odpowiedź {index + 1} ·{" "}
                                                    {conflict(item) ? (
                                                        <span className="inline-flex items-center gap-1 text-danger-text">
                                                            <FaExclamationTriangle aria-hidden="true" />
                                                            Konflikt opinii
                                                        </span>
                                                    ) : ownScore(item) === null ? (
                                                        "Do oceny"
                                                    ) : item.review1Score !== null &&
                                                      item.review2Score !== null ? (
                                                        "Ocena uzgodniona"
                                                    ) : (
                                                        "Twoja ocena zapisana — oczekuje na drugiego recenzenta"
                                                    )}
                                                </p>
                                                <RecordDates
                                                    createdAt={item.createdAt}
                                                    updatedAt={item.updatedAt}
                                                    className="mt-2"
                                                />
                                            </div>
                                            <Button
                                                text={
                                                    ownScore(item) === null ? "Oceń" : "Zmień ocenę"
                                                }
                                                icon={<FaEdit />}
                                                disabled={!taskMap[item.taskItemId]}
                                                onClick={() => open(item)}
                                            />
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </main>
            <Modal
                isOpen={selected !== null}
                onClose={() => {
                    if (!busy) {
                        setSelected(null);
                        notifyError("");
                    }
                }}
                title="Ocena odpowiedzi"
                maxWidth="lg"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            disabled={busy}
                            onClick={() => setSelected(null)}
                        />
                        <Button
                            text={busy ? "Zapisywanie…" : "Zapisz ocenę"}
                            disabled={busy || !score}
                            onClick={() => void save()}
                        />
                    </div>
                }
            >
                {selected && (
                    <div className="space-y-5">
                        <h2 className="text-lg font-semibold text-ink-heading">
                            {taskMap[selected.taskItemId]?.task.name}
                        </h2>
                        {taskMap[selected.taskItemId]?.edition.hasTaskFile && (
                            <a
                                href={`${apiUrl}${apiEndpoints.editionTaskFile(taskMap[selected.taskItemId].edition.id)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex rounded-xl border border-brand-border px-4 py-2 text-sm font-medium text-brand-text"
                            >
                                Otwórz treść zadań (PDF)
                            </a>
                        )}
                        <section>
                            <h3 className="font-semibold text-ink-heading">
                                {taskMap[selected.taskItemId]?.task.taskPartDtos?.find(
                                    (part) => part.id === selected.taskPartId
                                )?.name ?? "Podpunkt"}
                            </h3>
                            <p className="mt-2 whitespace-pre-wrap break-words text-ink-secondary">
                                {
                                    taskMap[selected.taskItemId]?.task.taskPartDtos?.find(
                                        (part) => part.id === selected.taskPartId
                                    )?.description
                                }
                            </p>
                        </section>
                        <section>
                            <h3 className="mb-2 font-semibold text-ink-heading">
                                Odpowiedź drużyny
                            </h3>
                            <p className="whitespace-pre-wrap break-words text-ink">
                                {selected.submission}
                            </p>
                        </section>
                        <p className="text-sm text-ink-secondary">
                            {selected.review1Score !== null && selected.review2Score !== null
                                ? "Wynik sprawdzarki jest niedostępny po ocenie obu recenzentów."
                                : `Wynik sprawdzarki: ${scoreLabel(selected.autoReviewState)}`}
                        </p>
                        {conflict(selected) && (
                            <p className="app-status-danger rounded-xl border p-3">
                                Oceny recenzentów są różne. Uzgodnijcie ocenę, a następnie zmień
                                swoją, jeśli to potrzebne.
                            </p>
                        )}
                        {error && (
                            <p role="alert" className="app-status-danger rounded-xl border p-3">
                                {error}
                            </p>
                        )}
                        <fieldset
                            ref={fieldsRef}
                            data-field="Score"
                            data-validation-label="Twoja ocena"
                            disabled={busy}
                        >
                            <legend className="font-semibold text-ink-heading">Twoja ocena</legend>
                            <div className="mt-3 flex flex-wrap gap-6 text-ink">
                                <label className="flex items-center gap-2">
                                    <input
                                        type="radio"
                                        name="review-score"
                                        checked={score === "correct"}
                                        onChange={() => setScore("correct")}
                                    />{" "}
                                    Poprawna
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="radio"
                                        name="review-score"
                                        checked={score === "incorrect"}
                                        onChange={() => setScore("incorrect")}
                                    />{" "}
                                    Niepoprawna
                                </label>
                            </div>
                        </fieldset>
                    </div>
                )}
            </Modal>
        </div>
    );
}
