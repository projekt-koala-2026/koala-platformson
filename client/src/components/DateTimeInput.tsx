import type { KeyboardEvent } from "react";

interface DateTimeInputProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    required?: boolean;
}

const fieldClass =
    "mt-1.5 min-w-0 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-ink-heading outline-none focus:border-brand-focus focus:ring-2 focus:ring-brand-muted disabled:opacity-50";

export default function DateTimeInput({
    label,
    value,
    onChange,
    disabled = false,
    required = false,
}: DateTimeInputProps) {
    const [date = "", time = "00:00"] = value.split("T");
    const [hour = "00", minute = "00"] = time.split(":");
    const updateTime = (part: "hour" | "minute", next: string) => {
        const padded = next === "" ? "" : next.padStart(2, "0");
        onChange(
            `${date}T${part === "hour" ? padded : hour}:${part === "minute" ? padded : minute}`
        );
    };
    const step = (
        event: KeyboardEvent<HTMLInputElement>,
        part: "hour" | "minute",
        current: string,
        maximum: number
    ) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        updateTime(
            part,
            String(
                Math.max(
                    0,
                    Math.min(maximum, Number(current || 0) + (event.key === "ArrowUp" ? 1 : -1))
                )
            )
        );
    };

    return (
        <fieldset disabled={disabled} className="min-w-0">
            <legend className="text-sm font-medium text-ink">{label}</legend>
            <div className="mt-1 flex flex-wrap gap-3">
                <label className="min-w-0 flex-[1_1_10rem] text-xs text-ink-secondary">
                    Data
                    <input
                        type="date"
                        aria-label={`${label} — data`}
                        required={required}
                        value={date}
                        onChange={(event) => onChange(`${event.target.value}T${hour}:${minute}`)}
                        className={fieldClass}
                    />
                </label>
                <label className="min-w-0 flex-[1_1_4rem] text-xs text-ink-secondary">
                    Godzina
                    <input
                        type="number"
                        inputMode="numeric"
                        aria-label={`${label} — godzina`}
                        required={required}
                        min={0}
                        max={23}
                        step={1}
                        value={hour}
                        onChange={(event) => updateTime("hour", event.target.value)}
                        onKeyDown={(event) => step(event, "hour", hour, 23)}
                        className={fieldClass}
                    />
                </label>
                <label className="min-w-0 flex-[1_1_4rem] text-xs text-ink-secondary">
                    Minuty
                    <input
                        type="number"
                        inputMode="numeric"
                        aria-label={`${label} — minuty`}
                        required={required}
                        min={0}
                        max={59}
                        step={1}
                        value={minute}
                        onChange={(event) => updateTime("minute", event.target.value)}
                        onKeyDown={(event) => step(event, "minute", minute, 59)}
                        className={fieldClass}
                    />
                </label>
            </div>
        </fieldset>
    );
}
