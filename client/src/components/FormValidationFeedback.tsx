import { useEffect } from "react";
import { useNotifications } from "../contexts/NotificationContext";
import {
    controlLabel,
    fieldMessage,
    formatFieldIssues,
    refreshFieldError,
    showFieldIssues,
    validateFields,
    VALIDATION_FEEDBACK_EVENT,
    type FieldIssue,
} from "../utils/formValidation";

export default function FormValidationFeedback() {
    const notify = useNotifications();
    useEffect(() => {
        let pending: FieldIssue[] = [];
        let active = true;
        const display = (event: Event) => {
            const issues = (event as CustomEvent<FieldIssue[]>).detail;
            if (!issues.length) {
                notify({ tone: "error", source: "form-validation", message: "" });
                return;
            }
            notify({
                tone: "error",
                source: "form-validation",
                message: formatFieldIssues(issues),
            });
            requestAnimationFrame(() => {
                const target = issues.find(
                    (issue) => issue.element?.isConnected && !issue.element.closest("[hidden]")
                )?.element;
                const focusTarget = target?.matches("input, textarea, select, button")
                    ? target
                    : (target?.querySelector<HTMLElement>("input, textarea, select, button") ??
                      target);
                focusTarget?.focus({ preventScroll: true });
                target?.scrollIntoView?.({ block: "nearest" });
            });
        };
        const invalid = (event: Event) => {
            if (!(event.target instanceof HTMLElement)) return;
            event.preventDefault();
            const element = event.target;
            pending.push({
                element,
                label: controlLabel(element),
                message: fieldMessage(element) ?? "Wartość jest nieprawidłowa.",
            });
            if (pending.length === 1)
                queueMicrotask(() => {
                    const issues = pending;
                    pending = [];
                    if (active) {
                        const field = issues[0]?.element;
                        const form =
                            field instanceof HTMLInputElement ||
                            field instanceof HTMLSelectElement ||
                            field instanceof HTMLTextAreaElement
                                ? field.form
                                : field?.closest("form");
                        if (form) validateFields(form);
                        else showFieldIssues(issues);
                    }
                });
        };
        const submit = (event: Event) => {
            if (event.target instanceof HTMLFormElement && !validateFields(event.target)) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        const changed = (event: Event) => {
            if (!(event.target instanceof HTMLElement)) return;
            refreshFieldError(event.target);
            if (event.target instanceof HTMLInputElement && event.target.type === "radio") {
                const radio = event.target;
                radio.form
                    ?.querySelectorAll<HTMLInputElement>("input[type='radio']")
                    .forEach((other) => {
                        if (other.name === radio.name) refreshFieldError(other);
                    });
            }
            const group = event.target.closest<HTMLElement>("[data-validation]");
            if (group)
                queueMicrotask(() => {
                    if (group.isConnected) refreshFieldError(group);
                });
            event.target
                .closest("form")
                ?.querySelectorAll<HTMLElement>("[data-validation='optional-person-name']")
                .forEach(refreshFieldError);
            event.target
                .closest("form")
                ?.querySelectorAll<HTMLElement>(
                    "[data-match-field], [data-max-field], [data-unique-group]"
                )
                .forEach(refreshFieldError);
        };
        window.addEventListener(VALIDATION_FEEDBACK_EVENT, display);
        document.addEventListener("invalid", invalid, true);
        document.addEventListener("submit", submit, true);
        document.addEventListener("input", changed, true);
        document.addEventListener("change", changed, true);
        return () => {
            active = false;
            window.removeEventListener(VALIDATION_FEEDBACK_EVENT, display);
            document.removeEventListener("invalid", invalid, true);
            document.removeEventListener("submit", submit, true);
            document.removeEventListener("input", changed, true);
            document.removeEventListener("change", changed, true);
        };
    }, [notify]);
    return null;
}
