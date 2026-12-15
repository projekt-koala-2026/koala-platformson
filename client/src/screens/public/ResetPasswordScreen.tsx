import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Button from "../../components/Button";
import PublicFooter from "../../components/PublicFooter";
import PublicHeader from "../../components/PublicHeader";
import { useFeedbackNotifier } from "../../hooks/useFeedbackState";
import { apiEndpoints } from "../../utils/apiEndpoints";
import { apiRequestResult } from "../../utils/apiFetcher";
import { clearStoredSession, getLoginPath } from "../../utils/authService";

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
    const navigate = useNavigate();
    const notifySuccess = useFeedbackNotifier<string>("success");
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token")?.trim() ?? "";
    const accountArea = searchParams.get("area");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const notifyError = useFeedbackNotifier<string>("error");
    const [success, setSuccess] = useState("");
    const loginPath =
        accountArea === "organization"
            ? "/admin/login"
            : accountArea === "team"
              ? "/login"
              : getLoginPath();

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
            <PublicHeader navigate={navigate} />
            <main className="grid flex-1 place-items-center px-4 py-10 sm:px-6">
                <section className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
                    <p className="text-sm font-semibold uppercase tracking-wide text-brand-text">
                        Bezpieczeństwo konta
                    </p>
                    <h1 className="mt-2 text-2xl font-bold text-ink-heading">
                        {token ? "Ustaw nowe hasło" : "Zresetuj hasło"}
                    </h1>
                    <p className="mt-2 text-sm text-ink-muted">
                        {token
                            ? "Wprowadź nowe hasło dla konta."
                            : "Podaj adres e-mail, a wyślemy link do ustawienia nowego hasła."}
                    </p>

                    {success && <p className="mt-5 text-sm text-ink-secondary">{success}</p>}
                    {!success && (
                        <form onSubmit={submit} className="mt-6 space-y-4">
                            {token ? (
                                <>
                                    <label className="block text-sm font-medium text-ink">
                                        Nowe hasło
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
                                        Powtórz nowe hasło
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
                                    E-mail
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
                                        ? "Wysyłanie…"
                                        : token
                                          ? "Zapisz nowe hasło"
                                          : "Wyślij link"
                                }
                                disabled={submitting}
                                className="w-full"
                            />
                        </form>
                    )}
                    <button
                        type="button"
                        onClick={() => navigate(loginPath)}
                        className="mt-4 w-full rounded-lg px-3 py-2 text-sm font-medium text-ink-secondary hover:bg-surface-muted"
                    >
                        Wróć do logowania
                    </button>
                </section>
            </main>
            <PublicFooter />
        </div>
    );
};

export default ResetPasswordScreen;
