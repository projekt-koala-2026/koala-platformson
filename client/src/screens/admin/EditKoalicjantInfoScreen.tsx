import type { FormEvent } from "react";
import { useEffect, useId, useState } from "react";
import { FaEdit, FaEye, FaEyeSlash, FaImage, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import ImagePicker from "../../components/ImagePicker";
import MarkdownEditor from "../../components/MarkdownEditor";
import MarkdownRenderer from "../../components/MarkdownRenderer";
import Modal from "../../components/Modal";
import RecordDates from "../../components/RecordDates";
import { useFeedbackState } from "../../hooks/useFeedbackState";
import type { ApiKoalicjant, Koalicjant, ManagedFile } from "../../types/models";
import { adaptKoalicjant } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, resolveApiAssetUrl } from "../../utils/apiFetcher";
import { containsEmoji, EMOJI_NAME_ERROR, isValidPersonName } from "../../utils/textValidation";

interface KoalicjantForm {
    nameFirst: string;
    nameLast: string;
    profilePicture: string;
    description: string;
    isVisible: boolean;
}
const emptyForm: KoalicjantForm = {
    nameFirst: "",
    nameLast: "",
    profilePicture: "",
    description: "",
    isVisible: true,
};
const inputClass =
    "mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink-heading outline-none transition placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted";

const EditKoalicjantInfo = () => {
    const modalFormId = useId();

    const navigate = useNavigate();
    const [koalicjants, setKoalicjants] = useState<Koalicjant[]>([]);
    const [rawKoalicjants, setRawKoalicjants] = useState<Record<string, ApiKoalicjant>>({});
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState<Koalicjant | null>(null);
    const [creating, setCreating] = useState(false);
    const [deleting, setDeleting] = useState<Koalicjant | null>(null);
    const [form, setForm] = useState<KoalicjantForm>(emptyForm);
    const [showImages, setShowImages] = useState(false);
    const [saving, setSaving] = useState(false);
    const [visibilityId, setVisibilityId] = useState<string | null>(null);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<{
        tone: "success" | "error";
        message: string;
    } | null>(null, "error");

    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiKoalicjant>(
            `${apiEndpoints.koalicjants}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                setKoalicjants(result.data.map(adaptKoalicjant));
                setRawKoalicjants(
                    Object.fromEntries(result.data.map((person) => [person.id, person]))
                );
            } else if (result.status !== 404)
                setFeedback({
                    tone: "error",
                    message: "Nie udało się pobrać listy koalicjantów.",
                });
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate, setFeedback]);

    const openEdit = (person: Koalicjant) => {
        if (saving) return;
        setCreating(false);
        const source = rawKoalicjants[person.id];
        setForm({
            nameFirst: source?.nameFirst ?? "",
            nameLast: source?.nameLast ?? "",
            profilePicture: person.profilePicture,
            description: person.description ?? "",
            isVisible: source?.isVisible ?? true,
        });
        setShowImages(false);
        setModal(person);
        notifyFeedback(null);
    };
    const closeModal = () => {
        if (!saving) {
            setModal(null);
            setCreating(false);
            setDeleting(null);
            setForm(emptyForm);
            setShowImages(false);
        }
    };
    const openCreate = () => {
        setModal(null);
        setCreating(true);
        setForm(emptyForm);
        setShowImages(false);
        notifyFeedback(null);
    };
    const remove = async () => {
        if (!deleting || saving) return;
        setSaving(true);
        const result = await apiRequestResult(
            `${apiEndpoints.koalicjants}/${deleting.id}`,
            null,
            "DELETE",
            navigate
        );
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            setKoalicjants((items) => items.filter((item) => item.id !== deleting.id));
            setDeleting(null);
            notifyFeedback({ tone: "success", message: "Profil koalicjanta został usunięty." });
        } else {
            notifyFeedback({
                tone: "error",
                message: result.error?.message ?? "Nie udało się usunąć profilu.",
            });
        }
        setSaving(false);
    };
    const changeVisibility = async (person: Koalicjant) => {
        if (saving || visibilityId) return;
        const source = rawKoalicjants[person.id];
        if (!source) {
            notifyFeedback({
                tone: "error",
                message: "Odśwież listę przed zmianą widoczności koalicjanta.",
            });
            return;
        }

        setVisibilityId(person.id);
        notifyFeedback(null);
        const { data, error } = await apiRequestResult<ApiKoalicjant>(
            `${apiEndpoints.koalicjants}/${person.id}`,
            {
                nameFirst: source.nameFirst,
                nameLast: source.nameLast,
                contentJson: source.contentJson,
                isVisible: !source.isVisible,
            },
            "PUT",
            navigate
        );
        if (data) {
            setKoalicjants((items) =>
                items.map((item) => (item.id === data.id ? adaptKoalicjant(data) : item))
            );
            setRawKoalicjants((items) => ({ ...items, [data.id]: data }));
            notifyFeedback({
                tone: "success",
                message: data.isVisible
                    ? "Koalicjant został opublikowany."
                    : "Koalicjant został ukryty.",
            });
        } else {
            notifyFeedback({
                tone: "error",
                message: error?.message ?? "Nie udało się zmienić widoczności koalicjanta.",
            });
        }
        setVisibilityId(null);
    };
    const chooseImage = (file: ManagedFile) => {
        setForm((value) => ({
            ...value,
            profilePicture: new URL(resolveApiAssetUrl(file.filePath), window.location.origin).href,
        }));
        setShowImages(false);
    };

    const imageInputValue =
        form.profilePicture && !/^(https?:|data:|blob:)/i.test(form.profilePicture)
            ? new URL(resolveApiAssetUrl(form.profilePicture), window.location.origin).href
            : form.profilePicture;

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (saving || (!modal && !creating)) return;
        notifyFeedback(null);
        const normalized: KoalicjantForm = {
            nameFirst: form.nameFirst.trim(),
            nameLast: form.nameLast.trim(),
            profilePicture: form.profilePicture.trim(),
            description: form.description.trim(),
            isVisible: form.isVisible,
        };
        if (!normalized.nameFirst || !normalized.nameLast) {
            notifyFeedback({ tone: "error", message: "Imię i nazwisko są wymagane." });
            return;
        }
        if (containsEmoji(normalized.nameFirst) || containsEmoji(normalized.nameLast)) {
            notifyFeedback({ tone: "error", message: EMOJI_NAME_ERROR });
            return;
        }
        if (
            ![normalized.nameFirst, normalized.nameLast].every(
                (name) => name.length <= 100 && isValidPersonName(name)
            )
        ) {
            notifyFeedback({
                tone: "error",
                message:
                    "Imię i nazwisko mogą mieć do 100 znaków: litery, spacje, łączniki i apostrofy.",
            });
            return;
        }
        if (!normalized.profilePicture) {
            notifyFeedback({ tone: "error", message: "Wybierz zdjęcie lub podaj jego adres." });
            return;
        }
        if (!normalized.description) {
            notifyFeedback({ tone: "error", message: "Opis koalicjanta jest wymagany." });
            return;
        }
        setSaving(true);
        {
            const { data: updated, error } = await apiRequestResult<ApiKoalicjant>(
                modal ? `${apiEndpoints.koalicjants}/${modal.id}` : apiEndpoints.koalicjants,
                {
                    nameFirst: normalized.nameFirst,
                    nameLast: normalized.nameLast,
                    contentJson: JSON.stringify({
                        koalicjant_profile_image_url: normalized.profilePicture,
                        body_pl: normalized.description,
                        version: "1",
                    }),
                    isVisible: normalized.isVisible,
                },
                modal ? "PUT" : "POST",
                navigate,
                validationScope
            );
            if (updated) {
                const adapted = adaptKoalicjant(updated);
                setKoalicjants((items) =>
                    modal
                        ? items.map((item) => (item.id === modal.id ? adapted : item))
                        : [...items, adapted]
                );
                setRawKoalicjants((items) => ({ ...items, [updated.id]: updated }));
                setModal(null);
                setCreating(false);
                setForm(emptyForm);
                notifyFeedback({ tone: "success", message: "Dane koalicjanta zostały zapisane." });
            } else
                notifyFeedback({
                    tone: "error",
                    message: error?.message ?? "Nie udało się zapisać danych koalicjanta.",
                });
        }
        setSaving(false);
    };

    return (
        <>
            <AdminHeader navigate={navigate} />
            <main className="app-admin-page space-y-7">
                <header className="flex flex-col gap-5 border-b border-line-subtle pb-6 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                            Administracja
                        </p>
                        <h1 className="mt-1 text-3xl font-bold tracking-tight">Koalicjanci</h1>
                        <p className="mt-3 max-w-2xl text-ink-secondary">
                            Dodawaj i edytuj profile osób współtworzących konkurs oraz ich
                            widoczność na stronie KOALicjA.
                        </p>
                    </div>
                    <Button
                        text="Dodaj koalicjanta"
                        icon={<FaPlus />}
                        onClick={openCreate}
                        disabled={loading || saving}
                    />
                </header>
                {feedback && !modal && !creating && !deleting && (
                    <div
                        role={feedback.tone === "error" ? "alert" : "status"}
                        className={`rounded-xl border p-4 text-sm ${feedback.tone === "success" ? "app-status-success" : "app-status-danger"}`}
                    >
                        {feedback.message}
                    </div>
                )}
                {loading ? (
                    <div className="rounded-2xl border border-line bg-surface p-12 text-center text-sm text-ink-muted">
                        Ładowanie koalicjantów…
                    </div>
                ) : koalicjants.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
                        <h2 className="font-semibold text-ink-strong">Brak koalicjantów</h2>
                        <p className="mt-2 text-sm text-ink-muted">
                            Użyj przycisku „Dodaj koalicjanta”, aby utworzyć pierwszy profil.
                        </p>
                    </div>
                ) : (
                    <section className="grid gap-5 md:grid-cols-2">
                        {koalicjants.map((person) => (
                            <article
                                key={person.id}
                                className="admin-record-card flex min-h-56 flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm"
                            >
                                <div className="admin-record-card-header grid items-start gap-3">
                                    <div className="flex min-w-0 items-start gap-4">
                                        <div className="relative grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-brand-soft text-2xl font-bold text-brand-text">
                                            <span>{person.name.charAt(0).toUpperCase()}</span>
                                            {person.profilePicture && (
                                                <img
                                                    src={resolveApiAssetUrl(person.profilePicture)}
                                                    alt={person.name}
                                                    className="absolute inset-0 h-full w-full object-cover"
                                                    onError={(event) => {
                                                        event.currentTarget.hidden = true;
                                                    }}
                                                />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <h2 className="text-lg font-semibold text-ink-heading">
                                                {person.name}
                                            </h2>
                                        </div>
                                    </div>
                                    <div className="admin-record-card-meta flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                        <span
                                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${person.isVisible ? "bg-brand-soft text-brand-text" : "bg-surface-muted text-ink-secondary"}`}
                                        >
                                            {person.isVisible ? "Widoczny" : "Ukryty"}
                                        </span>
                                        <RecordDates
                                            createdAt={person.createdAt}
                                            updatedAt={person.updatedAt}
                                        />
                                    </div>
                                </div>
                                <div className="my-4 line-clamp-4 text-sm leading-6 text-ink-secondary">
                                    {person.description ? (
                                        <MarkdownRenderer content={person.description} />
                                    ) : (
                                        "Brak opisu."
                                    )}
                                </div>
                                <div className="mt-auto flex flex-wrap gap-2 border-t border-line-subtle pt-4">
                                    <Button
                                        text={
                                            visibilityId === person.id
                                                ? "Zapisywanie…"
                                                : person.isVisible
                                                  ? "Ukryj"
                                                  : "Opublikuj"
                                        }
                                        icon={person.isVisible ? <FaEyeSlash /> : <FaEye />}
                                        disabled={saving || visibilityId !== null}
                                        onClick={() => void changeVisibility(person)}
                                    />
                                    <Button
                                        text={
                                            <>
                                                <FaEdit />
                                                <span className="ml-2">Edytuj</span>
                                            </>
                                        }
                                        onClick={() => openEdit(person)}
                                        disabled={saving}
                                        className="px-3"
                                    />
                                    <Button
                                        variant="danger"
                                        text="Usuń"
                                        icon={<FaTrash />}
                                        disabled={saving}
                                        onClick={() => {
                                            notifyFeedback(null);
                                            setDeleting(person);
                                        }}
                                    />
                                </div>
                            </article>
                        ))}
                    </section>
                )}
            </main>
            <Modal
                isOpen={(modal !== null || creating) && !showImages}
                onClose={closeModal}
                title={creating ? "Dodaj koalicjanta" : "Edytuj koalicjanta"}
                maxWidth="xl"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            onClick={closeModal}
                            disabled={saving}
                        />

                        <Button
                            type="submit"
                            form={modalFormId}
                            text={saving ? "Zapisywanie…" : "Zapisz"}
                            disabled={saving}
                        />
                    </div>
                }
            >
                <form id={modalFormId} onSubmit={submit} className="space-y-4">
                    <fieldset disabled={saving} className="space-y-4">
                        {feedback?.tone === "error" && (
                            <p
                                role="alert"
                                className="app-status-danger rounded-xl border p-3 text-sm"
                            >
                                {feedback.message}
                            </p>
                        )}
                        <div className="grid gap-5 md:grid-cols-[1fr_12rem]">
                            <div className="space-y-4">
                                <label className="block text-sm font-medium text-ink">
                                    Imię *
                                    <input
                                        data-field="NameFirst"
                                        data-validation="person-name"
                                        value={form.nameFirst}
                                        onChange={(event) =>
                                            setForm((value) => ({
                                                ...value,
                                                nameFirst: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                        maxLength={100}
                                        required
                                    />
                                </label>
                                <label className="block text-sm font-medium text-ink">
                                    Nazwisko *
                                    <input
                                        data-field="NameLast"
                                        data-validation="person-name"
                                        value={form.nameLast}
                                        onChange={(event) =>
                                            setForm((value) => ({
                                                ...value,
                                                nameLast: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                        maxLength={100}
                                        required
                                    />
                                </label>
                                <label className="block text-sm font-medium text-ink">
                                    Adres zdjęcia *
                                    <input
                                        value={imageInputValue}
                                        data-field="ProfilePicture"
                                        onChange={(event) =>
                                            setForm((value) => ({
                                                ...value,
                                                profilePicture: event.target.value,
                                            }))
                                        }
                                        type="url"
                                        className={inputClass}
                                        placeholder="https://… lub ścieżka z biblioteki"
                                        required
                                    />
                                </label>
                                <Button
                                    text={
                                        <>
                                            <FaImage />
                                            <span className="ml-2">Wybierz z biblioteki</span>
                                        </>
                                    }
                                    onClick={() => setShowImages(true)}
                                    variant="secondary"
                                />
                                {showImages && (
                                    <p className="text-sm text-ink-subtle">
                                        Wybierz zdjęcie z biblioteki znajdującej się pod opisem.
                                    </p>
                                )}
                                <label className="flex items-center gap-2 text-sm font-medium text-ink">
                                    Opis *
                                </label>
                                <MarkdownEditor
                                    key={`${modal?.id ?? "new"}-${creating}`}
                                    label="Opis *"
                                    initialValue={form.description}
                                    onChange={(description) =>
                                        setForm((value) => ({ ...value, description }))
                                    }
                                    disabled={saving}
                                    required
                                />
                            </div>
                            <div className="grid min-h-48 place-items-center overflow-hidden rounded-2xl border border-line bg-canvas">
                                {form.profilePicture ? (
                                    <img
                                        src={resolveApiAssetUrl(form.profilePicture)}
                                        alt="Podgląd zdjęcia"
                                        className="h-48 w-full object-cover"
                                    />
                                ) : (
                                    <span className="px-4 text-center text-sm text-ink-subtle">
                                        Podgląd zdjęcia
                                    </span>
                                )}
                            </div>
                        </div>
                    </fieldset>
                </form>
            </Modal>
            <Modal
                isOpen={showImages}
                onClose={() => setShowImages(false)}
                title="Wybierz zdjęcie z biblioteki"
                maxWidth="xl"
            >
                <ImagePicker navigate={navigate} onSelect={chooseImage} />
            </Modal>
            <Modal
                isOpen={deleting !== null}
                onClose={closeModal}
                title="Usuń koalicjanta"
                footer={
                    <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                            variant="secondary"
                            text="Anuluj"
                            onClick={closeModal}
                            disabled={saving}
                        />
                        <Button
                            variant="danger"
                            text={saving ? "Usuwanie…" : "Usuń profil"}
                            icon={<FaTrash />}
                            onClick={() => void remove()}
                            disabled={saving}
                        />
                    </div>
                }
            >
                <p>
                    Czy usunąć profil „{deleting?.name}”? Konto użytkownika oraz zdjęcie w
                    bibliotece pozostaną bez zmian.
                </p>
            </Modal>
        </>
    );
};

export default EditKoalicjantInfo;
