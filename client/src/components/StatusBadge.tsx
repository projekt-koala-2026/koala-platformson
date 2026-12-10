import type { TeamStatus } from "../utils/teamStatus";

export default function StatusBadge({
    status,
    className = "",
}: {
    status: TeamStatus;
    className?: string;
}) {
    return (
        <span
            className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${status.className} ${className}`}
        >
            {status.label}
        </span>
    );
}
