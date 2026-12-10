import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
    FaCheckCircle,
    FaExclamationCircle,
    FaExclamationTriangle,
    FaInfoCircle,
    FaTimes,
} from "react-icons/fa";
import { NotificationContext, type NotificationMessage } from "../contexts/NotificationContext";

interface Notification extends NotificationMessage {
    id: number;
}
const styles = {
    success: { icon: FaCheckCircle, color: "app-status-success", title: "Gotowe" },
    error: {
        icon: FaExclamationCircle,
        color: "app-status-danger",
        title: "Błąd",
    },
    warning: { icon: FaExclamationTriangle, color: "app-status-warning", title: "Uwaga" },
    info: {
        icon: FaInfoCircle,
        color: "border-brand-border bg-brand-soft text-brand-text-strong",
        title: "Informacja",
    },
};

function NotificationCard({
    item,
    dismiss,
}: {
    item: Notification;
    dismiss: (id: number) => void;
}) {
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [hidden, setHidden] = useState(document.hidden);
    const remaining = useRef(item.tone === "error" ? 10000 : 5000);
    const previousFocus = useRef<HTMLElement | null>(null);
    const close = () => {
        dismiss(item.id);
        if (previousFocus.current?.isConnected)
            previousFocus.current.focus({ preventScroll: true });
    };
    useEffect(() => {
        const visibility = () => setHidden(document.hidden);
        document.addEventListener("visibilitychange", visibility);
        return () => document.removeEventListener("visibilitychange", visibility);
    }, []);
    useEffect(() => {
        if (hovered || focused || hidden) return;
        const started = Date.now();
        const timer = window.setTimeout(() => dismiss(item.id), remaining.current);
        return () => {
            window.clearTimeout(timer);
            remaining.current -= Date.now() - started;
        };
    }, [dismiss, item.id, hovered, focused, hidden]);
    const { icon: Icon, color, title } = styles[item.tone];
    return (
        <div
            data-notification
            className="pointer-events-auto rounded-2xl border border-line-strong bg-surface shadow-2xl"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocusCapture={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                    previousFocus.current = event.relatedTarget as HTMLElement | null;
                setFocused(true);
            }}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.stopPropagation();
                    close();
                }
            }}
            onBlurCapture={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
            }}
        >
            <div className={`flex items-start gap-3 rounded-2xl border p-4 ${color}`}>
                <Icon aria-hidden="true" className="mt-0.5 shrink-0 text-lg" />
                <div
                    role={item.tone === "error" ? "alert" : "status"}
                    aria-atomic="true"
                    className="min-w-0 flex-1 text-sm leading-6 [overflow-wrap:anywhere]"
                >
                    <p className="font-semibold">{title}</p>
                    <p className="mt-1 whitespace-pre-line">{item.message}</p>
                </div>
                <button
                    type="button"
                    aria-label="Zamknij powiadomienie"
                    onClick={close}
                    className="-mr-1 -mt-1 shrink-0 rounded-lg p-2.5 hover:bg-surface/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus"
                >
                    <FaTimes aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}

export default function NotificationProvider({ children }: { children: ReactNode }) {
    const [items, setItems] = useState<Notification[]>([]);
    const nextId = useRef(0);
    const dismiss = useCallback(
        (id: number) => setItems((current) => current.filter((item) => item.id !== id)),
        []
    );
    const notify = useCallback((message: NotificationMessage) => {
        if (!message.message.trim()) {
            if (message.source)
                setItems((current) => current.filter((item) => item.source !== message.source));
            return;
        }
        const item = { ...message, id: ++nextId.current };
        setItems((current) => [
            item,
            ...current.filter(
                (previous) => previous.message !== item.message || previous.tone !== item.tone
            ),
        ]);
    }, []);
    return (
        <NotificationContext.Provider value={notify}>
            {children}
            {createPortal(
                <section
                    id="app-notifications"
                    aria-label="Powiadomienia"
                    className="pointer-events-none fixed inset-x-3 top-3 z-[100] flex max-h-[60dvh] flex-col gap-3 overflow-y-auto overscroll-contain p-1 sm:left-auto sm:right-5 sm:top-5 sm:w-96 sm:max-w-[calc(100vw-2.5rem)]"
                >
                    {items.map((item) => (
                        <NotificationCard key={item.id} item={item} dismiss={dismiss} />
                    ))}
                </section>,
                document.body
            )}
        </NotificationContext.Provider>
    );
}
