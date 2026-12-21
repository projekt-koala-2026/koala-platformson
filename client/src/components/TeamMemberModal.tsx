import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier } from "../hooks/useFeedbackState";
import type { ApiTeam, ApiTeamMember } from "../types/models";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiRequestResult } from "../utils/apiFetcher";
import { isValidPersonName, NAME_MAX_LENGTH } from "../utils/textValidation";
import Button from "./Button";
import Modal from "./Modal";

export type TeamMemberAction = { kind: "add" } | { kind: "edit" | "delete"; member: ApiTeamMember };

export default function TeamMemberModal({
    team,
    action,
    onClose,
    onSaved,
    onReload,
}: {
    team: ApiTeam;
    action: TeamMemberAction;
    onClose: () => void;
    onSaved: (members: ApiTeamMember[]) => void;
    onReload: () => void;
}) {
    const formId = useId();
    const navigate = useNavigate();
    const notify = useFeedbackNotifier<{ tone: "success" | "error"; message: string }>();
    const member = action.kind === "add" ? null : action.member;
    const [first, setFirst] = useState(member?.nameFist ?? "");
    const [last, setLast] = useState(member?.nameLast ?? "");
    const [saving, setSaving] = useState(false);
    const [conflict, setConflict] = useState(false);
    const deleting = action.kind === "delete";
    const title = deleting ? "Usuń uczestnika" : member ? "Edytuj uczestnika" : "Dodaj uczestnika";
    const close = () => {
        if (!saving) onClose();
    };
    const save = async (event?: FormEvent<HTMLFormElement>) => {
        event?.preventDefault();
        if (saving || conflict) return;
        if (member && member.teamMemberId === team.teamCaptain?.id) return;
        if (!deleting && (!isValidPersonName(first.trim()) || !isValidPersonName(last.trim()))) {
            notify({ tone: "error", message: "Podaj prawidłowe imię i nazwisko uczestnika." });
            return;
        }
        const form = event?.currentTarget;
        setSaving(true);
        const result = await apiRequestResult<ApiTeamMember[]>(
            member
                ? apiEndpoints.teamMember(team.id, member.teamMemberId)
                : apiEndpoints.teamMembers(team.id),
            deleting
                ? null
                : {
                      nameFirst: first.trim(),
                      nameLast: last.trim(),
                      version: member?.version ?? null,
                  },
            deleting ? "DELETE" : member ? "PUT" : "POST",
            navigate,
            form
        );
        setSaving(false);
        if (
            result.status !== null &&
            result.status >= 200 &&
            result.status < 300 &&
            (deleting || result.data)
        ) {
            onSaved(
                deleting
                    ? team.teamMembers.filter(
                          (entry) => entry.teamMemberId !== member!.teamMemberId
                      )
                    : result.data!
            );
            notify({
                tone: "success",
                message: deleting
                    ? "Usunięto uczestnika z drużyny."
                    : member
                      ? "Zapisano dane uczestnika."
                      : "Dodano uczestnika do drużyny.",
            });
            onClose();
        } else {
            if (result.status === 404 && result.error?.code === "KOALA_TEAM_NOT_FOUND") {
                notify({
                    tone: "error",
                    message: "Ta drużyna nie jest już dostępna. Odświeżono listę drużyn.",
                });
                onReload();
                onClose();
                return;
            }
            setConflict(result.status === 409);
            notify({
                tone: "error",
                message:
                    result.status === 409
                        ? "Dane drużyny zmieniły się. Wczytaj aktualne dane i ponów edycję."
                        : (result.error?.message ?? "Nie udało się zapisać zmiany składu drużyny."),
            });
        }
    };
    const inputClass =
        "mt-2 block w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink outline-none focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:opacity-50";
    return (
        <Modal
            isOpen
            onClose={close}
            title={title}
            maxWidth="md"
            footer={
                <div className="flex flex-wrap items-center justify-end gap-3">
                    <Button variant="secondary" text="Anuluj" onClick={close} disabled={saving} />
                    {conflict ? (
                        <Button
                            text="Wczytaj aktualne dane"
                            onClick={() => {
                                onReload();
                                onClose();
                            }}
                        />
                    ) : (
                        <Button
                            text={saving ? "Zapisywanie…" : deleting ? "Usuń uczestnika" : "Zapisz"}
                            variant={deleting ? "danger" : "primary"}
                            type={deleting ? "button" : "submit"}
                            form={deleting ? undefined : formId}
                            onClick={deleting ? () => void save() : undefined}
                            disabled={saving}
                        />
                    )}
                </div>
            }
        >
            {deleting ? (
                <p className="break-words text-sm leading-6 text-ink-secondary">
                    Usunąć uczestnika{" "}
                    <strong className="text-ink-heading">
                        {member?.nameFist} {member?.nameLast}
                    </strong>{" "}
                    z drużyny <strong className="text-ink-heading">{team.name}</strong>? Ta operacja
                    usuwa również jego ewentualny dokument zgody RODO.
                </p>
            ) : (
                <form id={formId} onSubmit={(event) => void save(event)} className="space-y-5">
                    <p className="break-words text-sm leading-6 text-ink-secondary">
                        Drużyna: <strong className="text-ink-heading">{team.name}</strong>
                    </p>
                    <fieldset disabled={saving} className="space-y-5">
                        <label className="block text-sm font-medium text-ink">
                            Imię
                            <input
                                required
                                data-field="NameFirst"
                                data-validation="person-name"
                                maxLength={NAME_MAX_LENGTH}
                                value={first}
                                onChange={(event) => setFirst(event.target.value)}
                                className={inputClass}
                                autoComplete="off"
                            />
                        </label>
                        <label className="block text-sm font-medium text-ink">
                            Nazwisko
                            <input
                                required
                                data-field="NameLast"
                                data-validation="person-name"
                                maxLength={NAME_MAX_LENGTH}
                                value={last}
                                onChange={(event) => setLast(event.target.value)}
                                className={inputClass}
                                autoComplete="off"
                            />
                        </label>
                    </fieldset>
                </form>
            )}
        </Modal>
    );
}
