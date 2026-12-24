import { useEffect, useId, useState, type FormEvent } from "react";
import { FaEdit, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate, useSearchParams } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import EditionTaskFilePanel from "../../components/EditionTaskFilePanel";
import Modal from "../../components/Modal";
import NumberInput from "../../components/NumberInput";
import RecordDates from "../../components/RecordDates";
import SelectListbox from "../../components/SelectListbox";
import TaskPartAnswersModal from "../../components/TaskPartAnswersModal";
import { useFeedbackNotifier, useFeedbackState } from "../../hooks/useFeedbackState";
import type { ApiEdition, ApiSubedition, ApiTaskItem, ApiTaskPart } from "../../types/models";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../../utils/apiFetcher";
import { isAdmin } from "../../utils/authService";
import { sortTaskParts } from "../../utils/taskPartOrder";
import {
    containsEmoji,
    EMOJI_NAME_ERROR,
    isValidEntityName,
    NAME_MAX_LENGTH,
    NAME_RULE_HINT,
} from "../../utils/textValidation";

type PartForm = {
    key: string;
    name: string;
    description: string;
    maximum: string;
    answers: string;
};
type Mode =
    | { type: "create-task" }
    | { type: "edit-task" | "delete-task"; task: ApiTaskItem }
    | { type: "create-part"; task: ApiTaskItem }
    | { type: "edit-part" | "delete-part"; task: ApiTaskItem; part: ApiTaskPart };
const freshPart = (): PartForm => ({
    key: crypto.randomUUID(),
    name: "Odpowiedź",
    description: "",
    maximum: "200",
    answers: "",
});
const inputClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading focus:border-brand-focus focus:outline-none focus:ring-2 focus:ring-brand-muted";
const actionClass =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-medium text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus disabled:cursor-not-allowed disabled:opacity-50";
const deleteClass =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-danger-text transition hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger-border disabled:cursor-not-allowed disabled:opacity-50";
const isSingleAnswer = (task: ApiTaskItem) =>
    task.taskPartDtos?.length === 1 &&
    task.taskPartDtos[0].name.trim().toLocaleLowerCase("pl-PL") === "odpowiedź";
const nextPartName = (parts: readonly { name: string }[]) => {
    for (let index = 0; ; index++) {
        const name = index < 26 ? `${String.fromCharCode(97 + index)})` : `Pole ${index + 1}`;
        if (
            !parts.some((part) =>
                part.name.trim().toLocaleLowerCase().startsWith(name.toLocaleLowerCase())
            )
        )
            return name;
    }
};
const titleFor = (mode: Mode | null) =>
    mode?.type === "create-task"
        ? "Dodaj zadanie"
        : mode?.type === "edit-task"
          ? "Edytuj zadanie"
          : mode?.type === "delete-task"
            ? "Usuń zadanie"
            : mode?.type === "create-part"
              ? "Dodaj podpunkt"
              : mode?.type === "edit-part"
                ? "Edytuj podpunkt"
                : "Usuń podpunkt";
const answersOf = (value: string) => [
    ...new Map(
        value
            .split(/\r?\n/)
            .map((answer) => answer.trim())
            .filter(Boolean)
            .map((answer) => [answer.toLocaleLowerCase(), answer])
    ).values(),
];

export default function CompetitionTasksScreen() {
    const navigate = useNavigate();
    const canEditExisting = isAdmin();
    const taskFormId = useId();
    const [params] = useSearchParams();
    const [editions, setEditions] = useState<ApiEdition[]>([]);
    const [editionId, setEditionId] = useState("");
    const [series, setSeries] = useState<ApiSubedition[]>([]);
    const [seriesId, setSeriesId] = useState("");
    const [tasks, setTasks] = useState<ApiTaskItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [editionRevision, setEditionRevision] = useState(0);
    const [revision, setRevision] = useState(0);
    const [mode, setMode] = useState<Mode | null>(null);
    const [busy, setBusy] = useState(false);
    const [fileBusy, setFileBusy] = useState(false);
    const [error, setError, notifyError] = useFeedbackState<string>("", "error");
    const notifyNotice = useFeedbackNotifier<string>("success");
    const [name, setName] = useState("");
    const [primary, setPrimary] = useState(true);
    const [secondary, setSecondary] = useState(false);
    const [parts, setParts] = useState<PartForm[]>([freshPart()]);
    const [multiple, setMultiple] = useState(false);
    const [confirmSingle, setConfirmSingle] = useState(false);
    const [answerPart, setAnswerPart] = useState<ApiTaskPart | null>(null);
    const edition = editions.find((e) => e.id === editionId);
    const locked = busy || fileBusy || mode !== null || answerPart !== null;
    const simplePart = mode?.type === "edit-part" && isSingleAnswer(mode.task);
    const formParts = mode?.type === "create-task" && !multiple ? parts.slice(0, 1) : parts;
    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiEdition>(
            `${apiEndpoints.editions}?${firstPage}&States=ACTIVE&States=INACTIVE&States=CLOSED`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                setEditions(result.data);
                setEditionId((current) =>
                    result.data!.some((e) => e.id === current)
                        ? current
                        : (result.data!.find((e) => e.id === params.get("edition"))?.id ??
                          result.data!.find((e) => e.state === "ACTIVE")?.id ??
                          result.data![0]?.id ??
                          "")
                );
            } else {
                setError("Nie udało się pobrać edycji.");
                setLoading(false);
            }
        });
        return () => {
            active = false;
        };
    }, [editionRevision, navigate, params, setError]);
    useEffect(() => {
        setSeries([]);
        setSeriesId("");
        setTasks([]);
        if (!editionId) return;
        let active = true;
        setLoading(true);
        setError("");
        void apiListRequestResult<ApiSubedition>(
            `${apiEndpoints.subeditions(editionId)}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                const available =
                    edition?.state === "CLOSED"
                        ? []
                        : result.data.filter((s) => s.state !== "CLOSED");
                setSeries(available);
                setSeriesId(
                    available.find(
                        (s) => s.id === (params.get("series") ?? params.get("subedition"))
                    )?.id ??
                        available[0]?.id ??
                        ""
                );
            } else setError("Nie udało się pobrać serii I etapu.");
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [editionId, edition?.state, navigate, params, setError]);
    useEffect(() => {
        setTasks([]);
        if (!seriesId) return;
        let active = true;
        setLoading(true);
        setError("");
        void apiListRequestResult<ApiTaskItem>(
            `${apiEndpoints.competitionTasks(editionId, seriesId)}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) setTasks(result.data);
            else setError("Nie udało się pobrać zadań.");
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [editionId, seriesId, revision, navigate, setError]);
    const open = (next: Mode) => {
        notifyError("");
        notifyNotice("");
        setMode(next);
        setMultiple(false);
        setConfirmSingle(false);
        setName("task" in next ? next.task.name : "");
        setPrimary("task" in next ? next.task.isPrimarySchoolTask : true);
        setSecondary("task" in next ? next.task.isSecondarySchoolTask : false);
        setParts(
            "part" in next
                ? [
                      {
                          key: next.part.id,
                          name: next.part.name,
                          description: next.part.description,
                          maximum: String(next.part.maxSubmissionLength),
                          answers: "",
                      },
                  ]
                : [
                      {
                          ...freshPart(),
                          ...(next.type === "create-part"
                              ? { name: nextPartName(next.task.taskPartDtos ?? []) }
                              : {}),
                      },
                  ]
        );
    };
    const submit = async (event: FormEvent) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (busy || !mode || !seriesId || confirmSingle) return;
        if (
            mode.type !== "delete-task" &&
            mode.type !== "delete-part" &&
            (containsEmoji(name) || parts.some((part) => containsEmoji(part.name)))
        ) {
            setError(EMOJI_NAME_ERROR);
            return;
        }
        const taskMode = mode.type === "create-task" || mode.type === "edit-task";
        const deleting = mode.type === "delete-task" || mode.type === "delete-part";
        if (taskMode && (!name.trim() || (!primary && !secondary))) {
            notifyError("Podaj nazwę zadania i wybierz co najmniej jedną kategorię szkół.");
            return;
        }
        const needsParts =
            mode.type === "create-task" || mode.type === "create-part" || mode.type === "edit-part";
        if (
            !deleting &&
            ((taskMode && !isValidEntityName(name.trim())) ||
                (needsParts &&
                    !(mode.type === "create-task" && !multiple) &&
                    formParts.some((part) => !isValidEntityName(part.name.trim()))))
        ) {
            notifyError(`Nazwa zadania lub pola odpowiedzi: ${NAME_RULE_HINT}`);
            return;
        }
        if (
            needsParts &&
            (!formParts.length ||
                formParts.some(
                    (p) =>
                        (!(mode.type === "create-task" && !multiple) && !p.name.trim()) ||
                        !Number.isSafeInteger(Number(p.maximum)) ||
                        Number(p.maximum) < 1 ||
                        !p.maximum.trim() ||
                        answersOf(p.answers).some((answer) => answer.length > Number(p.maximum))
                ))
        ) {
            notifyError(
                "Podaj nazwę pola i dodatni całkowity limit znaków. Wzorce muszą mieścić się w limicie."
            );
            return;
        }
        if (
            needsParts &&
            new Set(formParts.map((p) => p.name.trim().toLocaleLowerCase())).size !==
                formParts.length
        ) {
            notifyError("Nazwy podpunktów muszą się różnić.");
            return;
        }
        const partPayload = formParts.map((p) => ({
            name: mode.type === "create-task" && !multiple ? "Odpowiedź" : p.name.trim(),
            description: p.description.trim(),
            maxSubmissionLength: Number(p.maximum),
            taskAnswerCreateDtos: answersOf(p.answers).map((answer) => ({ answer })),
        }));
        let url = apiEndpoints.competitionTasks(editionId, seriesId),
            method: "POST" | "PUT" | "DELETE" = "POST",
            body: unknown;
        if (mode.type === "create-task")
            body = {
                name: name.trim(),
                isPrimarySchoolTask: primary,
                isSecondarySchoolTask: secondary,
                taskPartCreateDtos: partPayload,
            };
        else if (mode.type === "edit-task") {
            url = apiEndpoints.competitionTask(editionId, seriesId, mode.task.id);
            method = "PUT";
            body = {
                name: name.trim(),
                isPrimarySchoolTask: primary,
                isSecondarySchoolTask: secondary,
            };
        } else if (mode.type === "delete-task") {
            url = apiEndpoints.competitionTask(editionId, seriesId, mode.task.id);
            method = "DELETE";
            body = null;
        } else {
            url = apiEndpoints.taskParts(mode.task.id) + ("part" in mode ? `/${mode.part.id}` : "");
            method =
                mode.type === "delete-part" ? "DELETE" : mode.type === "edit-part" ? "PUT" : "POST";
            body =
                mode.type === "delete-part"
                    ? null
                    : mode.type === "edit-part"
                      ? {
                            name: partPayload[0].name,
                            description: partPayload[0].description,
                            maxSubmissionLength: partPayload[0].maxSubmissionLength,
                        }
                      : partPayload[0];
        }
        setBusy(true);
        notifyError("");
        const result = await apiRequestResult(url, body, method, navigate, validationScope);
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            setMode(null);
            notifyNotice(deleting ? "Usunięto wybrany element." : "Zapisano formularz odpowiedzi.");
            setRevision((value) => value + 1);
        } else
            notifyError(
                result.error?.message ?? "Nie udało się zapisać zmian. Formularz został zachowany."
            );
        setBusy(false);
    };
    const changePart = (key: string, field: keyof PartForm, value: string) =>
        setParts((current) =>
            current.map((part) => (part.key === key ? { ...part, [field]: value } : part))
        );
    const changeFormat = (withParts: boolean) => {
        if (!withParts && parts.length > 1) {
            setConfirmSingle(true);
            return;
        }
        setMultiple(withParts);
        setConfirmSingle(false);
        if (withParts)
            setParts((items) =>
                items.map((part, index) =>
                    index === 0 && part.name === "Odpowiedź" ? { ...part, name: "a)" } : part
                )
            );
    };
    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <header className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Konkurs
                    </p>
                    <h1 className="mt-1 text-3xl font-bold">Zadania konkursowe</h1>
                    <p className="mt-3 text-ink-secondary">
                        Wgraj wspólny plik z treścią i przygotuj zadania oraz pola odpowiedzi w
                        seriach I etapu.
                    </p>
                </header>
                <fieldset
                    disabled={locked}
                    className="mb-6 rounded-2xl border border-line bg-surface p-5"
                >
                    <div>
                        <p id="task-edition" className="mb-2 text-sm font-semibold">
                            Edycja
                        </p>
                        <SelectListbox
                            value={editionId}
                            options={editions.map((e) => ({ value: e.id, label: e.name }))}
                            onChange={setEditionId}
                            ariaLabelledBy="task-edition"
                        />
                    </div>
                </fieldset>
                {edition && (
                    <EditionTaskFilePanel
                        key={edition.id}
                        edition={edition}
                        canManageAvailability={canEditExisting}
                        onSaved={() => setEditionRevision((value) => value + 1)}
                        onBusyChange={setFileBusy}
                        disabled={mode !== null || answerPart !== null}
                    />
                )}
                <fieldset
                    disabled={locked}
                    className="mb-6 rounded-2xl border border-brand-border bg-brand-soft p-5 shadow-sm"
                >
                    <p id="task-series" className="mb-2 text-lg font-bold text-ink-heading">
                        Seria I etapu
                    </p>
                    <SelectListbox
                        value={seriesId}
                        options={series.map((s) => ({ value: s.id, label: s.name }))}
                        onChange={setSeriesId}
                        ariaLabelledBy="task-series"
                    />
                    <p className="mt-3 text-sm text-ink-secondary">
                        Wybierz serię, dla której przygotowujesz formularze odpowiedzi. Dodawane
                        poniżej zadania trafią do wybranej serii.
                    </p>
                </fieldset>
                {error && !mode && !answerPart && (
                    <p role="alert" className="app-status-danger mb-5 rounded-xl border p-4">
                        {error}
                    </p>
                )}

                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-semibold">Formularze odpowiedzi</h2>
                    <Button
                        text="Dodaj zadanie"
                        icon={<FaPlus />}
                        disabled={locked || loading || !seriesId}
                        onClick={() => open({ type: "create-task" })}
                    />
                </div>
                {loading ? (
                    <p role="status" className="py-6 text-ink-secondary">
                        Ładowanie zadań…
                    </p>
                ) : !seriesId ? (
                    <p className="text-ink-secondary">
                        Brak dostępnych niezakończonych serii w tej edycji.
                    </p>
                ) : !tasks.length ? (
                    <p className="rounded-xl border border-dashed border-line-strong p-6 text-ink-secondary">
                        Nie dodano jeszcze zadań do tej serii.
                    </p>
                ) : (
                    <div className="space-y-5">
                        {tasks.map((task) => {
                            const taskParts = sortTaskParts(task.taskPartDtos);
                            const single = isSingleAnswer(task);
                            return (
                                <section
                                    key={task.id}
                                    className="overflow-hidden rounded-2xl border border-line bg-surface"
                                >
                                    <header className="px-5 pt-6 sm:px-6">
                                        <h3 className="break-words text-xl font-semibold">
                                            {task.name}
                                        </h3>
                                        <p className="mt-2 text-sm text-ink-secondary">
                                            {task.isPrimarySchoolTask
                                                ? "Podstawowe i ponadpodstawowe"
                                                : task.isSecondarySchoolTask
                                                  ? "Ponadpodstawowe"
                                                  : "Bez kategorii"}
                                            {" · "}
                                            {single
                                                ? "Jedna odpowiedź"
                                                : `Pola odpowiedzi: ${taskParts.length}`}
                                        </p>
                                    </header>
                                    <ul
                                        className={`px-5 py-6 sm:px-6 ${single ? "" : "space-y-5"}`}
                                    >
                                        {taskParts.map((part) => (
                                            <li
                                                key={part.id}
                                                className={
                                                    single
                                                        ? ""
                                                        : "overflow-hidden rounded-xl border border-line bg-surface-muted/40"
                                                }
                                            >
                                                <div className={single ? "" : "p-5"}>
                                                    {!single && (
                                                        <h4 className="break-words font-semibold">
                                                            {part.name}
                                                        </h4>
                                                    )}
                                                    {part.description && (
                                                        <p
                                                            className={`${single ? "" : "mt-2"} whitespace-pre-wrap break-words text-sm text-ink-secondary`}
                                                        >
                                                            {part.description}
                                                        </p>
                                                    )}
                                                    <p className="mt-3 text-sm text-ink-muted">
                                                        Limit znaków: {part.maxSubmissionLength}
                                                        {" · "}Wzorce odpowiedzi:{" "}
                                                        {part.taskAnswerDtos?.length ?? 0}
                                                    </p>
                                                    <RecordDates
                                                        createdAt={task.createdAt}
                                                        updatedAt={task.updatedAt}
                                                        className="mt-2"
                                                    />
                                                </div>
                                                <div
                                                    className={`flex flex-wrap items-center gap-3 ${single ? "mt-4" : "border-t border-line px-5 py-3"}`}
                                                >
                                                    {canEditExisting && (
                                                        <button
                                                            type="button"
                                                            className={actionClass}
                                                            disabled={locked}
                                                            onClick={() =>
                                                                open({
                                                                    type: "edit-part",
                                                                    task,
                                                                    part,
                                                                })
                                                            }
                                                        >
                                                            <FaEdit aria-hidden="true" />
                                                            {single
                                                                ? "Ustawienia odpowiedzi"
                                                                : "Edytuj podpunkt"}
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className={actionClass}
                                                        disabled={locked}
                                                        onClick={() => setAnswerPart(part)}
                                                    >
                                                        Wzorce odpowiedzi
                                                    </button>
                                                    {canEditExisting && !single && (
                                                        <button
                                                            type="button"
                                                            className={`${deleteClass} sm:ml-auto`}
                                                            disabled={
                                                                locked || taskParts.length <= 1
                                                            }
                                                            title={
                                                                taskParts.length <= 1
                                                                    ? "Zadanie musi mieć co najmniej jedno pole odpowiedzi."
                                                                    : undefined
                                                            }
                                                            onClick={() =>
                                                                open({
                                                                    type: "delete-part",
                                                                    task,
                                                                    part,
                                                                })
                                                            }
                                                        >
                                                            <FaTrash aria-hidden="true" />
                                                            Usuń podpunkt
                                                        </button>
                                                    )}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                    <footer className="flex flex-wrap items-center gap-3 border-t border-line bg-surface-muted/50 px-5 py-4 sm:px-6">
                                        {canEditExisting && (
                                            <button
                                                type="button"
                                                className={actionClass}
                                                disabled={locked}
                                                onClick={() => open({ type: "edit-task", task })}
                                            >
                                                <FaEdit aria-hidden="true" />
                                                Edytuj zadanie
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className={actionClass}
                                            disabled={locked}
                                            onClick={() => open({ type: "create-part", task })}
                                        >
                                            <FaPlus aria-hidden="true" />
                                            Dodaj podpunkt
                                        </button>
                                        {canEditExisting && (
                                            <button
                                                type="button"
                                                className={`${deleteClass} sm:ml-auto`}
                                                disabled={locked}
                                                onClick={() => open({ type: "delete-task", task })}
                                            >
                                                <FaTrash aria-hidden="true" />
                                                Usuń zadanie
                                            </button>
                                        )}
                                    </footer>
                                </section>
                            );
                        })}
                    </div>
                )}
            </main>
            <Modal
                isOpen={mode !== null}
                onClose={() => {
                    if (!busy) {
                        setMode(null);
                        notifyError("");
                    }
                }}
                footer={
                    <div className="flex flex-wrap justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            disabled={busy}
                            onClick={() => {
                                setMode(null);
                                notifyError("");
                            }}
                        />
                        <Button
                            variant={mode?.type.startsWith("delete") ? "danger" : "primary"}
                            text={
                                busy
                                    ? "Zapisywanie…"
                                    : mode?.type.startsWith("delete")
                                      ? "Potwierdź usunięcie"
                                      : "Zapisz"
                            }
                            type="submit"
                            form={taskFormId}
                            disabled={busy || confirmSingle}
                        />
                    </div>
                }
                title={simplePart ? "Ustawienia odpowiedzi" : titleFor(mode)}
                maxWidth="xl"
            >
                <form
                    id={taskFormId}
                    onSubmit={(event) => void submit(event)}
                    className="space-y-5"
                >
                    {error && (
                        <p role="alert" className="app-status-danger rounded-xl border p-3">
                            {error}
                        </p>
                    )}
                    <fieldset disabled={busy} className="space-y-5">
                        {mode?.type === "delete-task" || mode?.type === "delete-part" ? (
                            <p>
                                Usunąć „{"part" in mode ? mode.part.name : mode.task.name}” wraz z
                                powiązanymi odpowiedziami i ocenami? Tej operacji nie można cofnąć.
                            </p>
                        ) : (
                            <>
                                {(mode?.type === "create-task" || mode?.type === "edit-task") && (
                                    <>
                                        <label className="block text-sm font-medium">
                                            Nazwa zadania
                                            <input
                                                data-field="Name"
                                                data-validation="entity-name"
                                                maxLength={NAME_MAX_LENGTH}
                                                required
                                                value={name}
                                                onChange={(event) => setName(event.target.value)}
                                                className={inputClass}
                                            />
                                        </label>
                                        <div className="flex flex-wrap gap-5">
                                            <label className="flex items-center gap-2">
                                                <input
                                                    type="checkbox"
                                                    checked={primary}
                                                    onChange={(event) =>
                                                        setPrimary(event.target.checked)
                                                    }
                                                />
                                                Dla szkół podstawowych
                                            </label>
                                            <label className="flex items-center gap-2">
                                                <input
                                                    type="checkbox"
                                                    checked={secondary}
                                                    onChange={(event) =>
                                                        setSecondary(event.target.checked)
                                                    }
                                                />
                                                Dla szkół ponadpodstawowych
                                            </label>
                                        </div>
                                        <p className="text-sm text-ink-secondary">
                                            Zadania podstawowe są również dostępne dla szkół
                                            ponadpodstawowych. Pełna treść pozostaje we wspólnym
                                            pliku PDF.
                                        </p>
                                    </>
                                )}
                                {mode?.type === "create-task" && (
                                    <fieldset className="rounded-xl border border-line bg-surface-muted/50 p-5">
                                        <legend className="px-1 font-semibold">
                                            Sposób odpowiadania
                                        </legend>
                                        <div className="flex flex-wrap gap-x-8 gap-y-4">
                                            <label className="flex cursor-pointer items-center gap-2">
                                                <input
                                                    type="radio"
                                                    name="answer-format"
                                                    checked={!multiple}
                                                    onChange={() => changeFormat(false)}
                                                />
                                                Jedna odpowiedź
                                            </label>
                                            <label className="flex cursor-pointer items-center gap-2">
                                                <input
                                                    type="radio"
                                                    name="answer-format"
                                                    checked={multiple}
                                                    onChange={() => changeFormat(true)}
                                                />
                                                Odpowiedzi na podpunkty
                                            </label>
                                        </div>
                                        <p className="mt-3 text-sm text-ink-secondary">
                                            {multiple
                                                ? "Dodaj osobne pole dla każdego podpunktu, np. a), b), c)."
                                                : "Jedno pole odpowiedzi na całe zadanie. Nie trzeba dodawać ani nazywać podpunktu."}
                                        </p>
                                        {confirmSingle && (
                                            <div
                                                role="alert"
                                                className="mt-4 rounded-xl border border-line-strong bg-surface p-4"
                                            >
                                                <p>
                                                    Pozostanie tylko pierwsze pole odpowiedzi.
                                                    Pozostałe podpunkty nie zostaną zapisane. Ich
                                                    treść zachowamy do czasu zamknięcia tego
                                                    formularza, więc możesz jeszcze wrócić do
                                                    podpunktów.
                                                </p>
                                                <div className="mt-4 flex flex-wrap gap-3">
                                                    <button
                                                        type="button"
                                                        className={actionClass}
                                                        onClick={() => {
                                                            setMultiple(false);
                                                            setConfirmSingle(false);
                                                        }}
                                                    >
                                                        Zostaw jedną odpowiedź
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={actionClass}
                                                        onClick={() => setConfirmSingle(false)}
                                                    >
                                                        Zachowaj podpunkty
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </fieldset>
                                )}
                                {mode?.type === "create-part" && isSingleAnswer(mode.task) && (
                                    <p className="rounded-xl border border-line bg-surface-muted p-4 text-sm text-ink-secondary">
                                        Po dodaniu podpunktu zadanie będzie miało kilka pól
                                        odpowiedzi. Dotychczasowe pole „Odpowiedź”, jego wzorce i
                                        zapisane odpowiedzi drużyn pozostaną bez zmian.
                                    </p>
                                )}
                                {mode?.type !== "edit-task" &&
                                    formParts.map((part, index) => (
                                        <section
                                            key={part.key}
                                            className="space-y-5 rounded-xl border border-line bg-surface-muted/30 p-5"
                                        >
                                            <h3 className="font-semibold">
                                                {(mode?.type === "create-task" && !multiple) ||
                                                simplePart
                                                    ? "Odpowiedź na zadanie"
                                                    : mode?.type === "edit-part"
                                                      ? `Podpunkt — ${mode.part.name}`
                                                      : mode?.type === "create-part"
                                                        ? "Nowy podpunkt"
                                                        : `Podpunkt ${index + 1}`}
                                            </h3>
                                            {!(
                                                (mode?.type === "create-task" && !multiple) ||
                                                simplePart
                                            ) && (
                                                <label className="block text-sm font-medium">
                                                    Nazwa podpunktu lub pola
                                                    <input
                                                        data-validation-label={`Podpunkt ${index + 1} — nazwa`}
                                                        data-unique-group="part-names"
                                                        data-field={
                                                            mode?.type === "create-task"
                                                                ? `TaskPartCreateDtos[${index}].Name`
                                                                : "Name"
                                                        }
                                                        data-validation="entity-name"
                                                        maxLength={NAME_MAX_LENGTH}
                                                        required
                                                        value={part.name}
                                                        onChange={(event) =>
                                                            changePart(
                                                                part.key,
                                                                "name",
                                                                event.target.value
                                                            )
                                                        }
                                                        className={inputClass}
                                                        placeholder="np. a)"
                                                    />
                                                </label>
                                            )}
                                            <label className="block text-sm font-medium">
                                                Instrukcja pola (opcjonalnie)
                                                <textarea
                                                    rows={2}
                                                    value={part.description}
                                                    onChange={(event) =>
                                                        changePart(
                                                            part.key,
                                                            "description",
                                                            event.target.value
                                                        )
                                                    }
                                                    className={inputClass}
                                                    placeholder="np. Podaj sam wynik, bez jednostki."
                                                />
                                            </label>
                                            <div className="block text-sm font-medium">
                                                <NumberInput
                                                    label="Maksymalna długość odpowiedzi"
                                                    required
                                                    min="1"
                                                    step="1"
                                                    value={part.maximum}
                                                    onValueChange={(value) =>
                                                        changePart(part.key, "maximum", value)
                                                    }
                                                    className={inputClass}
                                                />
                                            </div>
                                            {mode?.type !== "edit-part" && (
                                                <label className="block text-sm font-medium">
                                                    Wzorce poprawnej odpowiedzi — po jednym w
                                                    wierszu
                                                    <textarea
                                                        rows={3}
                                                        value={part.answers}
                                                        onChange={(event) =>
                                                            changePart(
                                                                part.key,
                                                                "answers",
                                                                event.target.value
                                                            )
                                                        }
                                                        className={inputClass}
                                                        placeholder={"np. 1/2\n0,5"}
                                                    />
                                                    <span className="mt-1 block text-xs text-ink-secondary">
                                                        Możesz zostawić puste do ręcznego oceniania.
                                                    </span>
                                                </label>
                                            )}
                                            {mode?.type === "create-task" &&
                                                multiple &&
                                                parts.length > 1 && (
                                                    <div className="flex justify-end border-t border-line pt-4">
                                                        <button
                                                            type="button"
                                                            className={deleteClass}
                                                            onClick={() =>
                                                                setParts((items) =>
                                                                    items.filter(
                                                                        (item) =>
                                                                            item.key !== part.key
                                                                    )
                                                                )
                                                            }
                                                        >
                                                            <FaTrash aria-hidden="true" />
                                                            Usuń podpunkt
                                                        </button>
                                                    </div>
                                                )}
                                        </section>
                                    ))}
                                {mode?.type === "create-task" && multiple && (
                                    <button
                                        type="button"
                                        className={actionClass}
                                        onClick={() =>
                                            setParts((items) => [
                                                ...items,
                                                { ...freshPart(), name: nextPartName(items) },
                                            ])
                                        }
                                    >
                                        <FaPlus aria-hidden="true" />
                                        Dodaj podpunkt
                                    </button>
                                )}
                            </>
                        )}
                    </fieldset>
                </form>
            </Modal>
            {answerPart && (
                <TaskPartAnswersModal
                    key={answerPart.id}
                    part={answerPart}
                    canEditExisting={canEditExisting}
                    onClose={() => setAnswerPart(null)}
                    onSaved={() => setRevision((value) => value + 1)}
                />
            )}
        </div>
    );
}
