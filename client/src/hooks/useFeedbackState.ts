import { useCallback, useId, useState } from "react";
import { useNotifications, type NotificationTone } from "../contexts/NotificationContext";

// Loading failures stay in the page; feedback from user actions goes to the shared stack.
type FeedbackValue = string | { message: string; tone?: NotificationTone; error?: boolean } | null;

export function useFeedbackNotifier<T extends FeedbackValue>(
    defaultTone: NotificationTone = "error"
) {
    const notify = useNotifications();
    const source = useId();
    return useCallback(
        (value: T) => {
            if (!value) {
                notify({ message: "", tone: defaultTone, source });
                return;
            }
            if (typeof value === "string") notify({ message: value, tone: defaultTone, source });
            else
                notify({
                    message: value.message,
                    tone: value.tone ?? (value.error ? "error" : "success"),
                    source,
                });
        },
        [defaultTone, notify, source]
    );
}

export function useFeedbackState<T extends FeedbackValue>(
    initial: T,
    defaultTone: NotificationTone = "error"
) {
    const [inline, setInline] = useState(initial);
    const notify = useFeedbackNotifier<T>(defaultTone);
    const showFeedback = useCallback(
        (value: T) => {
            setInline(initial);
            notify(value);
        },
        [initial, notify]
    );
    return [inline, setInline, showFeedback] as const;
}
