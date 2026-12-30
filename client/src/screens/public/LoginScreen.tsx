import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import Button from "../../components/Button";
import LanguageToggle from "../../components/LanguageToggle";
import ThemeToggle from "../../components/ThemeToggle";
import { useLoading } from "../../contexts/LoadingContext";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import type { SessionUser } from "../../types/models";
import { apiEndpoints } from "../../utils/apiEndpoints";
import { apiRequestResult } from "../../utils/apiFetcher";
import {
    clearStoredSession,
    getAuthenticatedHomePath,
    rolesToFlags,
    storeSession,
} from "../../utils/authService";
import { useLanguage } from "../../utils/languageService";

const LOGIN_ENDPOINT = apiEndpoints.sessions;
const REGISTER_ENDPOINT = apiEndpoints.users;
const fieldClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:cursor-not-allowed disabled:bg-surface-muted";

type RegistrationRole = "TEAM_CAPTAIN" | "TEAM_GUARDIAN";
type Mode = "login" | "register" | "registration-sent";

const LoginScreen = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { startLoading, stopLoading } = useLoading();
    const [mode, setMode] = useState<Mode>("login");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [registerEmail, setRegisterEmail] = useState("");
    const [registrationRole, setRegistrationRole] = useState<RegistrationRole>("TEAM_CAPTAIN");
    const notifyError = useFeedbackNotifier<string>("error");
    const headingRef = useRef<HTMLHeadingElement>(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        const destination = getAuthenticatedHomePath();
        if (destination) navigate(destination, { replace: true });
    }, [navigate]);

    useEffect(() => {
        if (mode === "registration-sent") headingRef.current?.focus();
    }, [mode]);

    const switchMode = (nextMode: Mode) => {
        setMode(nextMode);
        notifyError("");
    };

    const login = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (submitting) return;
        notifyError("");
        setSubmitting(true);
        startLoading();
        try {
            const { data } = await apiRequestResult<SessionUser>(
                LOGIN_ENDPOINT,
                { email: email.trim(), password },
                "POST",
                undefined,
                validationScope
            );
            if (!data) {
                notifyError("Nie udało się zalogować. Sprawdź login i hasło.");
                return;
            }

            const destination = getAuthenticatedHomePath(rolesToFlags(data.roles));
            if (!destination) {
                await apiRequestResult<boolean>(LOGIN_ENDPOINT, null, "DELETE");
                clearStoredSession();
                notifyError("To konto nie ma uprawnień do zalogowania się w serwisie.");
                return;
            }

            storeSession(data);
            navigate(destination, { replace: true });
        } finally {
            setSubmitting(false);
            stopLoading();
        }
    };

    const createAccount = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        if (submitting) return;
        const normalizedEmail = registerEmail.trim().toLowerCase();
        notifyError("");
        if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
            notifyError("Podaj prawidłowy adres e-mail.");
            return;
        }
        setSubmitting(true);
        startLoading();
        try {
            const { status, error: registrationError } = await apiRequestResult<null>(
                REGISTER_ENDPOINT,
                {
                    email: normalizedEmail,
                    userRoles: [registrationRole],
                },
                "POST",
                navigate,
                validationScope
            );
            if (status !== 201) {
                notifyError(
                    registrationError?.code === "KOALA_ACTIVE_EDITION_NOT_FOUND"
                        ? "Rejestracja jest obecnie niedostępna — nie trwa żadna aktywna edycja konkursu. Spróbuj ponownie po rozpoczęciu kolejnej edycji."
                        : registrationError?.code === "KOALA_USER_ALREADY_EXISTS"
                          ? "Konto z tym adresem e-mail już istnieje. Zaloguj się na swoje konto."
                          : "Nie udało się wysłać wiadomości rejestracyjnej. Spróbuj ponownie później."
                );
                return;
            }

            setEmail(normalizedEmail);
            setPassword("");
            setRegisterEmail("");
            setRegistrationRole("TEAM_CAPTAIN");
            setMode("registration-sent");
        } finally {
            setSubmitting(false);
            stopLoading();
        }
    };

    return (
        <div className="flex min-h-screen flex-col bg-canvas">
            <div className="flex justify-end gap-3 px-4 pt-3 sm:px-6">
                <ThemeToggle translateLabels />
                <LanguageToggle />
            </div>
            <main className="grid flex-1 place-items-center px-4 py-10 sm:px-6">
                <section className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
                    <h1
                        ref={headingRef}
                        tabIndex={-1}
                        className="mt-2 text-2xl font-bold text-ink-heading"
                    >
                        {mode === "registration-sent"
                            ? t("Sprawdź pocztę")
                            : mode === "register"
                              ? t("Utwórz konto")
                              : t("Zaloguj się")}
                    </h1>
                    <p className="mt-2 text-sm text-ink-muted">
                        {mode === "registration-sent"
                            ? t(
                                  "Aby dokończyć rejestrację, otwórz link otrzymany w wiadomości e-mail."
                              )
                            : mode === "register"
                              ? t(
                                    "Rejestracja jest dostępna dla kapitanów i opiekunów drużyn podczas aktywnej edycji konkursu."
                                )
                              : t("Użyj loginu lub adresu e-mail przypisanego do konta.")}
                    </p>

                    {mode === "registration-sent" ? (
                        <div className="mt-6 space-y-4">
                            <p
                                role="status"
                                className="app-status-success rounded-xl border p-4 text-sm"
                            >
                                {t("Wysłaliśmy link rejestracyjny na adres:")}
                                <strong className="mt-1 block [overflow-wrap:anywhere]">
                                    {email}
                                </strong>
                            </p>
                            <p className="text-sm text-ink-secondary">
                                Jeśli wiadomość nie dotarła, sprawdź folder spam lub poczekaj kilka
                                minut. Zalogowanie będzie możliwe po dokończeniu rejestracji.
                            </p>
                            <Button
                                text={t("Wróć do logowania")}
                                onClick={() => switchMode("login")}
                                className="w-full"
                            />
                        </div>
                    ) : mode === "login" ? (
                        <form onSubmit={login} className="mt-6 space-y-4">
                            <label className="block text-sm font-medium text-ink">
                                {t("Login lub e-mail")}
                                <input
                                    data-field="Email"
                                    maxLength={320}
                                    className={fieldClass}
                                    type="text"
                                    autoComplete="username"
                                    value={email}
                                    disabled={submitting}
                                    onChange={(event) => setEmail(event.target.value)}
                                    required
                                />
                            </label>
                            <label className="block text-sm font-medium text-ink">
                                {t("Hasło")}
                                <input
                                    data-field="Password"
                                    maxLength={50}
                                    className={fieldClass}
                                    type="password"
                                    autoComplete="current-password"
                                    value={password}
                                    disabled={submitting}
                                    onChange={(event) => setPassword(event.target.value)}
                                    required
                                />
                            </label>
                            <Button
                                text={submitting ? t("Logowanie…") : t("Zaloguj")}
                                type="submit"
                                disabled={submitting}
                                className="w-full"
                            />
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => navigate("/reset-password")}
                                className="w-full rounded-lg px-3 py-2 text-sm font-medium text-ink-secondary hover:bg-surface-muted disabled:opacity-50"
                            >
                                {t("Nie pamiętasz hasła?")}
                            </button>
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => switchMode("register")}
                                className="w-full rounded-lg px-3 py-2 text-sm font-medium text-brand-text hover:bg-brand-soft disabled:opacity-50"
                            >
                                {t("Nie masz konta? Zarejestruj się")}
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={createAccount} className="mt-6 space-y-4">
                            <label className="block text-sm font-medium text-ink">
                                {t("E-mail")}
                                <input
                                    data-field="Email"
                                    maxLength={320}
                                    className={fieldClass}
                                    type="email"
                                    autoComplete="email"
                                    value={registerEmail}
                                    disabled={submitting}
                                    onChange={(event) => setRegisterEmail(event.target.value)}
                                    required
                                />
                            </label>
                            <fieldset>
                                <legend className="text-sm font-medium text-ink">
                                    {t("Rodzaj konta")}
                                </legend>
                                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                    {(["TEAM_CAPTAIN", "TEAM_GUARDIAN"] as RegistrationRole[]).map(
                                        (role) => (
                                            <label
                                                key={role}
                                                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm transition focus-within:ring-2 focus-within:ring-brand-focus ${
                                                    registrationRole === role
                                                        ? "border-brand-focus bg-brand-soft font-medium text-brand-text-strong"
                                                        : "border-line text-ink hover:border-brand-border-strong hover:bg-brand-soft"
                                                }`}
                                            >
                                                <input
                                                    type="radio"
                                                    name="registration-role"
                                                    value={role}
                                                    checked={registrationRole === role}
                                                    disabled={submitting}
                                                    onChange={() => setRegistrationRole(role)}
                                                />
                                                {t(role === "TEAM_CAPTAIN" ? "Kapitan" : "Opiekun")}
                                            </label>
                                        )
                                    )}
                                </div>
                            </fieldset>
                            <Button
                                text={submitting ? t("Tworzenie konta…") : t("Zarejestruj")}
                                type="submit"
                                disabled={submitting}
                                className="w-full"
                            />
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => switchMode("login")}
                                className="w-full rounded-lg px-3 py-2 text-sm font-medium text-ink-secondary hover:bg-surface-muted disabled:opacity-50"
                            >
                                {t("Wróć do logowania")}
                            </button>
                        </form>
                    )}
                </section>
            </main>
        </div>
    );
};

export default LoginScreen;
