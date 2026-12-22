import { useEffect, useState, type FormEvent } from "react";
import { FaPaperPlane } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import Pagination from "../../components/Pagination";
import SelectListbox from "../../components/SelectListbox";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import type { User } from "../../types/models";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult } from "../../utils/apiFetcher";

const groups = [
    {
        value: "captains",
        label: "Kapitanowie",
        description: "Wszystkie zweryfikowane konta kapitanów, również bez przypisanej drużyny.",
    },
    {
        value: "guardians",
        label: "Opiekunowie",
        description: "Wszystkie zweryfikowane konta opiekunów, również bez przypisanej drużyny.",
    },
    {
        value: "schools",
        label: "Szkoły",
        description: "Wszystkie adresy e-mail szkół zapisane w bazie.",
    },
] as const;
type Group = (typeof groups)[number]["value"];
type RecipientType = Group | "users";
const recipientOptions = [
    ...groups,
    { value: "users", label: "Wybrane konta użytkowników" },
] as const;
const recipientName = (user: User) => [user.nameFirst, user.nameLast].filter(Boolean).join(" ");
const fieldClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading outline-none focus:border-brand-focus focus:ring-2 focus:ring-brand-muted";

export default function EmailsScreen() {
    const navigate = useNavigate();
    const [group, setGroup] = useState<RecipientType>("captains");
    const [subject, setSubject] = useState("");
    const [body, setBody] = useState("");
    const [sending, setSending] = useState(false);
    const [recipients, setRecipients] = useState<User[] | null>();
    const [recipientRevision, setRecipientRevision] = useState(0);
    const [recipientSearch, setRecipientSearch] = useState("");
    const [recipientPage, setRecipientPage] = useState(0);
    const [recipientPageSize, setRecipientPageSize] = useState(10);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const notifyFeedback = useFeedbackNotifier<{ error: boolean; message: string } | null>("error");
    const toUsers = group === "users";
    const terms = recipientSearch.trim().toLocaleLowerCase("pl").split(/\s+/);
    const filteredRecipients = (recipients ?? []).filter((user) => {
        const searchable = `${recipientName(user)} ${user.email}`.toLocaleLowerCase("pl");
        return terms.every((term) => searchable.includes(term));
    });
    const visibleRecipients = filteredRecipients.slice(
        recipientPage * recipientPageSize,
        (recipientPage + 1) * recipientPageSize
    );
    const selectedRecipients = (recipients ?? []).filter((user) => selectedIds.includes(user.id));
    const canSend =
        !sending && subject.trim() && body.trim() && (!toUsers || selectedRecipients.length > 0);

    useEffect(() => {
        if (!toUsers) return;
        let active = true;
        void apiListRequestResult<User>(
            `${apiEndpoints.users}?${firstPage}&Verified=true&ShowCensored=`,
            null,
            "GET",
            navigate
        ).then(({ data }) => {
            if (!active) return;
            setRecipients(
                data?.sort((first, second) => first.email.localeCompare(second.email, "pl")) ?? null
            );
            if (data) {
                const eligible = new Set(data.map((user) => user.id));
                setSelectedIds((ids) => ids.filter((id) => eligible.has(id)));
            }
        });
        return () => {
            active = false;
        };
    }, [navigate, recipientRevision, toUsers]);

    const toggleRecipient = (id: string) => {
        setSelectedIds((ids) =>
            ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
        );
    };

    const reloadRecipients = () => {
        setRecipients(undefined);
        setRecipientPage(0);
        setRecipientRevision((revision) => revision + 1);
    };

    const renderRecipientPagination = (position: "top" | "bottom") => (
        <Pagination
            position={position}
            label="Strony odbiorców"
            page={recipientPage}
            pageSize={recipientPageSize}
            total={filteredRecipients.length}
            visibleCount={visibleRecipients.length}
            onPage={setRecipientPage}
            onPageSize={(size) => {
                setRecipientPageSize(size);
                setRecipientPage(0);
            }}
            disabled={sending}
        />
    );

    const send = async (event: FormEvent) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (!canSend) return;
        setSending(true);
        notifyFeedback(null);
        const email = { messageSubject: subject.trim(), messageBody: body.trim() };
        const result = await apiRequestResult(
            toUsers ? apiEndpoints.emailsToUsers : apiEndpoints.bulkEmails(group),
            toUsers ? { email, users: selectedRecipients.map((user) => user.id) } : email,
            "POST",
            navigate,
            validationScope
        );
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            notifyFeedback({
                error: false,
                message: toUsers
                    ? `Zlecono wysyłkę do wybranych kont (${selectedRecipients.length}). Wiadomości zostaną wysłane w tle.`
                    : `Zlecono wysyłkę do grupy „${groups.find((item) => item.value === group)!.label}”. Wiadomości zostaną wysłane w tle; przyjęcie zlecenia nie oznacza potwierdzenia dostarczenia.`,
            });
            setSubject("");
            setBody("");
            if (toUsers) setSelectedIds([]);
        } else
            notifyFeedback({
                error: true,
                message:
                    result.error?.message ??
                    "Nie udało się zlecić wysyłki. Treść formularza została zachowana.",
            });
        setSending(false);
    };

    return (
        <div className="min-h-screen bg-canvas text-ink-heading">
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page">
                <header className="mb-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Komunikacja
                    </p>
                    <h1 className="mt-1 text-3xl font-bold">Wiadomości zbiorcze</h1>
                    <p className="mt-3 text-ink-secondary">
                        Wyślij wiadomość e-mail do grupy odbiorców lub wybranych kont.
                    </p>
                </header>
                <section className="max-w-4xl rounded-2xl border border-line bg-surface p-5 sm:p-6">
                    <form onSubmit={(event) => void send(event)} className="space-y-5">
                        <fieldset disabled={sending} className="space-y-5">
                            <div>
                                <p id="email-group-label" className="mb-2 text-sm font-semibold">
                                    Grupa odbiorców
                                </p>
                                <SelectListbox
                                    value={group}
                                    options={recipientOptions}
                                    onChange={(value) => {
                                        if (value === group) return;
                                        setGroup(value);
                                        if (value === "users") reloadRecipients();
                                        notifyFeedback(null);
                                    }}
                                    ariaLabelledBy="email-group-label"
                                />
                                {!toUsers && (
                                    <p className="mt-2 text-sm text-ink-secondary">
                                        {groups.find((item) => item.value === group)!.description}{" "}
                                        Wysyłka obejmuje całą grupę, bez ograniczenia do wybranej
                                        edycji.
                                    </p>
                                )}
                            </div>
                            {toUsers && (
                                <fieldset className="min-w-0 space-y-3 rounded-xl border border-line p-4">
                                    <legend className="px-1 text-sm font-semibold">
                                        Odbiorcy wiadomości
                                    </legend>
                                    {recipients === undefined ? (
                                        <p role="status" className="text-sm text-ink-secondary">
                                            Ładowanie odbiorców…
                                        </p>
                                    ) : recipients === null ? (
                                        <div className="flex flex-wrap items-center gap-3">
                                            <p role="alert" className="text-sm text-danger-text">
                                                Nie udało się pobrać odbiorców.
                                            </p>
                                            <Button
                                                variant="secondary"
                                                text="Spróbuj ponownie"
                                                onClick={reloadRecipients}
                                            />
                                        </div>
                                    ) : (
                                        <>
                                            <label className="block text-sm font-semibold">
                                                Szukaj odbiorców
                                                <input
                                                    type="search"
                                                    placeholder="Imię, nazwisko lub e-mail"
                                                    value={recipientSearch}
                                                    onChange={(event) => {
                                                        setRecipientSearch(event.target.value);
                                                        setRecipientPage(0);
                                                    }}
                                                    className={fieldClass}
                                                />
                                            </label>
                                            <p
                                                aria-live="polite"
                                                className="text-sm text-ink-secondary"
                                            >
                                                Wybrane konta ({selectedRecipients.length})
                                            </p>
                                            {selectedRecipients.length > 0 && (
                                                <ul
                                                    aria-label="Wybrani odbiorcy"
                                                    className="flex flex-wrap gap-2"
                                                >
                                                    {selectedRecipients.map((user) => (
                                                        <li key={user.id} className="min-w-0">
                                                            <Button
                                                                variant="secondary"
                                                                text={
                                                                    <span className="[overflow-wrap:anywhere]">
                                                                        Usuń {user.email}
                                                                    </span>
                                                                }
                                                                onClick={() =>
                                                                    toggleRecipient(user.id)
                                                                }
                                                            />
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                            {renderRecipientPagination("top")}
                                            {filteredRecipients.length === 0 ? (
                                                <p className="text-sm text-ink-secondary">
                                                    {recipientSearch.trim()
                                                        ? "Brak odbiorców pasujących do wyszukiwania."
                                                        : "Brak zweryfikowanych kont użytkowników."}
                                                </p>
                                            ) : (
                                                <ul
                                                    key={`${recipientPage}-${recipientPageSize}-${recipientSearch}`}
                                                    className="max-h-64 divide-y divide-line-subtle overflow-y-auto rounded-xl border border-line"
                                                >
                                                    {visibleRecipients.map((user) => (
                                                        <li key={user.id}>
                                                            <label className="flex cursor-pointer items-start gap-3 p-3 text-sm hover:bg-surface-muted">
                                                                <input
                                                                    type="checkbox"
                                                                    className="mt-0.5"
                                                                    checked={selectedIds.includes(
                                                                        user.id
                                                                    )}
                                                                    onChange={() =>
                                                                        toggleRecipient(user.id)
                                                                    }
                                                                />
                                                                <span className="min-w-0 [overflow-wrap:anywhere]">
                                                                    {recipientName(user) && (
                                                                        <span className="block font-semibold">
                                                                            {recipientName(user)}
                                                                        </span>
                                                                    )}
                                                                    <span className="block text-ink-secondary">
                                                                        {user.email}
                                                                    </span>
                                                                </span>
                                                            </label>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                            {renderRecipientPagination("bottom")}
                                        </>
                                    )}
                                </fieldset>
                            )}
                            <label className="block text-sm font-semibold">
                                Temat wiadomości *
                                <input
                                    data-field="Subject"
                                    required
                                    value={subject}
                                    onChange={(event) => setSubject(event.target.value)}
                                    className={fieldClass}
                                />
                            </label>
                            <label className="block text-sm font-semibold">
                                Wiadomość *
                                <textarea
                                    data-field="Body"
                                    required
                                    rows={12}
                                    value={body}
                                    onChange={(event) => setBody(event.target.value)}
                                    className={`${fieldClass} resize-y font-normal`}
                                />
                            </label>
                            <p className="text-sm text-ink-secondary">
                                Wpisz zwykły tekst. Wiadomość zostanie umieszczona w szablonie
                                e-mail konkursu KOALA.
                            </p>
                            <Button
                                text={sending ? "Zlecanie wysyłki…" : "Wyślij wiadomość"}
                                icon={<FaPaperPlane />}
                                type="submit"
                                disabled={!canSend}
                            />
                        </fieldset>
                    </form>
                </section>
            </main>
        </div>
    );
}
