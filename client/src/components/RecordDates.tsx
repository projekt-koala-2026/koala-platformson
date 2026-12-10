import { FaRegClock } from "react-icons/fa";

interface RecordDatesProps {
    createdAt?: string | null;
    updatedAt?: string | null;
    className?: string;
    dateOnly?: boolean;
    variant?: "plain" | "badge";
}

const formatDateTime = (value: string, dateOnly: boolean) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? null
        : {
              dateTime: date.toISOString(),
              label: dateOnly ? date.toLocaleDateString("pl-PL") : date.toLocaleString("pl-PL"),
          };
};

const RecordDates = ({
    createdAt,
    updatedAt,
    className = "",
    dateOnly = false,
    variant = "plain",
}: RecordDatesProps) => {
    const updated = updatedAt ? formatDateTime(updatedAt, dateOnly) : null;
    if (!updated) return null;
    const createdTime = createdAt ? Date.parse(createdAt) : Number.NaN;
    const updatedTime = Date.parse(updated.dateTime);
    const label =
        variant === "badge"
            ? "Ostatnia aktualizacja"
            : Number.isFinite(createdTime) && createdTime === updatedTime
              ? "Utworzono"
              : "Edytowano";

    return (
        <div
            className={`${variant === "badge" ? "inline-flex max-w-full items-start gap-2 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs leading-5 text-brand-text-strong" : "space-y-0.5 text-xs text-ink-muted"} ${className}`.trim()}
        >
            {variant === "badge" && (
                <FaRegClock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <p>
                {label}: <time dateTime={updated.dateTime}>{updated.label}</time>
            </p>
        </div>
    );
};

export default RecordDates;
