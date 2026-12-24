import { useCallback, useEffect, useRef, useState } from "react";
import { FaEdit, FaPlus } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier, useFeedbackState } from "../hooks/useFeedbackState";
import type { User } from "../types/models";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiRequestResult } from "../utils/apiFetcher";
import Button from "./Button";
import Modal from "./Modal";
import SelectListbox from "./SelectListbox";

type PairProgress = {
    reviewer1Id: string;
    reviewer2Id: string;
    total: number;
    reviewer1Reviewed: number;
    reviewer2Reviewed: number;
};
type TaskProgress = {
    totalSubmissions: number;
    unassigned: number;
    incomplete: number;
    pairs: PairProgress[];
};

export default function TaskAssignmentStatus({
    taskId,
    subeditionId,
    reviewers,
}: {
    taskId: string;
    subeditionId: string;
    reviewers: User[];
}) {
    const fieldsRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();
    const [progress, setProgress] = useState<TaskProgress | null>(null);
    const [error, setError, notifyError] = useFeedbackState<string>("", "error");
    const notifyNotice = useFeedbackNotifier<string>("success");
    const [modal, setModal] = useState<"assign" | "replace" | null>(null);
    const [first, setFirst] = useState("");
    const [second, setSecond] = useState("");
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let active = true;
        void apiRequestResult<TaskProgress>(
            apiEndpoints.taskReviewProgress(taskId),
            null,
            "GET",
            navigate
        ).then((summary) => {
            if (!active) return;
            if (summary.data) {
                setProgress(summary.data);
            } else setError("Nie udało się pobrać przydziałów. Odśwież stronę i spróbuj ponownie.");
        });
        return () => {
            active = false;
        };
    }, [taskId, navigate, revision, setError]);

    const close = useCallback(() => {
        if (!busy) {
            setModal(null);
            notifyError("");
        }
    }, [busy, notifyError]);
    const names = new Map(
        reviewers.map((u) => [u.id, [u.nameFirst, u.nameLast].filter(Boolean).join(" ") || u.email])
    );
    const label = (id: string) => names.get(id) ?? `Niedostępny recenzent (${id})`;
    const options = [
        { value: "", label: "Wybierz recenzenta" },
        ...reviewers.map((u) => ({
            value: u.id,
            label: label(u.id) === u.email ? u.email : `${label(u.id)} (${u.email})`,
        })),
    ];
    const unassigned = progress?.unassigned ?? 0;
    const incomplete = progress?.incomplete ?? 0;
    const pairs = new Map<
        string,
        { ids: string[]; count: number; scores: Record<string, number> }
    >();
    for (const s of progress?.pairs ?? []) {
        const ids = [s.reviewer1Id, s.reviewer2Id].sort();
        const key = ids.join(":");
        const pair = pairs.get(key) ?? { ids, count: 0, scores: {} };
        pair.count += s.total;
        pair.scores[s.reviewer1Id] = (pair.scores[s.reviewer1Id] ?? 0) + s.reviewer1Reviewed;
        pair.scores[s.reviewer2Id] = (pair.scores[s.reviewer2Id] ?? 0) + s.reviewer2Reviewed;
        pairs.set(key, pair);
    }
    const assignedIds = new Set([...pairs.values()].flatMap((pair) => pair.ids));
    const assignedOptions = [
        ...options.filter((option) => !option.value || assignedIds.has(option.value)),
        ...[...assignedIds]
            .filter((id) => !names.has(id))
            .map((id) => ({ value: id, label: label(id) })),
    ];
    const affectedPairs = [...pairs.values()].filter((pair) => pair.ids.includes(first));
    const forbidden = new Set(affectedPairs.flatMap((pair) => pair.ids));
    const existingPair = pairs.size === 1 ? [...pairs.values()][0].ids : null;
    const canAssign = unassigned > 0 && incomplete === 0 && pairs.size <= 1;
    const save = async () => {
        if (
            !first ||
            !second ||
            first === second ||
            (modal === "replace" && forbidden.has(second))
        ) {
            notifyError(
                "Wybierz dwie różne osoby, które nie tworzą już pary przy zmienianych odpowiedziach."
            );
            return;
        }
        setBusy(true);
        notifyError("");
        const result = await apiRequestResult(
            modal === "assign"
                ? apiEndpoints.assignReviewers(subeditionId, taskId)
                : apiEndpoints.updateAssignedReviewer(subeditionId, taskId),
            modal === "assign"
                ? { reviewer1Id: first, reviewer2Id: second }
                : { oldReviewer: first, newReviewer: second },
            "PUT",
            navigate,
            fieldsRef.current
        );
        if (result.status && result.status >= 200 && result.status < 300) {
            setModal(null);
            notifyNotice(
                modal === "assign"
                    ? "Przydzielono parę recenzentów."
                    : "Nowy recenzent przejął wszystkie odpowiedzi poprzednika w tym zadaniu."
            );
            setProgress(null);
            setRevision((current) => current + 1);
        } else
            notifyError(
                result.error?.validationErrors?.length
                    ? result.error.message
                    : "Nie udało się zapisać przydziału. Odśwież dane i sprawdź konta recenzentów oraz termin odpowiedzi."
            );
        setBusy(false);
    };
    return (
        <div className="mt-4 space-y-3">
            {error && !modal && (
                <p role="alert" className="app-status-danger rounded-xl border p-3">
                    {error}
                </p>
            )}
            {!progress ? (
                !error && (
                    <p role="status" className="text-sm text-ink-secondary">
                        Ładowanie przydziałów…
                    </p>
                )
            ) : (
                <>
                    <p className="text-sm text-ink-secondary">
                        Odpowiedzi: {progress.totalSubmissions} · Bez przydziału: {unassigned}
                    </p>
                    {progress.totalSubmissions === 0 && (
                        <p className="text-sm text-ink-secondary">
                            Brak odpowiedzi dla tego zadania — nie ma jeszcze czego przydzielać.
                        </p>
                    )}
                    {[...pairs.entries()].map(([key, pair]) => (
                        <div
                            key={key}
                            className="rounded-xl border border-brand-border bg-brand-muted p-4"
                        >
                            <p className="font-semibold text-ink-heading">Para recenzentów</p>
                            <p className="mt-1 text-sm text-ink-secondary">
                                Odpowiedzi w tym zestawie: {pair.count}
                            </p>
                            <div className="mt-3 space-y-3">
                                {[...new Set(pair.ids)].map((id) => (
                                    <div
                                        key={id}
                                        className="flex flex-wrap items-center justify-between gap-2"
                                    >
                                        <span className="text-sm text-ink">
                                            <strong>{label(id)}</strong> · oceniono:{" "}
                                            {pair.scores[id] ?? 0} / {pair.count}
                                        </span>
                                        <Button
                                            text={`Zmień: ${label(id)}`}
                                            icon={<FaEdit />}
                                            onClick={() => {
                                                setFirst(id);
                                                setSecond("");
                                                notifyError("");
                                                setModal("replace");
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                    {incomplete > 0 && (
                        <p role="alert" className="app-status-danger rounded-xl border p-3 text-sm">
                            Niepełny przydział przy {incomplete} odpowiedziach — sprawdź dane na
                            serwerze.
                        </p>
                    )}
                    {unassigned > 0 && pairs.size > 1 && (
                        <p role="alert" className="app-status-danger rounded-xl border p-3 text-sm">
                            Nie można ustalić jednej pary dla nieprzydzielonych odpowiedzi. Sprawdź
                            przydziały na serwerze.
                        </p>
                    )}
                    <p className="text-sm text-ink-secondary">
                        Zastępca przejmuje wszystkie odpowiedzi poprzednika w tym zadaniu wraz z
                        wystawionymi ocenami.
                    </p>
                    <div className="flex flex-wrap gap-3">
                        {canAssign && (
                            <Button
                                text="Przydziel parę"
                                icon={<FaPlus />}
                                disabled={reviewers.length < 2}
                                onClick={() => {
                                    setFirst(existingPair?.[0] ?? "");
                                    setSecond(existingPair?.[1] ?? "");
                                    notifyError("");
                                    setModal("assign");
                                }}
                            />
                        )}
                    </div>
                    {reviewers.length < 2 && (
                        <p className="text-sm text-ink-secondary">
                            Potrzebne są co najmniej dwa konta recenzentów.
                        </p>
                    )}
                </>
            )}
            <Modal
                isOpen={modal !== null}
                onClose={close}
                title={modal === "assign" ? "Przydziel parę recenzentów" : "Zmień recenzenta"}
                maxWidth="lg"
                footer={
                    <div className="flex flex-wrap justify-end gap-3">
                        <Button variant="secondary" text="Anuluj" disabled={busy} onClick={close} />
                        <Button
                            text={busy ? "Zapisywanie…" : "Zapisz"}
                            disabled={busy || !first || !second}
                            onClick={() => void save()}
                        />
                    </div>
                }
            >
                <p className="text-sm text-ink-secondary">
                    {modal === "assign"
                        ? `Para zostanie przydzielona do ${unassigned} nieprzydzielonych odpowiedzi.`
                        : "Zmiana obejmuje również ocenione odpowiedzi i konflikty ocen. Zapisane oceny zachowają dotychczasowe wartości."}
                </p>
                {existingPair && modal === "assign" && (
                    <p className="mt-2 text-sm text-ink-secondary">
                        Zachowaj istniejącą parę, aby odpowiedzi nie były rozdzielone między różne
                        pary.
                    </p>
                )}
                {error && (
                    <p role="alert" className="app-status-danger mt-4 rounded-xl border p-3">
                        {error}
                    </p>
                )}
                <div ref={fieldsRef} className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                        <span id="reviewer-first" className="mb-2 block text-sm text-ink">
                            {modal === "assign" ? "Recenzent 1" : "Zastępowany recenzent"}
                        </span>
                        {existingPair && modal === "assign" ? (
                            <p className="py-3 text-ink">{label(first)}</p>
                        ) : (
                            <SelectListbox
                                required
                                fieldName={modal === "assign" ? "Reviewer1Id" : "OldReviewer"}
                                inline
                                ariaLabelledBy="reviewer-first"
                                value={first}
                                options={
                                    modal === "replace"
                                        ? assignedOptions
                                        : options.filter((o) => !o.value || o.value !== second)
                                }
                                onChange={(id) => {
                                    setFirst(id);
                                    if (modal === "replace") setSecond("");
                                }}
                            />
                        )}
                    </div>
                    <div>
                        <span id="reviewer-second" className="mb-2 block text-sm text-ink">
                            {modal === "assign" ? "Recenzent 2" : "Nowy recenzent"}
                        </span>
                        {existingPair && modal === "assign" ? (
                            <p className="py-3 text-ink">{label(second)}</p>
                        ) : (
                            <SelectListbox
                                required
                                fieldName={modal === "assign" ? "Reviewer2Id" : "NewReviewer"}
                                inline
                                ariaLabelledBy="reviewer-second"
                                value={second}
                                options={options.filter(
                                    (o) =>
                                        !o.value ||
                                        (modal === "replace"
                                            ? !forbidden.has(o.value)
                                            : o.value !== first)
                                )}
                                onChange={setSecond}
                            />
                        )}
                    </div>
                </div>
                {modal === "replace" && first && (
                    <p className="mt-4 text-sm text-ink-secondary">
                        Odpowiedzi do przejęcia:{" "}
                        {affectedPairs.reduce((total, pair) => total + pair.count, 0)}.
                    </p>
                )}
            </Modal>
        </div>
    );
}
