import type { FormEvent } from "react";
import { useEffect, useId, useState } from "react";
import { FaEdit, FaExternalLinkAlt, FaPlus, FaTrash } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import AdminHeader from "../../components/AdminHeader";
import Button from "../../components/Button";
import ImagePicker from "../../components/ImagePicker";
import Modal from "../../components/Modal";
import RecordDates from "../../components/RecordDates";
import SelectListbox from "../../components/SelectListbox";
import SponsorLogo from "../../components/SponsorLogo";
import { useFeedbackState } from "../../hooks/useFeedbackState";
import type { ApiSponsor, Sponsor, SponsorType } from "../../types/models";
import { adaptSponsor } from "../../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../../utils/apiEndpoints";
import { apiListRequestResult, apiRequestResult, resolveApiAssetUrl } from "../../utils/apiFetcher";
import { isValidAssetUrl } from "../../utils/assetUrl";
import { sponsorFilterTypeOptions, sponsorTypeOptions } from "../../utils/sponsorTypes";
import { isValidEntityName, NAME_MAX_LENGTH, NAME_RULE_HINT } from "../../utils/textValidation";

interface SponsorForm {
    type: SponsorType;
    name: string;
    websiteUrl: string;
    logoLightUrl: string;
    logoDarkUrl: string;
    description: string;
    isVisible: boolean;
}
const emptyForm: SponsorForm = {
    type: "sponsor",
    name: "",
    websiteUrl: "",
    logoLightUrl: "",
    logoDarkUrl: "",
    description: "",
    isVisible: true,
};
const inputClass =
    "mt-1.5 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink-heading outline-none transition placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted";
const isHttpUrl = (value: string) => {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
};

const EditSponsorInfo = () => {
    const modalFormId = useId();

    const navigate = useNavigate();
    const [sponsors, setSponsors] = useState<Sponsor[]>([]);
    const [typeFilter, setTypeFilter] = useState<SponsorType | "all">("all");
    const [versions, setVersions] = useState<Record<string, number>>({});
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState<"create" | Sponsor | null>(null);
    const [form, setForm] = useState<SponsorForm>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [showImagePicker, setShowImagePicker] = useState<"logoLightUrl" | "logoDarkUrl" | null>(
        null
    );
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [feedback, setFeedback, notifyFeedback] = useFeedbackState<{
        tone: "success" | "error";
        message: string;
    } | null>(null, "error");

    const visibleSponsors =
        typeFilter === "all" ? sponsors : sponsors.filter((sponsor) => sponsor.type === typeFilter);

    useEffect(() => {
        let active = true;
        void apiListRequestResult<ApiSponsor>(
            `${apiEndpoints.sponsors}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then((result) => {
            if (!active) return;
            if (result.data) {
                setSponsors(result.data.map(adaptSponsor));
                setVersions(Object.fromEntries(result.data.map((item) => [item.id, item.version])));
            } else
                setFeedback({
                    tone: "error",
                    message: "Nie udało się pobrać listy sponsorów.",
                });
            setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [navigate, setFeedback]);

    const openCreate = () => {
        setForm(emptyForm);
        setModal("create");
        notifyFeedback(null);
    };
    const openEdit = (sponsor: Sponsor) => {
        setForm({
            type: sponsor.type,
            name: sponsor.name,
            websiteUrl: sponsor.websiteUrl,
            logoLightUrl: sponsor.logoLightUrl ?? sponsor.logoUrl ?? "",
            logoDarkUrl: sponsor.logoDarkUrl ?? "",
            description: sponsor.description ?? "",
            isVisible: sponsor.isVisible,
        });
        setModal(sponsor);
        notifyFeedback(null);
    };
    const closeModal = () => {
        if (!saving) {
            setModal(null);
            setForm(emptyForm);
        }
    };

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (saving) return;
        notifyFeedback(null);
        const normalized: SponsorForm = {
            type: form.type,
            name: form.name.trim(),
            websiteUrl: form.websiteUrl.trim(),
            logoLightUrl: form.logoLightUrl.trim(),
            logoDarkUrl: form.logoDarkUrl.trim(),
            description: form.description.trim(),
            isVisible: form.isVisible,
        };
        if (!normalized.name) {
            notifyFeedback({ tone: "error", message: "Nazwa sponsora jest wymagana." });
            return;
        }
        if (!isValidEntityName(normalized.name)) {
            notifyFeedback({
                tone: "error",
                message: `Nazwa sponsora: ${NAME_RULE_HINT}`,
            });
            return;
        }
        if (normalized.websiteUrl && !isHttpUrl(normalized.websiteUrl)) {
            notifyFeedback({
                tone: "error",
                message: "Adres strony musi być poprawnym URL-em HTTP lub HTTPS.",
            });
            return;
        }
        if (
            [normalized.logoLightUrl, normalized.logoDarkUrl].some(
                (url) => url && !isValidAssetUrl(url)
            )
        ) {
            notifyFeedback({
                tone: "error",
                message: "Podaj adres logo HTTP lub HTTPS albo wybierz plik z biblioteki.",
            });
            return;
        }
        if (!normalized.description) {
            notifyFeedback({ tone: "error", message: "Opis sponsora jest wymagany." });
            return;
        }
        const payload = {
            name: normalized.name,
            contentJson: JSON.stringify({
                version: "1",
                sponsor_web_url: normalized.websiteUrl || null,
                sponsor_logo_image_url_light_theme: normalized.logoLightUrl || null,
                sponsor_logo_image_url_dark_theme: normalized.logoDarkUrl || null,
                sponsor_type: normalized.type,
                body_pl: normalized.description,
            }),
            isVisible: normalized.isVisible,
            version: modal !== "create" && modal ? (versions[modal.id] ?? 0) : 0,
        };
        setSaving(true);
        if (modal === "create") {
            const { data: created, error } = await apiRequestResult<ApiSponsor>(
                apiEndpoints.sponsors,
                payload,
                "POST",
                navigate,
                validationScope
            );
            if (created) {
                const adapted = adaptSponsor(created);
                setSponsors((items) => [...items, adapted]);
                setVersions((items) => ({ ...items, [created.id]: created.version }));
                setModal(null);
                setForm(emptyForm);
                notifyFeedback({ tone: "success", message: `Dodano sponsora „${adapted.name}”.` });
            } else
                notifyFeedback({
                    tone: "error",
                    message: error?.validationErrors?.length
                        ? error.message
                        : "Nie udało się dodać sponsora.",
                });
        } else if (modal) {
            const { data: updated, error } = await apiRequestResult<ApiSponsor>(
                `${apiEndpoints.sponsors}/${modal.id}`,
                payload,
                "PUT",
                navigate,
                validationScope
            );
            if (updated) {
                const adapted = adaptSponsor(updated);
                setSponsors((items) =>
                    items.map((item) => (item.id === modal.id ? adapted : item))
                );
                setVersions((items) => ({ ...items, [updated.id]: updated.version }));
                setModal(null);
                setForm(emptyForm);
                notifyFeedback({ tone: "success", message: "Dane sponsora zostały zapisane." });
            } else
                notifyFeedback({
                    tone: "error",
                    message: error?.validationErrors?.length
                        ? error.message
                        : "Nie udało się zapisać danych sponsora.",
                });
        }
        setSaving(false);
    };

    const remove = async (sponsor: Sponsor) => {
        if (!window.confirm(`Usunąć sponsora „${sponsor.name}”?`)) return;
        setPendingId(sponsor.id);
        notifyFeedback(null);
        const { status } = await apiRequestResult<null>(
            `${apiEndpoints.sponsors}/${sponsor.id}`,
            null,
            "DELETE",
            navigate
        );
        if (status === 200 || status === 204) {
            setSponsors((items) => items.filter((item) => item.id !== sponsor.id));
            notifyFeedback({ tone: "success", message: "Sponsor został usunięty." });
        } else notifyFeedback({ tone: "error", message: "Nie udało się usunąć sponsora." });
        setPendingId(null);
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
                        <h1 className="mt-1 text-3xl font-bold tracking-tight">Sponsorzy</h1>
                        <p className="mt-3 max-w-2xl text-ink-secondary">
                            Zarządzaj organizatorami, sponsorami i patronami wyświetlanymi w stopce
                            strony.
                        </p>
                    </div>
                    <div className="flex flex-row gap-4">
                        <SelectListbox
                            className="min-w-56 max-w-56"
                            required
                            fieldName="Filtrowanie sponsorów po typie"
                            value={typeFilter}
                            onChange={(type: SponsorType | "all") => setTypeFilter(type)}
                            ariaLabelledBy="sponsor-filter-type"
                            options={sponsorFilterTypeOptions}
                        ></SelectListbox>
                        <Button
                            text={
                                <>
                                    <FaPlus />
                                    <span className="ml-2">Dodaj sponsora</span>
                                </>
                            }
                            onClick={openCreate}
                        />
                    </div>
                </header>
                {feedback && !modal && (
                    <div
                        role={feedback.tone === "error" ? "alert" : "status"}
                        className={`rounded-xl border p-4 text-sm ${feedback.tone === "success" ? "app-status-success" : "app-status-danger"}`}
                    >
                        {feedback.message}
                    </div>
                )}
                {loading ? (
                    <div className="rounded-2xl border border-line bg-surface p-12 text-center text-sm text-ink-muted">
                        Ładowanie sponsorów…
                    </div>
                ) : visibleSponsors.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
                        <h2 className="font-semibold text-ink-strong">Brak sponsorów</h2>
                        <p className="mt-2 text-sm text-ink-muted">
                            Dodaj pierwszy wpis, aby pojawił się w stopce strony.
                        </p>
                    </div>
                ) : (
                    <section className="grid gap-5 md:grid-cols-2">
                        {visibleSponsors.map((sponsor) => (
                            <article
                                key={sponsor.id}
                                className="admin-record-card flex min-h-52 flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm"
                            >
                                <div className="admin-record-card-header grid items-start gap-3">
                                    <div className="flex min-w-0 items-start gap-4">
                                        <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-muted text-xl font-bold text-ink-subtle">
                                            {sponsor.logoLightUrl ||
                                            sponsor.logoDarkUrl ||
                                            sponsor.logoUrl ? (
                                                <SponsorLogo sponsor={sponsor} />
                                            ) : (
                                                <span>{sponsor.name.charAt(0).toUpperCase()}</span>
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <h2 className="text-lg font-semibold text-ink-heading">
                                                {sponsor.name}
                                            </h2>
                                            <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-brand-text">
                                                {
                                                    sponsorTypeOptions.find(
                                                        (option) => option.value === sponsor.type
                                                    )?.label
                                                }
                                            </p>

                                            {sponsor.websiteUrl && (
                                                <a
                                                    href={sponsor.websiteUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-sm font-medium text-brand-text hover:underline"
                                                >
                                                    <span className="truncate">
                                                        {sponsor.websiteUrl}
                                                    </span>
                                                    <FaExternalLinkAlt className="shrink-0 text-xs" />
                                                </a>
                                            )}
                                        </div>
                                    </div>

                                    <div className="admin-record-card-meta flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                        <span
                                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${sponsor.isVisible ? "bg-brand-soft text-brand-text" : "bg-surface-muted text-ink-secondary"}`}
                                        >
                                            {sponsor.isVisible ? "Widoczny" : "Ukryty"}
                                        </span>
                                        <RecordDates
                                            createdAt={sponsor.createdAt}
                                            updatedAt={sponsor.updatedAt}
                                        />
                                    </div>
                                </div>
                                <p className="mt-4 flex-1 text-sm leading-6 text-ink-secondary">
                                    {sponsor.description || "Brak opisu."}
                                </p>
                                <div className="mt-5 flex flex-wrap gap-2 border-t border-line-subtle pt-4">
                                    <Button
                                        text={
                                            <>
                                                <FaEdit />
                                                <span className="ml-2">Edytuj</span>
                                            </>
                                        }
                                        onClick={() => openEdit(sponsor)}
                                        className="px-3"
                                    />
                                    <Button
                                        variant="danger"
                                        text={
                                            <>
                                                <FaTrash />
                                                <span className="ml-2">Usuń</span>
                                            </>
                                        }
                                        onClick={() => void remove(sponsor)}
                                        disabled={pendingId === sponsor.id}
                                        className="px-3"
                                    />
                                </div>
                            </article>
                        ))}
                    </section>
                )}
            </main>
            <Modal
                isOpen={modal !== null && !showImagePicker}
                onClose={closeModal}
                title={modal === "create" ? "Dodaj sponsora" : "Edytuj sponsora"}
                maxWidth="lg"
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
                    {feedback?.tone === "error" && (
                        <p role="alert" className="app-status-danger rounded-xl border p-3 text-sm">
                            {feedback.message}
                        </p>
                    )}
                    <div>
                        <p id="sponsor-type-label" className="mb-1.5 text-sm font-medium text-ink">
                            Typ sponsora <span className="text-danger">*</span>
                        </p>
                        <SelectListbox
                            required
                            fieldName="Type"
                            value={form.type}
                            options={sponsorTypeOptions}
                            onChange={(type) => setForm((value) => ({ ...value, type }))}
                            ariaLabelledBy="sponsor-type-label"
                        />
                    </div>
                    <label className="block text-sm font-medium text-ink">
                        Nazwa <span className="text-danger">*</span>
                        <input
                            data-field="Name"
                            data-validation="entity-name"
                            value={form.name}
                            maxLength={NAME_MAX_LENGTH}
                            onChange={(event) =>
                                setForm((value) => ({ ...value, name: event.target.value }))
                            }
                            className={inputClass}
                            required
                        />
                    </label>
                    <label className="block text-sm font-medium text-ink">
                        Adres strony (opcjonalnie)
                        <input
                            data-validation="http-url"
                            data-field="WebsiteUrl"
                            type="url"
                            value={form.websiteUrl}
                            onChange={(event) =>
                                setForm((value) => ({ ...value, websiteUrl: event.target.value }))
                            }
                            className={inputClass}
                            placeholder="https://…"
                        />
                    </label>
                    <p className="text-xs text-ink-muted">
                        Możesz dodać logo dla każdego motywu. Jeśli podasz tylko jedno, będzie
                        używane w obu. Bez logo wyświetlimy nazwę.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {(["logoLightUrl", "logoDarkUrl"] as const).map((field) => (
                            <div
                                key={field}
                                className="space-y-3 rounded-xl border border-line p-3"
                            >
                                <label className="block text-sm font-medium text-ink">
                                    {field === "logoLightUrl"
                                        ? "Logo — jasny motyw"
                                        : "Logo — ciemny motyw"}
                                    <input
                                        type="text"
                                        inputMode="url"
                                        data-validation="asset-url"
                                        value={form[field]}
                                        onChange={(event) =>
                                            setForm((value) => ({
                                                ...value,
                                                [field]: event.target.value,
                                            }))
                                        }
                                        className={inputClass}
                                        placeholder="https://…"
                                    />
                                </label>
                                <Button
                                    variant="secondary"
                                    text="Wybierz z biblioteki"
                                    onClick={() => setShowImagePicker(field)}
                                    disabled={saving}
                                />
                                {form[field] && isValidAssetUrl(form[field]) && (
                                    <div
                                        className={`grid h-28 place-items-center rounded-lg border border-line p-3 ${field === "logoLightUrl" ? "bg-white" : "bg-neutral-900"}`}
                                    >
                                        <img
                                            src={resolveApiAssetUrl(form[field])}
                                            alt={
                                                field === "logoLightUrl"
                                                    ? "Podgląd logo — jasny motyw"
                                                    : "Podgląd logo — ciemny motyw"
                                            }
                                            className="max-h-20 max-w-full object-contain"
                                        />
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                    <label className="block text-sm font-medium text-ink">
                        Opis <span className="text-danger">*</span>
                        <textarea
                            required
                            data-field="Description"
                            value={form.description}
                            onChange={(event) =>
                                setForm((value) => ({ ...value, description: event.target.value }))
                            }
                            className={`${inputClass} min-h-24 resize-y`}
                        />
                    </label>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-canvas p-4">
                        <input
                            type="checkbox"
                            checked={form.isVisible}
                            onChange={(event) =>
                                setForm((value) => ({
                                    ...value,
                                    isVisible: event.target.checked,
                                }))
                            }
                            className="mt-0.5"
                        />
                        <span>
                            <span className="block text-sm font-medium text-ink">
                                Widoczny na stronie publicznej
                            </span>
                            <span className="mt-1 block text-xs leading-5 text-ink-muted">
                                Wyłącz, aby ukryć sponsora bez usuwania jego danych.
                            </span>
                        </span>
                    </label>
                </form>
            </Modal>
            <Modal
                isOpen={showImagePicker !== null}
                onClose={() => setShowImagePicker(null)}
                title="Wybierz logo z biblioteki"
                maxWidth="xl"
            >
                <ImagePicker
                    navigate={navigate}
                    onSelect={(image) => {
                        const logoUrl = image.filePath;
                        if (showImagePicker)
                            setForm((value) => ({ ...value, [showImagePicker]: logoUrl }));
                        setShowImagePicker(null);
                    }}
                />
            </Modal>
        </>
    );
};

export default EditSponsorInfo;
