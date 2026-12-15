import { useRef, type KeyboardEvent } from "react";
import { clearFieldError } from "../utils/formValidation";
import NumberInput from "./NumberInput";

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
    onChange: onValueChange,
    disabled = false,
    required = false,
}: DateTimeInputProps) {
    const rootRef = useRef<HTMLFieldSetElement>(null);
    const onChange = (next: string) => {
        if (rootRef.current) {
            clearFieldError(rootRef.current);
            rootRef.current
                .closest("form")
                ?.querySelectorAll<HTMLElement>("[data-validation-group='date-time']")
                .forEach(clearFieldError);
        }
        onValueChange(next);
    };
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
        <fieldset
            ref={rootRef}
            disabled={disabled}
            className="min-w-0"
            tabIndex={-1}
            data-validation-group="date-time"
            data-validation-label={label}
        >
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
                <div className="min-w-0 flex-[1_1_4rem] text-xs text-ink-secondary">
                    <NumberInput
                        label="Godzina"
                        inputMode="numeric"
                        aria-label={`${label} — godzina`}
                        required={required}
                        min={0}
                        max={23}
                        step={1}
                        value={hour}
                        onValueChange={(value) => updateTime("hour", value)}
                        onKeyDown={(event) => step(event, "hour", hour, 23)}
                        className={fieldClass}
                    />
                </div>
                <div className="min-w-0 flex-[1_1_4rem] text-xs text-ink-secondary">
                    <NumberInput
                        label="Minuty"
                        inputMode="numeric"
                        aria-label={`${label} — minuty`}
                        required={required}
                        min={0}
                        max={59}
                        step={1}
                        value={minute}
                        onValueChange={(value) => updateTime("minute", value)}
                        onKeyDown={(event) => step(event, "minute", minute, 59)}
                        className={fieldClass}
                    />
                </div>
            </div>
        </fieldset>
    );
}
