import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { FaTimes } from "react-icons/fa";
import type { ModalProps } from "../types/ui";

const widths = { md: "max-w-md", lg: "max-w-2xl", xl: "max-w-5xl" };
const focusableSelector =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let scrollLocks = 0;
let originalOverflow = "";

const Modal = ({
    children,
    isOpen,
    onClose,
    title,
    maxWidth = "lg",
    footer,
    scrollBody = true,
}: ModalProps) => {
    const dialogRef = useRef<HTMLElement>(null);
    const closeRef = useRef(onClose);
    const titleId = useId();

    useEffect(() => {
        closeRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!isOpen) return;
        const previouslyFocused = document.activeElement as HTMLElement | null;
        const dialog = dialogRef.current;
        if (scrollLocks === 0) {
            originalOverflow = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }
        scrollLocks += 1;
        const isTopDialog = () => {
            const dialogs = document.querySelectorAll("[data-app-dialog]");
            return dialogs[dialogs.length - 1] === dialog;
        };
        const focusFrame = window.requestAnimationFrame(
            () => isTopDialog() && dialog?.focus({ preventScroll: true })
        );

        const onKeyDown = (event: KeyboardEvent) => {
            if (!isTopDialog() || event.defaultPrevented) return;
            if (event.key === "Escape") {
                event.preventDefault();
                closeRef.current();
                return;
            }
            if (event.key !== "Tab" || !dialogRef.current) return;
            const focusable = [
                ...Array.from(dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector)),
                ...document.querySelectorAll<HTMLElement>(
                    "#app-notifications button:not([disabled])"
                ),
            ];
            if (focusable.length === 0) {
                event.preventDefault();
                dialogRef.current.focus();
                return;
            }
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", onKeyDown);
        return () => {
            window.cancelAnimationFrame(focusFrame);
            document.removeEventListener("keydown", onKeyDown);
            scrollLocks -= 1;
            if (scrollLocks === 0) document.body.style.overflow = originalOverflow;
            if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-50 flex h-dvh items-center justify-center overflow-hidden bg-backdrop/45 p-3 backdrop-blur-sm sm:p-4">
            <section
                ref={dialogRef}
                role="dialog"
                data-app-dialog
                aria-modal="true"
                aria-owns="app-notifications"
                aria-labelledby={titleId}
                tabIndex={-1}
                className={`flex min-h-0 max-h-full w-full min-w-0 ${widths[maxWidth]} animate-[fadeIn_.18s_ease-out] flex-col overflow-hidden rounded-2xl border border-line-subtle bg-surface shadow-2xl outline-none`}
            >
                <header className="flex shrink-0 items-center justify-between gap-4 border-b border-line-subtle px-5 py-4 sm:px-6">
                    <h2
                        id={titleId}
                        className="min-w-0 break-words text-lg font-semibold text-ink-heading"
                    >
                        {title}
                    </h2>
                    <button
                        type="button"
                        aria-label="Zamknij"
                        onClick={onClose}
                        className="shrink-0 rounded-lg p-2 text-ink-muted transition hover:bg-surface-muted hover:text-ink-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus"
                    >
                        <FaTimes aria-hidden="true" />
                    </button>
                </header>
                <div
                    className={`min-h-0 min-w-0 px-5 py-5 sm:px-6 sm:py-6 ${scrollBody ? "overflow-y-auto overscroll-contain" : "flex flex-col overflow-hidden"}`}
                >
                    {children}
                </div>
                {footer && (
                    <footer className="shrink-0 border-t border-line-subtle bg-surface px-5 py-4 sm:px-6">
                        {footer}
                    </footer>
                )}
            </section>
        </div>,
        document.body
    );
};

export default Modal;
