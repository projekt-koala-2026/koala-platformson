export interface TeamStatus {
    label: string;
    className: string;
}

const neutral = "border-line bg-surface-muted text-ink-secondary";
const rodoStatuses: Record<string, TeamStatus> = {
    RODO_NONE: { label: "Brak zgody", className: neutral },
    RODO_UNVERIFIED: { label: "Do weryfikacji", className: "app-status-warning" },
    RODO_ACCEPTED: { label: "Zatwierdzona", className: "app-status-success" },
    RODO_REJECTED: { label: "Odrzucona", className: "app-status-danger" },
};

export const rodoStatus = (state?: string | null): TeamStatus =>
    rodoStatuses[state || "RODO_NONE"] ?? { label: "Nieznany status", className: neutral };

export const teamNameStatus = (isCensored: boolean): TeamStatus =>
    isCensored
        ? { label: "Do weryfikacji", className: "app-status-warning" }
        : { label: "Zaakceptowana", className: "app-status-success" };
