import { createContext, useContext } from "react";

export type NotificationTone = "success" | "error" | "warning" | "info";
export interface NotificationMessage {
    message: string;
    tone: NotificationTone;
    source?: string;
}

export const NotificationContext = createContext<((message: NotificationMessage) => void) | null>(
    null
);

export function useNotifications() {
    const notify = useContext(NotificationContext);
    if (!notify) throw new Error("Notifications require NotificationProvider");
    return notify;
}
