import { useState, type FormEvent } from "react";
import { FaPlus } from "react-icons/fa";
import { useNavigate, useSearchParams } from "react-router-dom";
import Button from "../../components/Button";
import LanguageToggle from "../../components/LanguageToggle";
import ThemeToggle from "../../components/ThemeToggle";
import { useLoading } from "../../contexts/LoadingContext";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import { apiEndpoints } from "../../utils/apiEndpoints";
import { apiRequestResult } from "../../utils/apiFetcher";
import { useLanguage } from "../../utils/languageService";
import {
    containsEmoji,
    EMOJI_NAME_ERROR,
    isValidPersonName,
    NAME_MAX_LENGTH,
} from "../../utils/textValidation";

const inputClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:bg-surface-muted";

const isStrongPassword = (password: string) =>
    password.length >= 8 &&
    password.length <= 50 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[\W_]/.test(password);

type AgeDeclaration = "AT_LEAST_13" | "AT_LEAST_18" | null;

const CompleteRegistrationScreen = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { startLoading, stopLoading } = useLoading();
    const token = searchParams.get("token")?.trim() ?? "";
    const [nameFirst, setNameFirst] = useState("");
    const [nameLast, setNameLast] = useState("");
    const [password, setPassword] = useState("");
    const [passwordConfirmation, setPasswordConfirmation] = useState("");
    const [ageDeclaration, setAgeDeclaration] = useState<AgeDeclaration>(null);
    const [acceptedRodo, setAcceptedRodo] = useState(false);
    const [acceptedRules, setAcceptedRules] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const notifyError = useFeedbackNotifier<string>("error");
    const [onboardingOpen, setOnboardingOpen] = useState(true);
    const [onboardingStep, setOnboardingStep] = useState(0);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (!token || submitting) return;
        notifyError("");
        if (containsEmoji(nameFirst) || containsEmoji(nameLast)) {
            notifyError(EMOJI_NAME_ERROR);
            return;
        }
        if (!isValidPersonName(nameFirst.trim()) || !isValidPersonName(nameLast.trim())) {
            notifyError(
                "Imię i nazwisko mogą zawierać tylko litery, spacje, łączniki i apostrofy."
            );
            return;
        }
        if (!isStrongPassword(password)) {
            notifyError(
                "Hasło musi mieć co najmniej 8 znaków oraz zawierać małą i wielką literę, cyfrę i znak specjalny."
            );
            return;
        }
        if (password !== passwordConfirmation) {
            notifyError("Podane hasła muszą być identyczne.");
            return;
        }
        if (!acceptedRodo || !acceptedRules) {
            notifyError("Zaakceptuj regulamin oraz zgodę na przetwarzanie danych.");
            return;
        }
        if (!ageDeclaration) {
            notifyError("Wybierz przedział wiekowy wymagany do utworzenia konta.");
            return;
        }

        setSubmitting(true);
        startLoading();
        const { status, error } = await apiRequestResult<null>(
            `${apiEndpoints.links}/register/${encodeURIComponent(token)}`,
            {
                nameFirst: nameFirst.trim(),
                nameLast: nameLast.trim(),
                password,
                acceptedRodo,
                acceptedRules,
                declaredAtLeast13: ageDeclaration === "AT_LEAST_13",
                declaredAtLeast18: ageDeclaration === "AT_LEAST_18",
            },
            "POST",
            navigate,
            validationScope
        );
        stopLoading();
        setSubmitting(false);
        if (status === 200) {
            navigate("/login", { replace: true });
            return;
        }
        notifyError(
            error?.validationErrors?.length
                ? error.message
                : status === 404
                  ? "Link rejestracyjny jest nieprawidłowy lub wygasł."
                  : "Nie udało się dokończyć rejestracji. Spróbuj ponownie."
        );
    };

    return (
        <div className="flex min-h-screen flex-col bg-canvas">
            <div className="flex justify-end gap-3 px-4 pt-3 sm:px-6">
                <ThemeToggle translateLabels />
                <LanguageToggle />
            </div>
            <main className="grid flex-1 place-items-center px-4 py-10 sm:px-6">
                <section className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        {t("Rejestracja")}
                    </p>
                    <h1 className="mt-2 text-2xl font-bold text-ink-heading">
                        {t("Dokończ tworzenie konta")}
                    </h1>
                    {token && onboardingOpen && (
                        <div
                            className="fixed inset-0 z-50 flex items-center justify-center bg-backdrop/60 px-4 py-6"
                            role="presentation"
                        >
                            <section
                                role="dialog"
                                aria-modal="true"
                                aria-labelledby="onboarding-title"
                                aria-describedby="onboarding-description"
                                className="max-h-[calc(100dvh-3rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-6 text-ink sm:p-8"
                            >
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                                        {t("Zanim zaczniesz")}
                                    </p>

                                    <button
                                        type="button"
                                        onClick={() => setOnboardingOpen(false)}
                                        className="rounded-lg px-3 py-1 text-xl text-ink-muted hover:bg-surface-muted hover:text-ink-heading"
                                        aria-label={t("Zamknij wprowadzenie")}
                                    >
                                        ×
                                    </button>
                                </div>

                                <div className="mt-5 flex gap-2" aria-label={t("Postęp")}>
                                    {[0, 1].map((step) => (
                                        <div
                                            key={step}
                                            className={`h-1.5 flex-1 rounded-full ${
                                                onboardingStep >= step
                                                    ? "bg-brand"
                                                    : "bg-line-strong"
                                            }`}
                                        />
                                    ))}
                                </div>

                                {onboardingStep === 0 ? (
                                    <>
                                        <h2
                                            id="onboarding-title"
                                            className="mt-4 text-xl font-bold text-ink-heading"
                                        >
                                            {t("Poznaj zasady konkursu")}
                                        </h2>

                                        <p
                                            id="onboarding-description"
                                            className="mt-3 text-sm leading-6 text-ink-secondary"
                                        >
                                            Przed utworzeniem konta zapoznaj się z regulaminem
                                            konkursu. Znajdziesz w nim zasady udziału, warunki
                                            uczestnictwa oraz informacje o obowiązkach uczestników.
                                        </p>

                                        <a
                                            href="/rules"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="mt-4 inline-flex font-medium text-brand-text underline underline-offset-4 hover:text-brand-text-strong"
                                        >
                                            {t("Przeczytaj regulamin konkursu")}
                                        </a>

                                        <div className="mt-5 rounded-xl bg-surface-muted p-4 text-sm leading-6 text-ink-secondary">
                                            W formularzu samodzielnie zaznaczysz pole potwierdzające
                                            akceptację regulaminu. Zapoznaj się z jego treścią przed
                                            podjęciem decyzji.
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <h2
                                            id="onboarding-title"
                                            className="mt-4 text-xl font-bold text-ink-heading"
                                        >
                                            {t("Twoje dane i prywatność")}
                                        </h2>

                                        <p
                                            id="onboarding-description"
                                            className="mt-3 text-sm leading-6 text-ink-secondary"
                                        >
                                            Podczas rejestracji podajesz imię, nazwisko, adres
                                            e-mail i hasło. Dane osobowe są przetwarzane zgodnie z
                                            zasadami RODO.
                                        </p>
                                        <div className="mt-5 rounded-xl border border-brand-border bg-brand-soft p-4 text-sm leading-6 text-ink">
                                            <p className="font-semibold text-ink-heading">
                                                {t("Co warto wiedzieć?")}
                                            </p>
                                            <ul className="mt-2 list-disc space-y-1 pl-5">
                                                <li>
                                                    Administratorem Twoich danych jest Politechnika
                                                    Poznańska z siedzibą przy pl. Marii
                                                    Skłodowskiej-Curie 5, 60-965 Poznań.
                                                </li>
                                                <li>
                                                    Twoje dane będą przetwarzane na potrzeby
                                                    konkursu KOALA.
                                                </li>
                                                <li>
                                                    Poznaj swoje prawa dotyczące danych osobowych.
                                                    <a
                                                        href="/rules"
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="mt-4 inline-flex font-medium text-brand-text underline underline-offset-4 hover:text-brand-text-strong"
                                                    >
                                                        Przeczytaj politykę prywatności - punkt 5,
                                                        sekcji V regulaminu.
                                                    </a>
                                                </li>
                                            </ul>
                                        </div>

                                        <p className="mt-4 text-xs leading-5 text-ink-muted">
                                            Przejście dalej nie oznacza automatycznej zgody. Decyzję
                                            podejmiesz samodzielnie w formularzu rejestracji.
                                        </p>
                                    </>
                                )}

                                <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
                                    {onboardingStep === 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setOnboardingOpen(false)}
                                            className="rounded-xl px-4 py-2.5 text-sm font-medium text-ink-secondary hover:bg-surface-muted"
                                        >
                                            Przejdź do formularza rejestracji
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setOnboardingStep(0)}
                                            className="rounded-xl px-4 py-2.5 text-sm font-medium text-ink-secondary hover:bg-surface-muted"
                                        >
                                            Wstecz
                                        </button>
                                    )}

                                    {onboardingStep === 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setOnboardingStep(1)}
                                            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-ink-inverse transition hover:bg-brand-hover"
                                        >
                                            Dalej
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setOnboardingOpen(false)}
                                            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-ink-inverse transition hover:bg-brand-hover"
                                        >
                                            Przejdź do formularza
                                        </button>
                                    )}
                                </div>
                            </section>
                        </div>
                    )}
                    {!token ? (
                        <p
                            role="alert"
                            className="mt-5 rounded-xl border p-3 text-sm app-status-danger"
                        >
                            W adresie brakuje tokenu rejestracyjnego.
                        </p>
                    ) : (
                        <form onSubmit={submit} className="mt-6 space-y-4">
                            <label className="block text-sm font-medium text-ink">
                                Imię
                                <input
                                    data-field="NameFirst"
                                    data-validation="person-name"
                                    maxLength={NAME_MAX_LENGTH}
                                    className={inputClass}
                                    value={nameFirst}
                                    onChange={(event) => setNameFirst(event.target.value)}
                                    disabled={submitting}
                                    required
                                />
                            </label>
                            <label className="block text-sm font-medium text-ink">
                                Nazwisko
                                <input
                                    data-field="NameLast"
                                    data-validation="person-name"
                                    maxLength={NAME_MAX_LENGTH}
                                    className={inputClass}
                                    value={nameLast}
                                    onChange={(event) => setNameLast(event.target.value)}
                                    disabled={submitting}
                                    required
                                />
                            </label>
                            <label className="block text-sm font-medium text-ink">
                                Hasło
                                <input
                                    data-field="Password"
                                    data-validation="password"
                                    maxLength={50}
                                    className={inputClass}
                                    type="password"
                                    autoComplete="new-password"
                                    aria-describedby="registration-password-help"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    disabled={submitting}
                                    required
                                />
                                <span
                                    id="registration-password-help"
                                    className="mt-2 block text-xs font-normal text-ink-secondary"
                                >
                                    Co najmniej 8 znaków, mała i wielka litera, cyfra oraz znak
                                    specjalny.
                                </span>
                            </label>
                            <label className="block text-sm font-medium text-ink">
                                Powtórz hasło
                                <input
                                    data-field="PasswordConfirmation"
                                    data-match-field="Password"
                                    maxLength={50}
                                    className={inputClass}
                                    type="password"
                                    autoComplete="new-password"
                                    value={passwordConfirmation}
                                    onChange={(event) =>
                                        setPasswordConfirmation(event.target.value)
                                    }
                                    disabled={submitting}
                                    required
                                />
                            </label>
                            <fieldset aria-describedby="registration-age-help">
                                <legend className="text-sm font-medium text-ink">
                                    Potwierdzenie wieku
                                </legend>
                                <p
                                    id="registration-age-help"
                                    className="mt-1 text-sm text-ink-secondary"
                                >
                                    Wybierz jeden przedział wiekowy.
                                </p>
                                <div className="mt-2 grid gap-2">
                                    <label className="flex items-start gap-3 rounded-xl border border-line px-3 py-3 text-sm text-ink">
                                        <input
                                            className="mt-1"
                                            type="radio"
                                            name="age-declaration"
                                            checked={ageDeclaration === "AT_LEAST_13"}
                                            onChange={() => setAgeDeclaration("AT_LEAST_13")}
                                            disabled={submitting}
                                            required
                                        />
                                        Mam od 13 do 17 lat.
                                    </label>
                                    <label className="flex items-start gap-3 rounded-xl border border-line px-3 py-3 text-sm text-ink">
                                        <input
                                            className="mt-1"
                                            type="radio"
                                            name="age-declaration"
                                            checked={ageDeclaration === "AT_LEAST_18"}
                                            onChange={() => setAgeDeclaration("AT_LEAST_18")}
                                            disabled={submitting}
                                            required
                                        />
                                        Mam co najmniej 18 lat.
                                    </label>
                                </div>
                            </fieldset>
                            <label className="flex items-start gap-3 text-sm text-ink">
                                <input
                                    data-field="AcceptedRules"
                                    data-validation-label="Akceptacja regulaminu"
                                    className="mt-1"
                                    type="checkbox"
                                    checked={acceptedRules}
                                    required
                                    onChange={(event) => setAcceptedRules(event.target.checked)}
                                    disabled={submitting}
                                />
                                <span>
                                    Akceptuję{" "}
                                    <a
                                        href="/rules"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-medium text-brand-text underline underline-offset-4 hover:text-brand-text-strong"
                                    >
                                        regulamin konkursu
                                    </a>
                                    .<span aria-hidden="true"> *</span>
                                </span>
                            </label>
                            <label className="flex items-start gap-3 text-sm text-ink">
                                <input
                                    data-field="AcceptedRodo"
                                    data-validation-label="Zgoda na przetwarzanie danych"
                                    className="mt-1"
                                    type="checkbox"
                                    checked={acceptedRodo}
                                    required
                                    onChange={(event) => setAcceptedRodo(event.target.checked)}
                                    disabled={submitting}
                                />
                                <span>
                                    Wyrażam zgodę na przetwarzanie danych osobowych.
                                    <span aria-hidden="true"> *</span>
                                </span>
                            </label>
                            <p className="text-xs text-ink-secondary">
                                Zgody oznaczone * są wymagane.
                            </p>
                            <Button
                                type="submit"
                                text={submitting ? "Zapisywanie…" : "Utwórz konto"}
                                icon={<FaPlus />}
                                disabled={submitting}
                                className="w-full"
                            />
                        </form>
                    )}
                </section>
            </main>
        </div>
    );
};

export default CompleteRegistrationScreen;
