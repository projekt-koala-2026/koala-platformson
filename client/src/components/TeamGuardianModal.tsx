import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier } from "../hooks/useFeedbackState";
import type { ApiTeam, User } from "../types/models";
import { apiEndpoints, firstPage } from "../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../utils/apiFetcher";
import Button from "./Button";
import Modal from "./Modal";
import Pagination from "./Pagination";

export default function TeamGuardianModal({
    team,
    remove,
    onClose,
    onSaved,
    onReload,
}: {
    team: ApiTeam;
    remove: boolean;
    onClose: () => void;
    onSaved: (team: ApiTeam) => void;
    onReload: () => void;
}) {
    const formId = useId();
    const navigate = useNavigate();
    const notify = useFeedbackNotifier<{
        tone: "success" | "error" | "warning";
        message: string;
    }>();
    const [guardians, setGuardians] = useState<User[]>([]);
    const [guardianId, setGuardianId] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [loading, setLoading] = useState(!remove);
    const [error, setError] = useState(false);
    const [revision, setRevision] = useState(0);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (remove) return;
        let active = true;
        void apiListRequestResult<User>(
            `${apiEndpoints.users}?${firstPage}&UserRoles=TEAM_GUARDIAN`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            setGuardians(
                (result.data ?? []).filter((person) => person.roles.includes("TEAM_GUARDIAN"))
            );
            setError(!result.data);
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate, remove, revision]);
    const options = useMemo(() => {
        const terms = search.trim().toLocaleLowerCase("pl").split(/\s+/);
        return guardians
            .filter((person) =>
                terms.every((term) =>
                    `${person.nameFirst ?? ""} ${person.nameLast ?? ""} ${person.email}`
                        .toLocaleLowerCase("pl")
                        .includes(term)
                )
            )
            .sort((a, b) => (a.nameLast ?? a.email).localeCompare(b.nameLast ?? b.email, "pl"))
            .map((person) => ({
                value: person.id,
                label: `${[person.nameFirst, person.nameLast].filter(Boolean).join(" ")} (${person.email})`.trim(),
            }));
    }, [guardians, search]);
    const visibleOptions = options.slice(page * pageSize, (page + 1) * pageSize);
    const renderPagination = (position: "top" | "bottom") => (
        <Pagination
            position={position}
            page={page}
            pageSize={pageSize}
            total={options.length}
            visibleCount={visibleOptions.length}
            label="Strony opiekunów"
            disabled={loading || error || saving}
            className="shrink-0"
            onPage={(next) => {
                setPage(next);
                setGuardianId("");
            }}
            onPageSize={(size) => {
                setPageSize(size);
                setPage(0);
                setGuardianId("");
            }}
        />
    );
    const close = () => {
        if (!saving) onClose();
    };
    const save = async (event?: FormEvent<HTMLFormElement>) => {
        event?.preventDefault();
        if (saving || (!remove && (loading || error || !guardianId))) return;
        setSaving(true);
        const result = await apiRequestResult<ApiTeam>(
            remove
                ? apiEndpoints.teamGuardian(team.id)
                : apiEndpoints.assignTeamGuardian(team.id, guardianId),
            null,
            remove ? "DELETE" : "PUT",
            navigate
        );
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            const updated = result.data
                ? result
                : await apiRequestResult<ApiTeam>(
                      `${apiEndpoints.teams}/${team.id}`,
                      null,
                      "GET",
                      navigate
                  );
            if (updated.data) onSaved(updated.data);
            else onReload();
            notify({
                tone: updated.data ? "success" : "warning",
                message: updated.data
                    ? remove
                        ? "Odpięto opiekuna od drużyny."
                        : "Przypisano opiekuna do drużyny."
                    : "Zmiana została zapisana, ale nie udało się odświeżyć danych drużyny.",
            });
            onClose();
        } else {
            notify({
                tone: "error",
                message:
                    result.status === 404
                        ? "Drużyna lub opiekun są niedostępni. Konto opiekuna musi mieć zakończoną rejestrację, a drużyna nie może mieć innego opiekuna. Odśwież dane i spróbuj ponownie."
                        : (result.error?.message ?? "Nie udało się zmienić przypisania opiekuna."),
            });
        }
        setSaving(false);
    };
    return (
        <Modal
            isOpen
            onClose={close}
            title={remove ? "Odepnij opiekuna" : "Przypisz opiekuna"}
            maxWidth="lg"
            scrollBody={remove}
            footer={
                <div className="flex flex-wrap justify-end gap-3">
                    <Button variant="secondary" text="Anuluj" onClick={close} disabled={saving} />
                    <Button
                        text={
                            saving
                                ? "Zapisywanie…"
                                : remove
                                  ? "Odepnij opiekuna"
                                  : "Przypisz opiekuna"
                        }
                        variant={remove ? "danger" : "primary"}
                        type={remove ? "button" : "submit"}
                        form={remove ? undefined : formId}
                        disabled={saving || (!remove && (loading || error || !guardianId))}
                        onClick={remove ? () => void save() : undefined}
                    />
                </div>
            }
        >
            {remove ? (
                <p className="break-words text-sm leading-6 text-ink-secondary">
                    Odpiąć opiekuna{" "}
                    <strong className="text-ink-heading">
                        {team.teamGuardian?.nameFirst} {team.teamGuardian?.nameLast}
                    </strong>{" "}
                    od drużyny <strong className="text-ink-heading">{team.name}</strong>?
                </p>
            ) : (
                <form
                    id={formId}
                    onSubmit={(event) => void save(event)}
                    className="flex min-h-0 flex-col gap-3"
                >
                    <p className="shrink-0 break-words text-sm text-ink-secondary">
                        Drużyna: <strong className="text-ink-heading">{team.name}</strong>
                    </p>
                    <label className="block shrink-0 text-sm font-medium text-ink">
                        Szukaj opiekuna
                        <input
                            type="search"
                            value={search}
                            disabled={saving}
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setPage(0);
                                setGuardianId("");
                            }}
                            placeholder="Imię, nazwisko lub e-mail"
                            className="mt-2 block w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink outline-none focus:ring-2 focus:ring-brand-muted"
                        />
                    </label>
                    {renderPagination("top")}
                    <div className="flex h-64 min-h-0 flex-col overflow-hidden rounded-xl border border-line-strong bg-surface">
                        <div
                            key={`${page}-${pageSize}-${search}-${revision}`}
                            className="min-h-0 overflow-y-auto overscroll-contain p-2"
                            aria-busy={loading}
                        >
                            {loading ? (
                                <p role="status">Ładowanie opiekunów…</p>
                            ) : error ? (
                                <div className="app-status-danger space-y-3 rounded-xl border p-4">
                                    <p>Nie udało się pobrać opiekunów.</p>
                                    <Button
                                        variant="secondary"
                                        text="Spróbuj ponownie"
                                        onClick={() => {
                                            setLoading(true);
                                            setError(false);
                                            setRevision((value) => value + 1);
                                        }}
                                    />
                                </div>
                            ) : guardians.length === 0 ? (
                                <p className="text-sm text-ink-secondary">
                                    Brak kont z rolą opiekuna. Opiekun powinien najpierw
                                    zarejestrować konto.
                                </p>
                            ) : options.length === 0 ? (
                                <p role="status" className="p-3 text-sm text-ink-muted">
                                    Brak opiekunów pasujących do wyszukiwania.
                                </p>
                            ) : (
                                <fieldset disabled={saving} className="space-y-1">
                                    <legend className="sr-only">Wybierz opiekuna</legend>
                                    {visibleOptions.map((option) => (
                                        <label
                                            key={option.value}
                                            className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 text-sm transition hover:bg-brand-soft ${guardianId === option.value ? "bg-brand-soft text-brand-text-strong" : "text-ink-secondary"}`}
                                        >
                                            <input
                                                type="radio"
                                                name="guardian"
                                                value={option.value}
                                                checked={guardianId === option.value}
                                                onChange={() => setGuardianId(option.value)}
                                                className="h-4 w-4 shrink-0 accent-brand-text"
                                            />
                                            <span className="min-w-0 [overflow-wrap:anywhere]">
                                                {option.label}
                                            </span>
                                        </label>
                                    ))}
                                </fieldset>
                            )}
                        </div>
                    </div>
                    {renderPagination("bottom")}
                </form>
            )}
        </Modal>
    );
}
