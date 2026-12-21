import { useEffect, useId, useMemo, useState } from "react";
import { FaEdit, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import Modal from "../../components/Modal";
import RecordDates from "../../components/RecordDates";
import SelectListbox from "../../components/SelectListbox";
import { useFeedbackNotifier, useFeedbackState } from "../../hooks/useFeedbackState";
import type { Role, User } from "../../types/models";
import { apiEndpoints } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../../utils/apiFetcher";
import { isValidPersonName, NAME_MAX_LENGTH } from "../../utils/textValidation";

const USERS_ENDPOINT = apiEndpoints.users;
const editableRoles = [
    "ORGANIZATION_ADMIN",
    "ORGANIZATION_EDITOR",
    "ORGANIZATION_REVIEWER",
    "ORGANIZATION_RODO_MODERATOR",
] as const satisfies readonly Role[];
const roleLabels: Partial<Record<Role, string>> = {
    ORGANIZATION_ADMIN: "administrator",
    ORGANIZATION_EDITOR: "edytor",
    ORGANIZATION_REVIEWER: "recenzent",
    ORGANIZATION_RODO_MODERATOR: "moderator RODO",
    TEAM_CAPTAIN: "kapitan",
    TEAM_GUARDIAN: "opiekun",
};
const roleOptions = [
    { value: "", label: "Wszystkie role" },
    ...Object.entries(roleLabels).map(([value, label]) => ({ value, label })),
];
const inputClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted";

type Feedback = { tone: "success" | "error"; message: string } | null;
const sortUsers = (users: User[]) =>
    [...users].sort((first, second) => first.email.localeCompare(second.email, "pl"));
const fullName = (user: User) => [user.nameFirst, user.nameLast].filter(Boolean).join(" ").trim();
const normalizeSearch = (value: string) =>
    value
        .toLocaleLowerCase("pl")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ł/g, "l");

const UsersScreen = () => {
    const inviteFormId = useId();

    const navigate = useNavigate();
    const currentUserId = useMemo(() => localStorage.getItem("userId"), []);
    const [users, setUsers] = useState<User[]>([]);
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const filteredUsers = useMemo(() => {
        const terms = normalizeSearch(search).trim().split(/\s+/).filter(Boolean);
        return users.filter((user) => {
            if (roleFilter && !user.roles.includes(roleFilter as Role)) return false;
            const text = normalizeSearch(`${fullName(user)} ${user.email}`);
            return terms.every((term) => text.includes(term));
        });
    }, [users, search, roleFilter]);
    const [loading, setLoading] = useState(true);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<Feedback>(null, "error");
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [email, setEmail] = useState("");
    const [newRoles, setNewRoles] = useState<Role[]>([]);
    const notifyCreateError = useFeedbackNotifier<string>("error");
    const [creating, setCreating] = useState(false);
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [nameFirst, setNameFirst] = useState("");
    const [nameLast, setNameLast] = useState("");
    const [editedRoles, setEditedRoles] = useState<Role[]>([]);
    const notifyEditError = useFeedbackNotifier<string>("error");
    const [savingSection, setSavingSection] = useState<"name" | "roles" | null>(null);
    const editingOwnAccount = editingUser?.id === currentUserId;
    const hasTeamRole = editingUser?.roles.some(
        (role) => role === "TEAM_CAPTAIN" || role === "TEAM_GUARDIAN"
    );

    useEffect(() => {
        let active = true;
        const query = new URLSearchParams({ PageNumber: "0", PageSize: "100" });
        if (roleFilter) query.set("UserRoles", roleFilter);
        void apiListRequestResult<User>(`${USERS_ENDPOINT}?${query}`, null, "GET", navigate).then(
            ({ data }) => {
                if (!active) return;
                if (data) setUsers(sortUsers(data));
                else {
                    setUsers([]);
                    setFeedback({ tone: "error", message: "Nie udało się pobrać użytkowników." });
                }
                setLoading(false);
            }
        );
        return () => {
            active = false;
        };
    }, [navigate, setFeedback, roleFilter]);

    const closeCreate = () => {
        if (creating) return;
        setIsCreateOpen(false);
        setEmail("");
        setNewRoles([]);
        notifyCreateError("");
    };

    const openRoleEditor = (user: User) => {
        setEditingUser(user);
        setNameFirst(user.nameFirst ?? "");
        setNameLast(user.nameLast ?? "");
        setEditedRoles(
            user.roles.filter((role) =>
                editableRoles.includes(role as (typeof editableRoles)[number])
            )
        );
        notifyEditError("");
    };

    const closeRoleEditor = () => {
        if (savingSection) return;
        setEditingUser(null);
        setEditedRoles([]);
        notifyEditError("");
    };

    const toggleRole = (
        role: Role,
        roles: Role[],
        setter: React.Dispatch<React.SetStateAction<Role[]>>
    ) => {
        setter(roles.includes(role) ? roles.filter((item) => item !== role) : [...roles, role]);
    };

    const createUser = async () => {
        const normalizedEmail = email.trim().toLowerCase();
        notifyCreateError("");
        if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
            notifyCreateError("Podaj prawidłowy adres e-mail.");
            return;
        }
        if (newRoles.length === 0) {
            notifyCreateError("Wybierz co najmniej jedną rolę.");
            return;
        }

        setCreating(true);
        const { status, error } = await apiRequestResult<null>(
            USERS_ENDPOINT,
            { email: normalizedEmail, userRoles: newRoles },
            "POST",
            navigate,
            document.getElementById(inviteFormId)
        );
        if (status !== 201) {
            notifyCreateError(
                error?.validationErrors?.length
                    ? error.message
                    : "Nie udało się wysłać zaproszenia. Adres może być już zajęty."
            );
            setCreating(false);
            return;
        }

        setCreating(false);
        setIsCreateOpen(false);
        setEmail("");
        setNewRoles([]);
        notifyCreateError("");
        notifyFeedback({
            tone: "success",
            message: `Wysłano zaproszenie na adres ${normalizedEmail}.`,
        });
    };

    const deleteUser = async (user: User) => {
        if (user.id === currentUserId) {
            notifyFeedback({
                tone: "error",
                message: "Nie można usunąć aktualnie używanego konta.",
            });
            return;
        }
        const consequence = user.roles.includes("TEAM_CAPTAIN")
            ? " Usunięcie konta kapitana usuwa również jego drużynę."
            : "";
        if (!window.confirm(`Czy na pewno chcesz usunąć użytkownika ${user.email}?${consequence}`))
            return;

        setDeletingId(user.id);
        notifyFeedback(null);
        const { status } = await apiRequestResult<null>(
            `${USERS_ENDPOINT}/${user.id}`,
            null,
            "DELETE",
            navigate
        );
        if (status !== 200 && status !== 204) {
            notifyFeedback({ tone: "error", message: "Nie udało się usunąć użytkownika." });
        } else {
            setUsers((current) => current.filter((item) => item.id !== user.id));
            notifyFeedback({ tone: "success", message: `Usunięto konto ${user.email}.` });
        }
        setDeletingId(null);
    };

    const saveAccount = async (section: "name" | "roles", scope: HTMLFormElement) => {
        if (!editingUser || savingSection) return;
        if (section === "roles" && (editingOwnAccount || hasTeamRole)) return;
        notifyEditError("");
        const first = nameFirst.trim();
        const last = nameLast.trim();
        if (section === "name" && (!isValidPersonName(first) || !isValidPersonName(last))) {
            notifyEditError(
                "Imię i nazwisko mogą zawierać tylko litery, spacje, łączniki i apostrofy."
            );
            return;
        }
        if (section === "roles" && editedRoles.length === 0) {
            notifyEditError("Wybierz co najmniej jedną rolę.");
            return;
        }
        const unchanged =
            section === "name"
                ? first === editingUser.nameFirst && last === editingUser.nameLast
                : editedRoles.length === editingUser.roles.length &&
                  editedRoles.every((role) => editingUser.roles.includes(role));
        if (unchanged) {
            notifyEditError("Nie wprowadzono żadnych zmian.");
            return;
        }

        setSavingSection(section);
        const accountUrl = `${USERS_ENDPOINT}/${editingUser.id}`;
        const { data, error, status } = await apiRequestResult<User>(
            `${accountUrl}/${section}`,
            section === "name"
                ? { nameFirst: first, nameLast: last, version: editingUser.version }
                : { userRoles: editedRoles, version: editingUser.version },
            "PUT",
            navigate,
            scope
        );
        if (!data) {
            if (status === 409) {
                const fresh = await apiRequestResult<User>(accountUrl, null, "GET", navigate);
                if (fresh.data) {
                    openRoleEditor(fresh.data);
                    setUsers((current) =>
                        sortUsers(
                            current.map((user) => (user.id === fresh.data!.id ? fresh.data! : user))
                        )
                    );
                    notifyEditError("Wczytano aktualne dane konta. Wprowadź zmiany ponownie.");
                } else
                    notifyEditError("Dane konta zmieniły się. Odśwież listę i spróbuj ponownie.");
            } else notifyEditError(error?.message ?? "Nie udało się zapisać zmian konta.");
            setSavingSection(null);
            return;
        }

        setUsers((current) =>
            sortUsers(current.map((user) => (user.id === data.id ? data : user)))
        );
        setEditingUser(data);
        notifyFeedback({
            tone: "success",
            message:
                section === "name" ? "Zapisano imię i nazwisko." : "Zapisano role użytkownika.",
        });
        setSavingSection(null);
    };

    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                            Administracja
                        </p>
                        <h1 className="mt-1 text-3xl font-bold tracking-tight">Użytkownicy</h1>
                        <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
                            Zapraszaj użytkowników panelu i przypisuj im role. Zaproszona osoba
                            kończy rejestrację przez odnośnik wysłany w wiadomości e-mail.
                        </p>
                    </div>
                    <Button
                        text={
                            <>
                                <FaPlus />
                                <span className="ml-2">Zaproś użytkownika</span>
                            </>
                        }
                        onClick={() => setIsCreateOpen(true)}
                    />
                </section>

                {feedback && (
                    <div
                        role="status"
                        className={`mt-6 rounded-xl border px-4 py-3 text-sm ${
                            feedback.tone === "success" ? "app-status-success" : "app-status-danger"
                        }`}
                    >
                        {feedback.message}
                    </div>
                )}

                <section className="mt-8 space-y-4">
                    <div className="rounded-2xl border border-line bg-surface p-5">
                        <div className="mb-4 max-w-sm">
                            <p
                                id="user-role-filter"
                                className="mb-2 text-sm font-semibold text-ink"
                            >
                                Rola
                            </p>
                            <SelectListbox
                                value={roleFilter}
                                options={roleOptions}
                                onChange={(value) => {
                                    if (value === roleFilter) return;
                                    setLoading(true);
                                    setRoleFilter(value);
                                }}
                                ariaLabelledBy="user-role-filter"
                            />
                        </div>
                        <label
                            htmlFor="user-search"
                            className="block text-sm font-semibold text-ink"
                        >
                            Szukaj użytkownika
                        </label>
                        <input
                            id="user-search"
                            type="search"
                            placeholder="Imię, nazwisko lub e-mail"
                            className={inputClass}
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                        {!loading && (
                            <p aria-live="polite" className="mt-2 text-sm text-ink-secondary">
                                Wyświetlono {filteredUsers.length} z {users.length} użytkowników.
                            </p>
                        )}
                    </div>
                    {loading ? (
                        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-ink-muted shadow-sm">
                            Ładowanie użytkowników…
                        </div>
                    ) : filteredUsers.length === 0 ? (
                        <p className="rounded-2xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-ink-muted">
                            {users.length === 0
                                ? "Brak użytkowników do wyświetlenia."
                                : "Brak użytkowników pasujących do wyszukiwania."}
                        </p>
                    ) : (
                        filteredUsers.map((user) => {
                            const isCurrentUser = user.id === currentUserId;
                            return (
                                <article
                                    key={user.id}
                                    className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
                                >
                                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="break-words text-lg font-semibold [overflow-wrap:anywhere]">
                                                    {fullName(user) || user.email}
                                                </h2>
                                                {isCurrentUser && (
                                                    <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-secondary">
                                                        Twoje konto
                                                    </span>
                                                )}
                                            </div>
                                            {fullName(user) && (
                                                <p className="mt-1 break-words text-sm text-ink-secondary [overflow-wrap:anywhere]">
                                                    {user.email}
                                                </p>
                                            )}
                                            <RecordDates
                                                createdAt={user.createdAt}
                                                updatedAt={user.updatedAt}
                                                className="mt-3"
                                            />
                                            <div className="mt-3 flex flex-wrap gap-2">
                                                {user.roles.map((role) => (
                                                    <span
                                                        key={role}
                                                        className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-text-strong"
                                                    >
                                                        {roleLabels[
                                                            role as keyof typeof roleLabels
                                                        ] ?? role.toLowerCase()}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 flex-wrap gap-2">
                                            <Button
                                                text={
                                                    <>
                                                        <span>Edytuj</span>
                                                        <FaEdit aria-hidden="true" />
                                                    </>
                                                }
                                                disabled={
                                                    deletingId !== null || savingSection !== null
                                                }
                                                onClick={() => openRoleEditor(user)}
                                                className="px-3"
                                            />
                                            <Button
                                                variant="danger"
                                                text={
                                                    <>
                                                        <span>Usuń</span>
                                                        <FaTrash aria-hidden="true" />
                                                    </>
                                                }
                                                disabled={isCurrentUser || deletingId === user.id}
                                                onClick={() => void deleteUser(user)}
                                                className="px-3"
                                            />
                                        </div>
                                    </div>
                                </article>
                            );
                        })
                    )}
                </section>
            </main>

            <Modal
                isOpen={isCreateOpen}
                onClose={closeCreate}
                title="Zaproś użytkownika"
                maxWidth="md"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            disabled={creating}
                            onClick={closeCreate}
                        />
                        <Button
                            type="submit"
                            form={inviteFormId}
                            text={creating ? "Wysyłanie…" : "Wyślij zaproszenie"}
                            disabled={creating}
                        />
                    </div>
                }
            >
                <form
                    id={inviteFormId}
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void createUser();
                    }}
                >
                    <label className="block text-sm font-semibold text-ink">
                        E-mail
                        <input
                            data-field="Email"
                            maxLength={320}
                            className={inputClass}
                            type="email"
                            autoComplete="email"
                            value={email}
                            disabled={creating}
                            onChange={(event) => setEmail(event.target.value)}
                            required
                        />
                    </label>
                    <div
                        data-field="UserRoles"
                        data-validation="required"
                        data-validation-label="Role"
                        data-validation-value={newRoles.join(",")}
                        tabIndex={-1}
                    >
                        <p className="mb-2 text-sm font-semibold text-ink">Role</p>
                        <div className="flex flex-wrap gap-3">
                            {editableRoles.map((role) => (
                                <label
                                    key={role}
                                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition hover:bg-brand-soft"
                                >
                                    <input
                                        type="checkbox"
                                        checked={newRoles.includes(role)}
                                        disabled={creating}
                                        onChange={() => toggleRole(role, newRoles, setNewRoles)}
                                    />
                                    {roleLabels[role]}
                                </label>
                            ))}
                        </div>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={editingUser !== null}
                onClose={closeRoleEditor}
                title="Edytuj użytkownika"
                maxWidth="md"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Zamknij"
                            disabled={savingSection !== null}
                            onClick={closeRoleEditor}
                        />
                    </div>
                }
            >
                <p className="mb-4 break-words text-sm text-ink-secondary">
                    Konto: <span className="font-semibold text-ink">{editingUser?.email}</span>
                </p>
                <form
                    className="space-y-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void saveAccount("name", event.currentTarget);
                    }}
                >
                    <fieldset
                        disabled={savingSection !== null}
                        className="grid gap-3 sm:grid-cols-2"
                    >
                        <legend className="mb-2 text-sm font-semibold">Dane użytkownika</legend>
                        <label className="block text-sm">
                            Imię
                            <input
                                className={inputClass}
                                data-field="NameFirst"
                                data-validation="person-name"
                                required
                                maxLength={NAME_MAX_LENGTH}
                                value={nameFirst}
                                onChange={(event) => setNameFirst(event.target.value)}
                            />
                        </label>
                        <label className="block text-sm">
                            Nazwisko
                            <input
                                className={inputClass}
                                data-field="NameLast"
                                data-validation="person-name"
                                required
                                maxLength={NAME_MAX_LENGTH}
                                value={nameLast}
                                onChange={(event) => setNameLast(event.target.value)}
                            />
                        </label>
                    </fieldset>
                    <Button
                        type="submit"
                        text={savingSection === "name" ? "Zapisywanie…" : "Zapisz imię i nazwisko"}
                        disabled={savingSection !== null}
                    />
                </form>
                {editingUser && (editingOwnAccount || hasTeamRole) ? (
                    <div className="mt-5 space-y-2 border-t border-line pt-5 text-sm">
                        <p className="font-semibold text-ink">Aktualne role</p>
                        <p className="text-ink-secondary">
                            {editingUser.roles.map((role) => roleLabels[role] ?? role).join(", ") ||
                                "Brak ról"}
                        </p>
                    </div>
                ) : (
                    <form
                        className="mt-5 space-y-4 border-t border-line pt-5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            void saveAccount("roles", event.currentTarget);
                        }}
                    >
                        <fieldset data-field="UserRoles" disabled={savingSection !== null}>
                            <legend className="mb-2 text-sm font-semibold text-ink">
                                Role organizacyjne
                            </legend>
                            <div className="flex flex-wrap gap-3">
                                {editableRoles.map((role) => (
                                    <label
                                        key={role}
                                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition hover:bg-brand-soft"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={editedRoles.includes(role)}
                                            onChange={() =>
                                                toggleRole(role, editedRoles, setEditedRoles)
                                            }
                                        />
                                        {roleLabels[role]}
                                    </label>
                                ))}
                            </div>
                            <Button
                                className="mt-3"
                                type="submit"
                                text={savingSection === "roles" ? "Zapisywanie…" : "Zapisz role"}
                                disabled={savingSection !== null}
                            />
                        </fieldset>
                    </form>
                )}
            </Modal>
        </div>
    );
};

export default UsersScreen;
