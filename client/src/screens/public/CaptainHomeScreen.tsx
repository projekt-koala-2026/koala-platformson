import type { FormEvent } from "react";
import { useEffect, useId, useMemo, useState } from "react";
import {
    FaDownload,
    FaEdit,
    FaExchangeAlt,
    FaPlus,
    FaSyncAlt,
    FaTrash,
    FaUpload,
} from "react-icons/fa";
import { FaTrashCan } from "react-icons/fa6";
import { useNavigate } from "react-router-dom";
import Button from "../../components/Button";
import KoalaIllustration from "../../components/KoalaIllustration";
import Modal from "../../components/Modal";
import PublicFooter from "../../components/PublicFooter";
import PublicHeader from "../../components/PublicHeader";
import RecordDates from "../../components/RecordDates";
import SchoolsTable from "../../components/SchoolsTable";
import SelectListbox from "../../components/SelectListbox";
import StatusBadge from "../../components/StatusBadge";
import { useFeedbackNotifier, useFeedbackState } from "../../hooks/useFeedbackState";
import type {
    ApiEdition,
    ApiSchool,
    ApiSubedition,
    ApiTeam,
    ApiTeamJoinCode,
    ApiTeamMember,
    School,
} from "../../types/models";
import { adaptSchool } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, apiUrl } from "../../utils/apiFetcher";
import { getStoredUserId, getUserRoles } from "../../utils/authService";
import { formatDateTime } from "../../utils/dateFormat";
import { useLanguage } from "../../utils/languageService";
import { rodoStatus, teamNameStatus } from "../../utils/teamStatus";
import {
    containsEmoji,
    EMOJI_NAME_ERROR,
    isValidEntityName,
    isValidPersonName,
    NAME_MAX_LENGTH,
    NAME_RULE_HINT,
} from "../../utils/textValidation";

const inputClass =
    "mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink-heading outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:bg-surface-muted";

type Feedback = { tone: "success" | "error"; message: string } | null;

const CaptainHomeScreen = () => {
    const { t } = useLanguage();
    const addMembersFormId = useId();

    const navigate = useNavigate();
    const createTeamFormId = useId();
    const teamSelectorLabelId = useId();
    const currentUserId = useMemo(() => getStoredUserId(), []);
    const roles = useMemo(() => getUserRoles(), []);
    const [teams, setTeams] = useState<ApiTeam[]>([]);
    const [team, setTeam] = useState<ApiTeam | null>(null);
    const [schools, setSchools] = useState<School[]>([]);
    const [teamName, setTeamName] = useState("");
    const [schoolId, setSchoolId] = useState("");
    const [joinCode, setJoinCode] = useState("");
    const [loading, setLoading] = useState(true);
    const [editingName, setEditingName] = useState(false);
    const [addingMember, setAddingMember] = useState(false);
    const [newMembers, setNewMembers] = useState([
        { nameFirst: "", nameLast: "" },
        { nameFirst: "", nameLast: "" },
        { nameFirst: "", nameLast: "" },
    ]);
    const notifyMemberError = useFeedbackNotifier<string>("error");
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [rodoByMember, setRodoByMember] = useState<Record<string, boolean>>({});
    const [rodoStateByMember, setRodoStateByMember] = useState<Record<string, string | null>>({});
    const [rodoCapitan, setRodoCapitan] = useState(false);
    const [captainRodoRequest, setCaptainRodoRequest] = useState<{
        teamId: string;
        ready: boolean;
        error: boolean;
    } | null>(null);
    const [captainRodoRevision, setCaptainRodoRevision] = useState(0);
    const [captainRodo, setCaptainRodo] = useState<ApiTeamMember | null>(null);
    const [allStagesFinished, setAllStagesFinished] = useState(false);
    const [teamRegistrationOpen, setTeamRegistrationOpen] = useState(false);
    const notifyCreateError = useFeedbackNotifier<string>("error");
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<Feedback>(null, "error");

    useEffect(() => {
        let active = true;

        if (loading) {
            void Promise.all([
                apiListRequestResult<ApiTeam>(
                    `${apiEndpoints.teams}/me?${firstPage}`,
                    null,
                    "GET",
                    navigate
                ),
                apiListRequestResult<ApiSchool>(
                    `${apiEndpoints.schools}?${firstPage}`,
                    null,
                    "GET",
                    navigate
                ),
            ]).then(([teamResult, schoolResult]) => {
                if (!active) return;

                const loadedTeams = teamResult.data ?? [];
                const loadedTeam = loadedTeams[0] ?? null;

                setTeams(loadedTeams);
                setTeam(loadedTeam);
                setTeamName(loadedTeam?.name ?? "");
                setSchoolId(loadedTeam?.schoolId ?? "");
                setSchools((schoolResult.data ?? []).map(adaptSchool));

                if (!teamResult.data || !schoolResult.data) {
                    setFeedback({
                        tone: "error",
                        message: "Nie udało się pobrać wszystkich danych panelu drużyny.",
                    });
                }

                setLoading(false);
            });

            return () => {
                active = false;
            };
        }

        if (!team) {
            setRodoByMember({});
            setRodoStateByMember({});
            setRodoCapitan(false);
            setCaptainRodo(null);
            return () => {
                active = false;
            };
        }

        setRodoByMember(
            Object.fromEntries(
                team.teamMembers.map((member) => [
                    member.teamMemberId,
                    member.rodoState !== "RODO_NONE",
                ])
            )
        );
        setRodoStateByMember(
            Object.fromEntries(
                team.teamMembers.map((member) => [member.teamMemberId, member.rodoState])
            )
        );

        return () => {
            active = false;
        };
    }, [loading, navigate, setFeedback, team]);

    const teamId = team?.id;
    const captainId = team?.teamCaptain?.id;

    useEffect(() => {
        if (!team?.editionId) {
            setTeamRegistrationOpen(false);
            return;
        }

        let active = true;
        let timeout: number | undefined;
        setTeamRegistrationOpen(false);
        void apiListRequestResult<ApiEdition>(
            `${apiEndpoints.editions}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then(({ data }) => {
            if (!active) return;
            const edition = data?.find((item) => item.id === team.editionId);
            const registrationClose = edition ? Date.parse(edition.teamRegisterClose) : NaN;
            const remaining = registrationClose - Date.now();
            if (Number.isFinite(remaining) && remaining > 0) {
                setTeamRegistrationOpen(true);
                const updateRegistrationStatus = () => {
                    const timeLeft = registrationClose - Date.now();
                    if (timeLeft <= 0) setTeamRegistrationOpen(false);
                    else
                        timeout = window.setTimeout(
                            updateRegistrationStatus,
                            Math.min(timeLeft, 2_147_000_000)
                        );
                };
                timeout = window.setTimeout(updateRegistrationStatus, remaining);
            }
        });

        return () => {
            active = false;
            if (timeout !== undefined) window.clearTimeout(timeout);
        };
    }, [navigate, team?.editionId]);

    useEffect(() => {
        if (!team?.editionId || !roles.isGuardian) {
            setAllStagesFinished(false);
            return;
        }

        let active = true;
        setAllStagesFinished(false);
        void apiListRequestResult<ApiSubedition>(
            `${apiEndpoints.subeditions(team.editionId)}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then(({ data }) => {
            if (active) {
                setAllStagesFinished(
                    Boolean(data?.length) &&
                        data!.every((subedition) => subedition.state === "CLOSED")
                );
            }
        });

        return () => {
            active = false;
        };
    }, [navigate, roles.isGuardian, team?.editionId]);

    useEffect(() => {
        setRodoCapitan(false);
        setCaptainRodo(null);
        if (!teamId || !captainId || !roles.isGuardian) return;
        let active = true;
        setCaptainRodoRequest({ teamId, ready: false, error: false });
        void apiListRequestResult<ApiTeamMember>(
            `${apiEndpoints.teamRodos(teamId)}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then(({ data }) => {
            if (!active) return;
            if (!data) {
                setCaptainRodoRequest({ teamId, ready: false, error: true });
                return;
            }
            const captainRecord = data.find((record) => record.teamMemberId === captainId);
            if (!captainRecord) {
                setCaptainRodoRequest({ teamId, ready: false, error: true });
                return;
            }
            setCaptainRodoRequest({ teamId, ready: true, error: false });
            setCaptainRodo(captainRecord);
            setRodoCapitan(captainRecord.rodoState !== "RODO_NONE");
            setRodoStateByMember((current) => ({
                ...current,
                [captainRecord.teamMemberId]: captainRecord.rodoState,
            }));
        });
        return () => {
            active = false;
        };
    }, [captainId, navigate, roles.isGuardian, teamId, captainRodoRevision]);

    const captainRodoReady = captainRodoRequest?.teamId === teamId && captainRodoRequest?.ready;

    const rodoStatusFor = (memberKey: string) => {
        const state =
            memberKey === captainId ? captainRodo?.rodoState : rodoStateByMember[memberKey];
        return rodoStatus(state);
    };

    const selectedSchool = useMemo(
        () => schools.find((school) => school.id === schoolId),
        [schoolId, schools]
    );

    const isCaptain = team?.teamCaptain?.id === currentUserId;

    const submitTeam = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (team && !teamRegistrationOpen) return;
        const normalizedName = teamName.trim();
        if (containsEmoji(normalizedName)) {
            if (team) setFeedback({ tone: "error", message: EMOJI_NAME_ERROR });
            else notifyCreateError(EMOJI_NAME_ERROR);
            return;
        }
        if (!isValidEntityName(normalizedName)) {
            if (team)
                notifyFeedback({ tone: "error", message: `Nazwa drużyny: ${NAME_RULE_HINT}` });
            else notifyCreateError(`Nazwa drużyny: ${NAME_RULE_HINT}`);
            return;
        }
        if (!team && !schoolId) {
            notifyCreateError("Wybierz szkołę z tabeli.");
            return;
        }

        setSaving(true);
        notifyFeedback(null);
        notifyCreateError("");
        const result = team
            ? await apiRequestResult<ApiTeam>(
                  `${apiEndpoints.teams}/${team.id}/name`,
                  { name: normalizedName, version: team.version },
                  "PUT",
                  navigate,
                  validationScope
              )
            : await apiRequestResult<ApiTeam>(
                  apiEndpoints.teams,
                  { name: normalizedName, schoolId },
                  "POST",
                  navigate,
                  validationScope
              );

        if (result.data) {
            setTeam(result.data);
            setTeams((current) => {
                const exists = current.some((item) => item.id === result.data?.id);
                return exists
                    ? current.map((item) => (item.id === result.data?.id ? result.data! : item))
                    : [...current, result.data!];
            });
            setTeamName(result.data.name);
            setSchoolId(result.data.schoolId);
            setEditingName(false);
            setIsCreateOpen(false);
            notifyFeedback({
                tone: "success",
                message: team ? "Nazwa drużyny została zapisana." : "Drużyna została utworzona.",
            });
        } else if (team)
            notifyFeedback({
                tone: "error",
                message: result.error?.message ?? "Nie udało się zapisać drużyny.",
            });
        else
            notifyCreateError(
                result.error?.message ??
                    "Nie udało się utworzyć drużyny. Sprawdź dane i spróbuj ponownie."
            );
        setSaving(false);
    };

    const openCreateTeam = () => {
        setTeamName("");
        setSchoolId("");
        notifyCreateError("");
        notifyFeedback(null);
        setIsCreateOpen(true);
    };

    const closeCreateTeam = () => {
        if (saving) return;
        setIsCreateOpen(false);
        setTeamName("");
        setSchoolId("");
        notifyCreateError("");
    };

    const selectTeam = (selectedTeam: ApiTeam) => {
        setTeam(selectedTeam);
        setTeamName(selectedTeam.name);
        setSchoolId(selectedTeam.schoolId);
        setEditingName(false);
        notifyFeedback(null);
    };

    const joinTeam = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        const normalizedCode = joinCode.trim().toUpperCase();
        if (!normalizedCode) return;
        setSaving(true);
        notifyFeedback(null);
        const { data, error } = await apiRequestResult<ApiTeam>(
            `${apiEndpoints.teams}/join/${encodeURIComponent(normalizedCode)}`,
            null,
            "POST",
            navigate,
            validationScope
        );
        if (!data) {
            notifyFeedback({
                tone: "error",
                message: error?.message ?? "Nie udało się dołączyć do drużyny. Sprawdź kod.",
            });
            setSaving(false);
            return;
        }
        const refreshed = await apiListRequestResult<ApiTeam>(
            `${apiEndpoints.teams}/me?${firstPage}`,
            null,
            "GET",
            navigate
        );
        if (refreshed.data) {
            const previousIds = new Set(teams.map((item) => item.id));
            const joinedTeam =
                refreshed.data.find((item) => !previousIds.has(item.id)) ??
                refreshed.data[0] ??
                null;
            setTeams(refreshed.data);
            setTeam(joinedTeam);
            setTeamName(joinedTeam?.name ?? "");
            setSchoolId(joinedTeam?.schoolId ?? "");
            setJoinCode("");
            notifyFeedback({ tone: "success", message: "Dołączono do drużyny." });
        } else
            notifyFeedback({
                tone: "error",
                message: "Dołączono do drużyny, ale nie udało się odświeżyć jej danych.",
            });
        setSaving(false);
    };

    const generateJoinCode = async () => {
        if (!team) return;
        setSaving(true);
        notifyFeedback(null);
        const { data } = await apiRequestResult<ApiTeamJoinCode>(
            `${apiEndpoints.teams}/${team.id}/new-join-code`,
            null,
            "POST",
            navigate
        );
        if (data) {
            const updated = { ...team, joinCode: data };
            setTeam(updated);
            setTeams((items) => items.map((item) => (item.id === updated.id ? updated : item)));
            notifyFeedback({ tone: "success", message: "Wygenerowano nowy kod dołączenia." });
        } else notifyFeedback({ tone: "error", message: "Nie udało się wygenerować kodu." });
        setSaving(false);
    };

    const removeMember = async (memberId: string) => {
        if (!team || !teamRegistrationOpen || !window.confirm("Usunąć tego członka z drużyny?"))
            return;
        setSaving(true);
        const { status } = await apiRequestResult<null>(
            `${apiEndpoints.teams}/${team.id}/member/${memberId}`,
            null,
            "DELETE",
            navigate
        );
        if (status === 200 || status === 204) {
            const updated = {
                ...team,
                teamMembers: team.teamMembers.filter((item) => item.teamMemberId !== memberId),
            };
            setTeam(updated);
            setTeams((items) => items.map((item) => (item.id === updated.id ? updated : item)));
            notifyFeedback({ tone: "success", message: "Członek został usunięty z drużyny." });
        } else notifyFeedback({ tone: "error", message: "Nie udało się usunąć członka drużyny." });
        setSaving(false);
    };

    const deleteTeam = async () => {
        if (
            !team ||
            !window.confirm(`Usunąć drużynę „${team.name}”? Tej operacji nie można cofnąć.`)
        )
            return;
        setSaving(true);
        const { status } = await apiRequestResult<null>(
            `${apiEndpoints.teams}/${team.id}`,
            null,
            "DELETE",
            navigate
        );
        if (status === 200 || status === 204) {
            setTeams((current) => current.filter((item) => item.id !== team.id));
            setTeam(null);
            setTeamName("");
            setSchoolId("");
            notifyFeedback({ tone: "success", message: "Drużyna została usunięta." });
        } else notifyFeedback({ tone: "error", message: "Nie udało się usunąć drużyny." });
        setSaving(false);
    };

    const addMember = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (!team || !teamRegistrationOpen) return;

        const membersToAdd = newMembers
            .map((member) => ({
                nameFirst: member.nameFirst.trim(),
                nameLast: member.nameLast.trim(),
                version: null,
            }))
            .filter((member) => member.nameFirst || member.nameLast);

        if (membersToAdd.length === 0) {
            notifyMemberError("Wpisz imię i nazwisko przynajmniej jednej osoby.");
            return;
        }

        if (membersToAdd.some((member) => !member.nameFirst || !member.nameLast)) {
            notifyMemberError("Uzupełnij imię i nazwisko każdej rozpoczętej osoby.");
            return;
        }
        if (
            membersToAdd.some(
                (member) => containsEmoji(member.nameFirst) || containsEmoji(member.nameLast)
            )
        ) {
            notifyMemberError(EMOJI_NAME_ERROR);
            return;
        }
        if (
            membersToAdd.some(
                (member) =>
                    !isValidPersonName(member.nameFirst) || !isValidPersonName(member.nameLast)
            )
        ) {
            notifyMemberError(
                "Imię i nazwisko mogą zawierać tylko litery, spacje, łączniki i apostrofy."
            );
            return;
        }

        setSaving(true);
        notifyMemberError("");
        notifyFeedback(null);
        let addedCount = 0;
        for (const member of membersToAdd) {
            const result = await apiRequestResult<unknown>(
                `${apiEndpoints.teams}/${team.id}/member`,
                member,
                "POST",
                navigate,
                validationScope
            );
            if (result.status !== 200 && result.status !== 201 && result.status !== 204) break;
            addedCount += 1;
        }

        if (addedCount > 0) {
            const refreshed = await apiListRequestResult<ApiTeam>(
                `${apiEndpoints.teams}/me?${firstPage}`,
                null,
                "GET",
                navigate
            );
            if (refreshed.data) {
                setTeams(refreshed.data);
                setTeam(refreshed.data.find((item) => item.id === team.id) ?? team);
            }
        }

        if (addedCount === membersToAdd.length) {
            setAddingMember(false);
            setNewMembers([
                { nameFirst: "", nameLast: "" },
                { nameFirst: "", nameLast: "" },
                { nameFirst: "", nameLast: "" },
            ]);
            notifyFeedback({
                tone: "success",
                message: `Dodano ${addedCount} ${addedCount === 1 ? "osobę" : "osoby"} do drużyny.`,
            });
        } else if (addedCount > 0) {
            setAddingMember(false);
            notifyFeedback({
                tone: "error",
                message: `Dodano ${addedCount} z ${membersToAdd.length} osób. Sprawdź limit miejsc przed ponowną próbą.`,
            });
        } else {
            notifyMemberError("Nie udało się dodać osób do drużyny.");
        }
        setSaving(false);
    };

    const closeAddMember = () => {
        if (saving) return;
        setAddingMember(false);
        notifyMemberError("");
        setNewMembers([
            { nameFirst: "", nameLast: "" },
            { nameFirst: "", nameLast: "" },
            { nameFirst: "", nameLast: "" },
        ]);
    };

    const addRodo = async (memberId: string, file?: File) => {
        if (!team || !file) return;
        if (roles.isGuardian && !allStagesFinished) {
            notifyFeedback({
                tone: "error",
                message:
                    "Zgody RODO będzie można wysłać po zakończeniu wszystkich serii I etapu w edycji.",
            });
            return;
        }
        const allowedTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
        if (!allowedTypes.includes(file.type) || file.size > 4 * 1024 * 1024) {
            notifyFeedback({
                tone: "error",
                message: "Wybierz plik PDF, JPG, PNG lub WebP o rozmiarze do 4 MB.",
            });
            return;
        }

        const member = team.teamMembers.find((item) => item.teamMemberId === memberId);
        const isCaptainRodo = team.teamCaptain?.id === memberId;
        const rodoVersion = isCaptainRodo ? captainRodo?.rodoVersion : member?.rodoVersion;
        if (isCaptainRodo && !captainRodoReady) return;
        if (!member && !isCaptainRodo) return;
        const formData = new FormData();
        formData.append("File", file);
        setSaving(true);
        notifyFeedback(null);

        const hasRodo = isCaptainRodo ? rodoCapitan : rodoByMember[memberId] === true;
        if (hasRodo && rodoVersion) {
            formData.append("Version", String(rodoVersion));
        }
        const result = await apiRequestResult<ApiTeamMember>(
            `${apiEndpoints.teams}/${team.id}/rodos/${memberId}${hasRodo ? "/file" : ""}`,
            formData,
            hasRodo ? "PUT" : "POST",
            navigate
        );

        if (result.status === 200 || result.status === 204) {
            setRodoByMember((current) => ({ ...current, [memberId]: true }));
            if (isCaptainRodo) setRodoCapitan(true);
            setRodoStateByMember((current) => ({
                ...current,
                [memberId]: result.data?.rodoState ?? "RODO_UNVERIFIED",
            }));
            if (result.data) {
                if (isCaptainRodo) setCaptainRodo(result.data);
                const updatedTeam = {
                    ...team,
                    teamMembers: team.teamMembers.map((item) =>
                        item.teamMemberId === memberId ? result.data! : item
                    ),
                };
                if (member) {
                    setTeam(updatedTeam);
                    setTeams((items) =>
                        items.map((item) => (item.id === updatedTeam.id ? updatedTeam : item))
                    );
                }
            }
            notifyFeedback({ tone: "success", message: "Dokument RODO został zapisany." });
        } else {
            if (isCaptainRodo) setCaptainRodoRevision((value) => value + 1);
            notifyFeedback({
                tone: "error",
                message: result.error?.message ?? "Nie udało się zapisać dokumentu RODO.",
            });
        }
        setSaving(false);
    };

    const downloadRodo = async (memberId: string) => {
        if (!team) return;
        setSaving(true);
        try {
            const response = await fetch(
                `${apiUrl}${apiEndpoints.teams}/${team.id}/rodos/${memberId}/file`,
                { credentials: "include" }
            );
            if (!response.ok) throw new Error("RODO download failed");
            const objectUrl = URL.createObjectURL(await response.blob());
            const link = document.createElement("a");
            link.href = objectUrl;
            link.download = `rodo-${memberId}`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } catch {
            notifyFeedback({ tone: "error", message: "Nie udało się pobrać pliku RODO." });
        }
        setSaving(false);
    };

    return (
        <div className="flex min-h-screen flex-col bg-canvas">
            <PublicHeader navigate={navigate} />
            <main className="app-public-page flex-1">
                <header className="mb-8 flex items-start justify-between gap-4 sm:gap-8">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                            {t("Panel drużyn")}
                        </p>
                        {roles.isCaptain && (
                            <>
                                <h1 className="mt-2 text-3xl font-bold text-ink-heading">
                                    {t("Twoja drużyna")}
                                </h1>
                                <p className="mt-3 max-w-2xl text-ink-secondary">
                                    {team
                                        ? t(
                                              "Zarządzaj nazwą drużyny, jej członkami oraz kodem dołączenia opiekuna."
                                          )
                                        : t(
                                              "Nie masz jeszcze drużyny. Utwórz ją, wybierz szkołę i dodaj uczestników konkursu."
                                          )}
                                </p>
                                {team && !team.teamGuardian && (
                                    <p className="mt-3 max-w-2xl text-sm text-ink-secondary">
                                        {t(
                                            "Wygeneruj kod i przekaż go wybranemu przez Twoją drużynę opiekunowi."
                                        )}
                                    </p>
                                )}
                            </>
                        )}
                        {roles.isGuardian && (
                            <>
                                <h1 className="mt-2 text-3xl font-bold text-ink-heading">
                                    {t("Twoje drużyny")}
                                </h1>
                                <p className="mt-3 max-w-2xl text-ink-secondary">
                                    {t(
                                        "Otrzymaj kod dołączenia od kapitana i użyj go, aby zaopiekować się drużyną. Po dołączeniu będziesz mógł zarządzać dokumentami RODO jej członków."
                                    )}
                                </p>
                                <h4 className="mt-3 max-w-2xl text-sm text-ink-secondary">
                                    {t(
                                        "Kod dołączenia ma ograniczony czas ważności, więc jeśli nie możesz dołączyć do drużyny, poproś kapitana o wygenerowanie nowego kodu."
                                    )}
                                </h4>
                            </>
                        )}
                    </div>
                    <KoalaIllustration
                        src={`${import.meta.env.BASE_URL}images/koala/koala_mis2b.png`}
                    />
                </header>
                {teams.length > 1 && (
                    <div className="mb-6 max-w-xl text-sm font-medium text-ink">
                        <p id={teamSelectorLabelId} className="mb-2">
                            {t("Wyświetlana drużyna")}
                        </p>
                        <SelectListbox
                            ariaLabelledBy={teamSelectorLabelId}
                            value={team?.id ?? ""}
                            options={teams.map((item) => ({ value: item.id, label: item.name }))}
                            onChange={(id) => {
                                const selected = teams.find((item) => item.id === id);
                                if (selected) selectTeam(selected);
                            }}
                        />
                    </div>
                )}
                {team && roles.isGuardian && (
                    <form
                        onSubmit={joinTeam}
                        className="mb-6 rounded-2xl border border-line bg-surface p-5 shadow-sm"
                    >
                        <h2 className="font-semibold text-ink-heading">
                            {t("Zaopiekuj się drużyną")}
                        </h2>
                        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                            <input
                                value={joinCode}
                                onChange={(event) => setJoinCode(event.target.value)}
                                className={`${inputClass} mt-0 font-mono uppercase`}
                                placeholder={t("Kod dołączenia")}
                                disabled={saving}
                                required
                            />
                            <Button
                                type="submit"
                                text={saving ? t("Zaopiekowanie…") : t("Zaopiekuj się")}
                                disabled={saving}
                            />
                        </div>
                    </form>
                )}
                {feedback && (
                    <p
                        role={feedback.tone === "error" ? "alert" : "status"}
                        className={`mb-6 rounded-xl border p-4 text-sm ${feedback.tone === "success" ? "app-status-success" : "app-status-danger"}`}
                    >
                        {feedback.message}
                    </p>
                )}
                {loading ? (
                    <div className="rounded-2xl border border-line bg-surface p-14 text-center text-sm text-ink-muted shadow-sm">
                        {t("Ładowanie danych drużyny…")}
                    </div>
                ) : team ? (
                    <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                        <section className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
                            {editingName ? (
                                <form onSubmit={submitTeam} className="space-y-4">
                                    <label className="block text-sm font-medium text-ink">
                                        {t("Nazwa drużyny")}
                                        <input
                                            data-field="Name"
                                            data-validation="entity-name"
                                            maxLength={NAME_MAX_LENGTH}
                                            className={inputClass}
                                            value={teamName}
                                            onChange={(event) => setTeamName(event.target.value)}
                                            disabled={saving || !teamRegistrationOpen}
                                            required
                                        />
                                    </label>
                                    <div className="flex gap-3">
                                        <Button
                                            type="submit"
                                            text={saving ? t("Zapisywanie…") : t("Zapisz nazwę")}
                                            disabled={saving || !teamRegistrationOpen}
                                        />
                                        <Button
                                            variant="secondary"
                                            text={t("Anuluj")}
                                            onClick={() => {
                                                setTeamName(team.name);
                                                setEditingName(false);
                                            }}
                                        />
                                    </div>
                                </form>
                            ) : (
                                <>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                        {t("Zarejestrowana drużyna")}
                                    </p>
                                    <h2 className="mt-2 text-2xl font-bold text-ink-heading">
                                        {team.name}
                                    </h2>
                                    <p className="mt-2 text-sm text-ink-muted">
                                        {selectedSchool?.name ?? `Szkoła: ${team.schoolId}`}
                                    </p>
                                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                                        {t("Status nazwy")}:{" "}
                                        <StatusBadge
                                            status={{
                                                ...teamNameStatus(team.isCensored),
                                                label: t(teamNameStatus(team.isCensored).label),
                                            }}
                                        />
                                    </p>
                                    {isCaptain && (
                                        <div className="flex items-center gap-2">
                                            <Button
                                                text={t("Edytuj nazwę")}
                                                icon={<FaEdit />}
                                                onClick={() => setEditingName(true)}
                                                disabled={!teamRegistrationOpen}
                                                className="mt-5"
                                            />
                                            <Button
                                                text={t("Dodaj członka")}
                                                icon={<FaPlus />}
                                                onClick={() => setAddingMember(true)}
                                                disabled={
                                                    saving ||
                                                    !teamRegistrationOpen ||
                                                    (team.teamMembers?.length ?? 0) >= 3
                                                }
                                                className="mt-5"
                                            />
                                        </div>
                                    )}
                                </>
                            )}
                        </section>
                        <section className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
                            <h2 className="text-lg font-semibold text-ink-heading">
                                {roles.isGuardian
                                    ? t("Kontakt do kapitana")
                                    : team.teamGuardian
                                      ? t("Opiekun drużyny")
                                      : t("Kod dołączenia")}
                            </h2>
                            {roles.isGuardian ? (
                                <div className="mt-4 rounded-xl bg-brand-soft p-4">
                                    <p className="font-semibold text-brand-text-strong">
                                        {[team.teamCaptain?.nameFirst, team.teamCaptain?.nameLast]
                                            .filter(Boolean)
                                            .join(" ")}
                                    </p>
                                    <p className="mt-1 break-all text-sm text-brand-text">
                                        {team.teamCaptain?.email ??
                                            t("Brak adresu e-mail kapitana.")}
                                    </p>
                                </div>
                            ) : team.teamGuardian ? (
                                <div className="mt-4 rounded-xl bg-brand-soft p-4">
                                    <p className="font-semibold text-brand-text-strong">
                                        {[team.teamGuardian.nameFirst, team.teamGuardian.nameLast]
                                            .filter(Boolean)
                                            .join(" ")}
                                    </p>
                                    <p className="mt-1 break-all text-sm text-brand-text">
                                        {team.teamGuardian.email}
                                    </p>
                                </div>
                            ) : (
                                <>
                                    {team.joinCode ? (
                                        <div className="mt-4 rounded-xl bg-brand-soft p-4 text-center">
                                            <p className="font-mono text-2xl font-bold tracking-widest text-brand-text-strong">
                                                {team.joinCode.joinCode}
                                            </p>
                                            <p className="mt-2 text-xs text-brand-text">
                                                {t("Ważny do")}{" "}
                                                {formatDateTime(team.joinCode.expiresAt)}
                                            </p>
                                        </div>
                                    ) : (
                                        <p className="mt-3 text-sm text-ink-muted">
                                            {t("Brak aktywnego kodu.")}
                                        </p>
                                    )}
                                    {isCaptain && (
                                        <Button
                                            text={
                                                team.joinCode
                                                    ? t("Wygeneruj nowy kod")
                                                    : t("Wygeneruj kod")
                                            }
                                            icon={<FaSyncAlt />}
                                            onClick={() => void generateJoinCode()}
                                            disabled={saving}
                                            className="mt-4"
                                        />
                                    )}
                                </>
                            )}
                        </section>
                        <section className="rounded-2xl border border-line bg-surface p-6 shadow-sm lg:col-span-2">
                            <h2 className="text-lg font-semibold text-ink-heading">
                                {t("Członkowie drużyny")}
                            </h2>
                            {roles.isGuardian && (
                                <p className="mt-2 text-sm text-ink-muted">
                                    Usuwanie zgód jest chwilowo niedostępne. Dokument możesz
                                    zastąpić nowym plikiem. Obsługiwane pliki: PDF, JPG, PNG lub
                                    WebP, maksymalnie 4 MB.
                                </p>
                            )}
                            {roles.isGuardian && !allStagesFinished && (
                                <p
                                    role="status"
                                    className="app-status-info mt-3 rounded-xl border p-3 text-sm"
                                >
                                    Zgody RODO będzie można wysłać lub zastąpić po zakończeniu
                                    wszystkich serii I etapu w edycji.
                                </p>
                            )}
                            <ul className="mt-4 divide-y divide-slate-100">
                                <li className="relative flex flex-wrap items-center justify-between gap-3 py-3">
                                    <div>
                                        <p className="font-mono text-sm text-ink">
                                            {team.teamCaptain?.nameFirst}{" "}
                                            {team.teamCaptain?.nameLast}
                                        </p>

                                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-text">
                                            {t("Kapitan drużyny")}
                                        </p>
                                    </div>
                                    <div className="invisible text-center" aria-hidden="true">
                                        {roles.isGuardian &&
                                            captainRodoReady &&
                                            rodoStatusFor(team.teamCaptain?.id ?? "") && (
                                                <StatusBadge
                                                    status={rodoStatusFor(
                                                        team.teamCaptain?.id ?? ""
                                                    )}
                                                    className="mt-1"
                                                />
                                            )}
                                    </div>
                                    {roles.isGuardian &&
                                        captainRodoReady &&
                                        rodoStatusFor(team.teamCaptain?.id ?? "") && (
                                            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                                                <StatusBadge
                                                    status={rodoStatusFor(
                                                        team.teamCaptain?.id ?? ""
                                                    )}
                                                />
                                            </div>
                                        )}

                                    {roles.isGuardian && !captainRodoReady && (
                                        <div role="status" className="text-sm text-ink-secondary">
                                            {captainRodoRequest?.teamId === teamId &&
                                            captainRodoRequest?.error ? (
                                                <>
                                                    Nie udało się pobrać stanu zgody kapitana.
                                                    <button
                                                        type="button"
                                                        className="ml-2 underline"
                                                        onClick={() =>
                                                            setCaptainRodoRevision(
                                                                (value) => value + 1
                                                            )
                                                        }
                                                    >
                                                        Spróbuj ponownie
                                                    </button>
                                                </>
                                            ) : (
                                                "Ładowanie zgody kapitana…"
                                            )}
                                        </div>
                                    )}
                                    {roles.isGuardian && captainRodoReady && !rodoCapitan && (
                                        <label
                                            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-text ${allStagesFinished ? "cursor-pointer hover:bg-brand-muted" : "pointer-events-none cursor-not-allowed opacity-50"}`}
                                            aria-disabled={!allStagesFinished}
                                            title={
                                                !allStagesFinished
                                                    ? "Dostępne po zakończeniu wszystkich serii I etapu w edycji."
                                                    : undefined
                                            }
                                        >
                                            <FaUpload />
                                            <span>{t("Zgoda RODO")}</span>
                                            <input
                                                type="file"
                                                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                                                className="sr-only"
                                                disabled={saving || !allStagesFinished}
                                                onChange={(event) => {
                                                    const file = event.currentTarget.files?.[0];
                                                    if (file)
                                                        void addRodo(
                                                            team.teamCaptain?.id ?? "",
                                                            file
                                                        );
                                                    event.currentTarget.value = "";
                                                }}
                                            />
                                        </label>
                                    )}
                                    {roles.isGuardian && captainRodoReady && rodoCapitan && (
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                disabled={saving}
                                                onClick={() =>
                                                    void downloadRodo(team.teamCaptain?.id ?? "")
                                                }
                                                className="inline-flex items-center gap-2 rounded-lg bg-success-soft px-4 py-2 text-xs font-semibold text-success-text hover:brightness-95 disabled:opacity-50"
                                            >
                                                <FaDownload />
                                                <span>{t("Zgoda RODO")}</span>
                                            </button>

                                            <button
                                                type="button"
                                                disabled
                                                title="Usuwanie zgód jest chwilowo niedostępne. Możesz zastąpić dokument."
                                                className="rounded-lg bg-danger-soft px-2 py-2 text-xs font-semibold text-danger-text hover:bg-danger-muted disabled:opacity-50"
                                                aria-label={`Usuń zgodę RODO ${team.teamCaptain?.nameFirst} ${team.teamCaptain?.nameLast}`}
                                            >
                                                <FaTrashCan />
                                            </button>

                                            <button
                                                type="button"
                                                disabled={saving || !allStagesFinished}
                                                onClick={() =>
                                                    document
                                                        .getElementById(
                                                            `rodo-replace-${team.teamCaptain?.id ?? ""}`
                                                        )
                                                        ?.click()
                                                }
                                                aria-label={`Zastąp zgodę RODO ${team.teamCaptain?.nameFirst} ${team.teamCaptain?.nameLast}`}
                                                className="rounded-lg bg-brand-soft px-2 py-2 text-xs font-semibold text-brand-text hover:bg-brand-muted disabled:opacity-50"
                                            >
                                                <FaExchangeAlt />
                                            </button>
                                            <input
                                                id={`rodo-replace-${team.teamCaptain?.id ?? ""}`}
                                                type="file"
                                                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                                                className="sr-only"
                                                disabled={saving || !allStagesFinished}
                                                onChange={(event) => {
                                                    const file = event.currentTarget.files?.[0];
                                                    if (file)
                                                        void addRodo(
                                                            team.teamCaptain?.id ?? "",
                                                            file
                                                        );
                                                    event.currentTarget.value = "";
                                                }}
                                            />
                                        </div>
                                    )}
                                </li>
                                {team.teamMembers?.map((member) => (
                                    <li
                                        key={member.teamMemberId}
                                        className="relative flex flex-wrap items-center justify-between gap-3 py-3"
                                    >
                                        <div>
                                            <p className="font-mono text-sm text-ink">
                                                {member.nameFist} {member.nameLast}
                                            </p>
                                            <p className="text-xs text-ink-muted">
                                                {t("Uczestnik")}
                                            </p>
                                            <RecordDates
                                                createdAt={member.createdAt}
                                                updatedAt={member.updatedAt}
                                                className="mt-1"
                                                translateStaticLabels
                                                dateOnly
                                            />
                                        </div>
                                        <div className="invisible text-center" aria-hidden="true">
                                            {roles.isGuardian &&
                                                rodoStatusFor(member.teamMemberId) && (
                                                    <StatusBadge
                                                        status={rodoStatusFor(member.teamMemberId)}
                                                        className="mt-1"
                                                    />
                                                )}
                                        </div>
                                        {roles.isGuardian && rodoStatusFor(member.teamMemberId) && (
                                            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                                                <StatusBadge
                                                    status={rodoStatusFor(member.teamMemberId)}
                                                />
                                            </div>
                                        )}
                                        {isCaptain && (
                                            <button
                                                type="button"
                                                disabled={saving || !teamRegistrationOpen}
                                                onClick={() =>
                                                    void removeMember(member.teamMemberId)
                                                }
                                                className="inline-flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-text hover:bg-danger-muted disabled:opacity-50"
                                            >
                                                <FaTrash aria-hidden="true" /> Usuń z drużyny
                                            </button>
                                        )}
                                        {roles.isGuardian &&
                                            rodoByMember[member.teamMemberId] === false && (
                                                <label
                                                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-text ${allStagesFinished ? "cursor-pointer hover:bg-brand-muted" : "pointer-events-none cursor-not-allowed opacity-50"}`}
                                                    aria-disabled={!allStagesFinished}
                                                    title={
                                                        !allStagesFinished
                                                            ? "Dostępne po zakończeniu wszystkich serii I etapu w edycji."
                                                            : undefined
                                                    }
                                                >
                                                    <FaUpload />
                                                    <span>Zgoda RODO</span>
                                                    <input
                                                        type="file"
                                                        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                                                        className="sr-only"
                                                        disabled={saving || !allStagesFinished}
                                                        onChange={(event) => {
                                                            const file =
                                                                event.currentTarget.files?.[0];
                                                            if (file)
                                                                void addRodo(
                                                                    member.teamMemberId,
                                                                    file
                                                                );
                                                            event.currentTarget.value = "";
                                                        }}
                                                    />
                                                </label>
                                            )}
                                        {roles.isGuardian &&
                                            rodoByMember[member.teamMemberId] === true && (
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() =>
                                                            void downloadRodo(member.teamMemberId)
                                                        }
                                                        className="inline-flex items-center gap-2 rounded-lg bg-success-soft px-4 py-2 text-xs font-semibold text-success-text hover:brightness-95 disabled:opacity-50"
                                                    >
                                                        <FaDownload />
                                                        <span>{t("Zgoda RODO")}</span>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled
                                                        title="Usuwanie zgód jest chwilowo niedostępne. Możesz zastąpić dokument."
                                                        className="rounded-lg bg-danger-soft px-2 py-2 text-xs font-semibold text-danger-text hover:bg-danger-muted disabled:opacity-50"
                                                        aria-label={`Usuń zgodę RODO ${member.nameFist} ${member.nameLast}`}
                                                    >
                                                        <FaTrashCan />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={saving || !allStagesFinished}
                                                        onClick={() =>
                                                            document
                                                                .getElementById(
                                                                    `rodo-replace-${member.teamMemberId}`
                                                                )
                                                                ?.click()
                                                        }
                                                        aria-label={`Zastąp zgodę RODO ${member.nameFist} ${member.nameLast}`}
                                                        className="rounded-lg bg-brand-soft px-2 py-2 text-xs font-semibold text-brand-text hover:bg-brand-muted disabled:opacity-50"
                                                    >
                                                        <FaExchangeAlt />
                                                    </button>
                                                    <input
                                                        id={`rodo-replace-${member.teamMemberId}`}
                                                        type="file"
                                                        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                                                        className="sr-only"
                                                        disabled={saving || !allStagesFinished}
                                                        onChange={(event) => {
                                                            const file =
                                                                event.currentTarget.files?.[0];
                                                            if (file)
                                                                void addRodo(
                                                                    member.teamMemberId,
                                                                    file
                                                                );
                                                            event.currentTarget.value = "";
                                                        }}
                                                    />
                                                </div>
                                            )}
                                    </li>
                                ))}
                            </ul>
                            {isCaptain && (
                                <Button
                                    variant="danger"
                                    text={saving ? t("Usuwanie…") : t("Usuń drużynę")}
                                    icon={<FaTrash />}
                                    onClick={() => void deleteTeam()}
                                    disabled={saving}
                                    className="mt-6"
                                />
                            )}
                        </section>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {roles.isGuardian && (
                            <form
                                onSubmit={joinTeam}
                                className="rounded-2xl border border-line bg-surface p-6 shadow-sm"
                            >
                                <h2 className="text-xl font-semibold text-ink-heading">
                                    Dołącz do drużyny
                                </h2>
                                <p className="mt-1 text-sm text-ink-muted">
                                    Wpisz kod otrzymany od kapitana.
                                </p>
                                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                                    <input
                                        value={joinCode}
                                        onChange={(event) => setJoinCode(event.target.value)}
                                        className={`${inputClass} mt-0 font-mono uppercase`}
                                        placeholder={t("Kod dołączenia")}
                                        disabled={saving}
                                        required
                                    />
                                    <Button
                                        type="submit"
                                        text={saving ? t("Dołączanie…") : t("Dołącz")}
                                        disabled={saving}
                                    />
                                </div>
                            </form>
                        )}
                        {roles.isCaptain && (
                            <Button
                                text={t("Utwórz nową drużynę")}
                                icon={<FaPlus />}
                                onClick={openCreateTeam}
                            />
                        )}
                    </div>
                )}
            </main>
            <Modal
                isOpen={isCreateOpen}
                onClose={closeCreateTeam}
                title={t("Utwórz drużynę")}
                maxWidth="xl"
                footer={
                    <div className="flex flex-wrap justify-end gap-3">
                        <Button
                            variant="secondary"
                            text={t("Anuluj")}
                            onClick={closeCreateTeam}
                            disabled={saving}
                        />
                        <Button
                            type="submit"
                            form={createTeamFormId}
                            text={saving ? t("Tworzenie…") : t("Utwórz drużynę")}
                            icon={<FaPlus />}
                            disabled={saving}
                        />
                    </div>
                }
            >
                <form id={createTeamFormId} onSubmit={submitTeam} className="space-y-4">
                    <label className="block text-sm font-medium text-ink">
                        {t("Nazwa drużyny")}
                        <input
                            data-field="Name"
                            data-validation="entity-name"
                            maxLength={NAME_MAX_LENGTH}
                            className={inputClass}
                            value={teamName}
                            onChange={(event) => setTeamName(event.target.value)}
                            disabled={saving}
                            required
                            autoFocus
                        />
                    </label>

                    <section aria-labelledby="create-team-school-heading">
                        <div className="mb-4">
                            <h3
                                id="create-team-school-heading"
                                className="font-semibold text-ink-heading"
                            >
                                {t("Wybierz szkołę")}
                            </h3>
                            <p className="mt-1 text-sm text-ink-muted">
                                {t("Kliknij odpowiedni wiersz w tabeli.")}
                            </p>
                            {selectedSchool && (
                                <p className="mt-2 text-sm font-semibold text-brand-text">
                                    {t("Wybrano:")} {selectedSchool.name}
                                </p>
                            )}
                        </div>
                        <SchoolsTable
                            compact
                            schools={schools}
                            selectedRspo={selectedSchool?.rspo ?? null}
                            onRowClick={(school) => {
                                setSchoolId(school.id ?? "");
                                notifyCreateError("");
                            }}
                        />
                    </section>
                </form>
            </Modal>
            <Modal
                isOpen={addingMember}
                onClose={closeAddMember}
                title={t("Dodaj członków drużyny")}
                maxWidth="lg"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text={t("Anuluj")}
                            onClick={closeAddMember}
                            disabled={saving}
                        />
                        <Button
                            type="submit"
                            form={addMembersFormId}
                            text={saving ? t("Dodawanie…") : t("Dodaj osoby")}
                            icon={<FaPlus />}
                            disabled={saving || !teamRegistrationOpen}
                        />
                    </div>
                }
            >
                <form id={addMembersFormId} onSubmit={addMember} className="space-y-5">
                    <p className="text-sm text-ink-muted">
                        {t("Podaj imię i nazwisko osób, które chcesz dodać do drużyny.")}
                    </p>
                    {newMembers.map((member, index) => (
                        <fieldset
                            key={index}
                            className="grid gap-4 rounded-xl border border-line-subtle p-4 sm:grid-cols-2"
                        >
                            <legend className="px-1 text-sm font-semibold text-ink-heading">
                                {t("Osoba")} {index + 1}
                            </legend>
                            <label className="block text-sm font-medium text-ink">
                                {t("Imię")}
                                <input
                                    data-validation-label={`Osoba ${index + 1} — imię`}
                                    data-field="NameFirst"
                                    data-validation="optional-person-name"
                                    maxLength={NAME_MAX_LENGTH}
                                    className={inputClass}
                                    value={member.nameFirst}
                                    onChange={(event) =>
                                        setNewMembers((current) =>
                                            current.map((item, itemIndex) =>
                                                itemIndex === index
                                                    ? { ...item, nameFirst: event.target.value }
                                                    : item
                                            )
                                        )
                                    }
                                    disabled={saving || !teamRegistrationOpen}
                                    autoFocus={index === 0}
                                />
                            </label>
                            <label className="block text-sm font-medium text-ink">
                                {t("Nazwisko")}
                                <input
                                    data-validation-label={`Osoba ${index + 1} — nazwisko`}
                                    data-field="NameLast"
                                    data-validation="optional-person-name"
                                    maxLength={NAME_MAX_LENGTH}
                                    className={inputClass}
                                    value={member.nameLast}
                                    onChange={(event) =>
                                        setNewMembers((current) =>
                                            current.map((item, itemIndex) =>
                                                itemIndex === index
                                                    ? { ...item, nameLast: event.target.value }
                                                    : item
                                            )
                                        )
                                    }
                                    disabled={saving || !teamRegistrationOpen}
                                />
                            </label>
                        </fieldset>
                    ))}
                </form>
            </Modal>
            <PublicFooter showSponsors={false} />
        </div>
    );
};

export default CaptainHomeScreen;
