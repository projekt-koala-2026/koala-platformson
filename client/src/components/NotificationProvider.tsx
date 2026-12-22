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
import FormValidationFeedback from "./FormValidationFeedback";

interface Notification extends NotificationMessage {
    id: number;
}
const FADE_DURATION = 150;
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
    const [closing, setClosing] = useState(false);
    const startClosing = useCallback(() => setClosing(true), []);
    const duration = item.tone === "error" ? 10000 : 5000;
    const remaining = useRef(duration);
    const progress = useRef<HTMLDivElement | null>(null);
    const previousFocus = useRef<HTMLElement | null>(null);
    const close = () => {
        startClosing();
        if (previousFocus.current?.isConnected)
            previousFocus.current.focus({ preventScroll: true });
    };
    useEffect(() => {
        if (!closing) return;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const timer = window.setTimeout(() => dismiss(item.id), reducedMotion ? 0 : FADE_DURATION);
        return () => window.clearTimeout(timer);
    }, [closing, dismiss, item.id]);
    useEffect(() => {
        const visibility = () => setHidden(document.hidden);
        document.addEventListener("visibilitychange", visibility);
        return () => document.removeEventListener("visibilitychange", visibility);
    }, []);
    useEffect(() => {
        if (hovered || focused || hidden || closing) return;
        const started = Date.now();
        const indicator = progress.current;
        // The animation and dismissal use the same remaining time; no render loop is needed.
        const animation = indicator?.animate?.(
            [{ transform: `scaleX(${remaining.current / duration})` }, { transform: "scaleX(0)" }],
            { duration: remaining.current, easing: "linear", fill: "forwards" }
        );
        const timer = window.setTimeout(startClosing, remaining.current);
        return () => {
            window.clearTimeout(timer);
            remaining.current = Math.max(0, remaining.current - (Date.now() - started));
            animation?.cancel();
            if (indicator) indicator.style.transform = `scaleX(${remaining.current / duration})`;
        };
    }, [startClosing, item.id, duration, hovered, focused, hidden, closing]);
    const { icon: Icon, color, title } = styles[item.tone];
    return (
        <div
            data-notification
            aria-hidden={closing || undefined}
            inert={closing}
            className={`${closing ? "notification-fade-out pointer-events-none" : "notification-fade-in pointer-events-auto"} rounded-2xl border border-line-strong bg-surface shadow-2xl`}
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
            <div className={`rounded-2xl border ${color}`}>
                <div className="flex items-start gap-3 p-4">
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
                <div
                    aria-hidden="true"
                    className="mx-4 mb-3 h-1 overflow-hidden rounded-full bg-surface/70"
                >
                    <div
                        ref={progress}
                        data-notification-progress
                        className="h-full w-full origin-left rounded-full bg-current"
                        style={{ transform: "scaleX(1)" }}
                    />
                </div>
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
            ...current
                .filter(
                    (previous) => previous.message !== item.message || previous.tone !== item.tone
                )
                .filter(
                    (previous) =>
                        item.source !== "form-validation" || previous.source !== item.source
                ),
        ]);
    }, []);
    return (
        <NotificationContext.Provider value={notify}>
            <FormValidationFeedback />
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
