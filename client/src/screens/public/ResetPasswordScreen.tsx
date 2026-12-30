import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Button from "../../components/Button";
import LanguageToggle from "../../components/LanguageToggle";
import ThemeToggle from "../../components/ThemeToggle";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import { apiEndpoints } from "../../utils/apiEndpoints";
import { apiRequestResult } from "../../utils/apiFetcher";
import { clearStoredSession } from "../../utils/authService";
import { useLanguage } from "../../utils/languageService";

const fieldClass =
    "mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading shadow-sm outline-none transition focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:bg-surface-muted";
const isStrongPassword = (password: string) =>
    password.length >= 8 &&
    password.length <= 50 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[\W_]/.test(password);

const ResetPasswordScreen = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const notifySuccess = useFeedbackNotifier<string>("success");
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token")?.trim() ?? "";
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const notifyError = useFeedbackNotifier<string>("error");
    const [success, setSuccess] = useState("");

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        const validationScope = event.currentTarget;

        event.preventDefault();
        notifyError("");
        setSuccess("");
        if (token) {
            if (!isStrongPassword(password)) {
                notifyError(
                    "Hasło musi mieć co najmniej 8 znaków oraz zawierać małą i wielką literę, cyfrę i znak specjalny."
                );
                return;
            }
            if (password !== confirmation) {
                notifyError("Powtórzone hasło nie jest zgodne z nowym hasłem.");
                return;
            }
        } else if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
            notifyError("Podaj prawidłowy adres e-mail.");
            return;
        }

        setSubmitting(true);
        const { status, error } = token
            ? await apiRequestResult<null>(
                  `${apiEndpoints.links}/reset-password/${encodeURIComponent(token)}`,
                  { password },
                  "POST",
                  navigate,
                  validationScope
              )
            : await apiRequestResult<null>(
                  `${apiEndpoints.links}/reset-password`,
                  { email: email.trim().toLowerCase() },
                  "POST",
                  navigate,
                  validationScope
              );
        const expectedStatus = token ? 200 : 201;
        if (status === expectedStatus) {
            notifySuccess(
                token
                    ? "Hasło zostało zmienione. Możesz się teraz zalogować."
                    : "Jeżeli konto istnieje, wiadomość z linkiem została wysłana."
            );
            if (token) clearStoredSession();
            setSuccess(
                token
                    ? "Hasło zostało zmienione. Możesz się teraz zalogować."
                    : "Jeżeli konto istnieje, wiadomość z linkiem została wysłana."
            );
            setEmail("");
            setPassword("");
            setConfirmation("");
        } else
            notifyError(
                error?.validationErrors?.length
                    ? error.message
                    : token
                      ? "Link jest nieprawidłowy lub wygasł."
                      : "Nie udało się wysłać wiadomości resetującej."
            );
        setSubmitting(false);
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
                        {t("Bezpieczeństwo konta")}
                    </p>
                    <h1 className="mt-2 text-2xl font-bold text-ink-heading">
                        {token ? t("Ustaw nowe hasło") : t("Zresetuj hasło")}
                    </h1>
                    <p className="mt-2 text-sm text-ink-muted">
                        {token
                            ? t("Wprowadź nowe hasło dla konta.")
                            : t("Podaj adres e-mail, a wyślemy link do ustawienia nowego hasła.")}
                    </p>

                    {success && <p className="mt-5 text-sm text-ink-secondary">{success}</p>}
                    {!success && (
                        <form onSubmit={submit} className="mt-6 space-y-4">
                            {token ? (
                                <>
                                    <label className="block text-sm font-medium text-ink">
                                        {t("Nowe hasło")}
                                        <input
                                            data-field="Password"
                                            data-validation="password"
                                            maxLength={50}
                                            className={fieldClass}
                                            type="password"
                                            autoComplete="new-password"
                                            value={password}
                                            disabled={submitting}
                                            onChange={(event) => setPassword(event.target.value)}
                                            required
                                        />
                                    </label>
                                    <label className="block text-sm font-medium text-ink">
                                        {t("Powtórz nowe hasło")}
                                        <input
                                            data-field="PasswordConfirmation"
                                            data-match-field="Password"
                                            maxLength={50}
                                            className={fieldClass}
                                            type="password"
                                            autoComplete="new-password"
                                            value={confirmation}
                                            disabled={submitting}
                                            onChange={(event) =>
                                                setConfirmation(event.target.value)
                                            }
                                            required
                                        />
                                    </label>
                                </>
                            ) : (
                                <label className="block text-sm font-medium text-ink">
                                    {t("E-mail")}
                                    <input
                                        data-field="Email"
                                        maxLength={320}
                                        className={fieldClass}
                                        type="email"
                                        autoComplete="email"
                                        value={email}
                                        disabled={submitting}
                                        onChange={(event) => setEmail(event.target.value)}
                                        required
                                    />
                                </label>
                            )}
                            <Button
                                type="submit"
                                text={
                                    submitting
                                        ? t("Wysyłanie…")
                                        : token
                                          ? t("Zapisz nowe hasło")
                                          : t("Wyślij link")
                                }
                                disabled={submitting}
                                className="w-full"
                            />
                        </form>
                    )}
                    <button
                        type="button"
                        onClick={() => navigate("/login")}
                        className="mt-4 w-full rounded-lg px-3 py-2 text-sm font-medium text-ink-secondary hover:bg-surface-muted"
                    >
                        {t("Wróć do logowania")}
                    </button>
                </section>
            </main>
        </div>
    );
};

export default ResetPasswordScreen;
