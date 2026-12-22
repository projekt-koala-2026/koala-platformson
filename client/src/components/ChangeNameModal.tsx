import { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useFeedbackNotifier, useFeedbackState } from "../hooks/useFeedbackState";
import type { User } from "../types/models";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiRequestResult } from "../utils/apiFetcher";
import { getStoredUserId } from "../utils/authService";
import {
    containsEmoji,
    EMOJI_NAME_ERROR,
    isValidPersonName,
    NAME_MAX_LENGTH,
} from "../utils/textValidation";
import Button from "./Button";
import Modal from "./Modal";

interface ChangeNameModalProps {
    isOpen: boolean;
    onClose: () => void;
    userId?: string;
    onSaved?: (user: User) => void;
}

const ChangeNameModal = ({ isOpen, onClose, userId, onSaved }: ChangeNameModalProps) => {
    const modalFormId = useId();

    const navigate = useNavigate();
    const notifySuccess = useFeedbackNotifier<string>("success");
    const [sending, setSending] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError, notifyError] = useFeedbackState<string>("", "error");
    const [nameFirst, setNameFirst] = useState("");
    const [nameLast, setNameLast] = useState("");
    const [version, setVersion] = useState<number | null>(null);
    const [accountEmail, setAccountEmail] = useState("");
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        const loadUser = async () => {
            setLoading(true);
            setError("");
            setVersion(null);
            const id = userId ?? getStoredUserId();
            if (!id) {
                setError("Sesja wygasła. Zaloguj się ponownie.");
                setLoading(false);
                return;
            }
            const result = await apiRequestResult<User>(
                `${apiEndpoints.users}/${id}`,
                null,
                "GET",
                navigate
            );
            if (cancelled) return;
            if (result.data) {
                setNameFirst(result.data.nameFirst ?? "");
                setNameLast(result.data.nameLast ?? "");
                setVersion(result.data.version);
                setAccountEmail(result.data.email);
            } else {
                setError("Nie udało się pobrać danych konta.");
            }
            setLoading(false);
        };
        void loadUser();
        return () => {
            cancelled = true;
        };
    }, [isOpen, navigate, setError, userId, revision]);

    const close = () => {
        if (sending) return;
        notifyError("");
        onClose();
    };

    const saveName = async () => {
        const id = userId ?? getStoredUserId();
        const first = nameFirst.trim();
        const last = nameLast.trim();
        if (containsEmoji(first) || containsEmoji(last)) {
            setError(EMOJI_NAME_ERROR);
            return;
        }
        if (!isValidPersonName(first) || !isValidPersonName(last)) {
            setError("Imię i nazwisko mogą zawierać tylko litery, spacje, łączniki i apostrofy.");
            return;
        }
        if (!id) {
            notifyError("Sesja wygasła. Zaloguj się ponownie.");
            return;
        }
        if (!first || !last) {
            notifyError("Podaj imię i nazwisko.");
            return;
        }
        if (version === null) {
            notifyError(
                "Nie udało się odczytać wersji danych konta. Zamknij i otwórz formularz ponownie."
            );
            return;
        }

        setSending(true);
        notifyError("");
        const result = await apiRequestResult<User>(
            `${apiEndpoints.users}/${id}/name`,
            { nameFirst: first, nameLast: last, version },
            "PUT",
            navigate,
            document.getElementById(modalFormId)
        );
        if (result.status !== null && result.status >= 200 && result.status < 300) {
            notifySuccess("Imię i nazwisko zostały zapisane.");
            if (result.data) onSaved?.(result.data);
            onClose();
        } else {
            if (result.status === 409) {
                setVersion(null);
                setError(
                    "Dane konta zmieniły się. Wczytaj aktualne dane i ponownie wprowadź zmianę."
                );
                setSending(false);
                return;
            }
            notifyError(
                (result.error?.validationErrors?.length ? result.error.message : undefined) ??
                    "Nie udało się zmienić imienia i nazwiska. Spróbuj ponownie."
            );
        }
        setSending(false);
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={close}
            title="Zmień imię i nazwisko"
            maxWidth="md"
            footer={
                <div className="flex flex-wrap items-center justify-end gap-3">
                    <Button variant="secondary" text="Anuluj" disabled={sending} onClick={close} />
                    <Button
                        text={sending ? "Zapisywanie…" : "Zapisz zmiany"}
                        type="submit"
                        form={modalFormId}
                        disabled={loading || sending || version === null}
                    />
                </div>
            }
        >
            <form
                id={modalFormId}
                className="space-y-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    void saveName();
                }}
            >
                {userId && accountEmail && (
                    <p className="break-words text-sm text-ink-secondary">Konto: {accountEmail}</p>
                )}
                {error && (
                    <p role="alert" className="rounded-xl border p-3 text-sm app-status-danger">
                        {error}
                        <Button
                            variant="secondary"
                            text="Wczytaj aktualne dane"
                            disabled={loading || sending}
                            onClick={() => setRevision((value) => value + 1)}
                        />
                    </p>
                )}
                <div className="space-y-4">
                    <label className="block space-y-1.5 text-sm font-medium text-ink">
                        <span>Imię</span>
                        <input
                            data-field="NameFirst"
                            data-validation="person-name"
                            maxLength={NAME_MAX_LENGTH}
                            type="text"
                            autoComplete="given-name"
                            value={nameFirst}
                            onChange={(event) => setNameFirst(event.target.value)}
                            disabled={loading || sending}
                            required
                            className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink outline-none focus:border-brand-focus focus:ring-2 focus:ring-brand-focus/20 disabled:opacity-60"
                        />
                    </label>
                    <label className="block space-y-1.5 text-sm font-medium text-ink">
                        <span>Nazwisko</span>
                        <input
                            data-field="NameLast"
                            data-validation="person-name"
                            maxLength={NAME_MAX_LENGTH}
                            type="text"
                            autoComplete="family-name"
                            value={nameLast}
                            onChange={(event) => setNameLast(event.target.value)}
                            disabled={loading || sending}
                            required
                            className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-ink outline-none focus:border-brand-focus focus:ring-2 focus:ring-brand-focus/20 disabled:opacity-60"
                        />
                    </label>
                </div>
            </form>
        </Modal>
    );
};

export default ChangeNameModal;
