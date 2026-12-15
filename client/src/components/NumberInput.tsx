import { useEffect, useId, useRef, type InputHTMLAttributes } from "react";
import { FaChevronDown, FaChevronUp } from "react-icons/fa";
import { refreshFieldError } from "../utils/formValidation";

interface NumberInputProps extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "type" | "onChange"
> {
    onValueChange?: (value: string) => void;
    onStep?: (value: string) => void;
    containerClassName?: string;
    label?: string;
}

const stepButtonClass =
    "flex min-h-0 flex-1 items-center justify-center bg-surface-subtle text-brand-text transition hover:bg-brand-soft active:bg-brand-muted disabled:cursor-not-allowed disabled:text-ink-muted disabled:opacity-40";

export default function NumberInput({
    onValueChange,
    onStep,
    containerClassName = "w-full",
    className = "",
    id,
    disabled,
    readOnly,
    label,
    ...props
}: NumberInputProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const controlLabel = props["aria-label"] ?? label ?? "Wartość";
    const refreshErrors = (input: HTMLInputElement) => {
        refreshFieldError(input);
        input
            .closest("form")
            ?.querySelectorAll<HTMLElement>("[data-max-field]")
            .forEach(refreshFieldError);
    };
    useEffect(() => {
        if (inputRef.current) refreshErrors(inputRef.current);
    }, [props.value]);
    const changeByStep = (direction: 1 | -1) => {
        const input = inputRef.current;
        if (!input || input.matches(":disabled") || input.readOnly) return;
        input.focus({ preventScroll: true });
        if (input.step === "any") {
            const next =
                (Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : 0) + direction;
            const minimum = input.min === "" ? -Infinity : Number(input.min);
            const maximum = input.max === "" ? Infinity : Number(input.max);
            input.value = String(Math.max(minimum, Math.min(maximum, next)));
        } else if (direction === 1) input.stepUp();
        else input.stepDown();
        onValueChange?.(input.value);
        if (props.value === undefined) refreshErrors(input);
        onStep?.(input.value);
    };

    return (
        <>
            {label && (
                <label htmlFor={inputId} className="block">
                    {label}
                </label>
            )}
            <span className={`relative inline-block min-w-0 align-bottom ${containerClassName}`}>
                <input
                    {...props}
                    id={inputId}
                    ref={inputRef}
                    type="number"
                    disabled={disabled}
                    readOnly={readOnly}
                    onChange={(event) => onValueChange?.(event.currentTarget.value)}
                    className={`number-input-field ${className}`}
                />
                <span className="number-input-stepper absolute bottom-[3px] right-[3px] flex h-8 w-7 flex-col overflow-hidden rounded-[9px] border border-line">
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-label={`${controlLabel} — zwiększ`}
                        aria-controls={inputId}
                        disabled={disabled || readOnly}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => changeByStep(1)}
                        className={`${stepButtonClass} border-b border-line`}
                    >
                        <FaChevronUp aria-hidden="true" className="h-2.5 w-2.5" />
                    </button>
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-label={`${controlLabel} — zmniejsz`}
                        aria-controls={inputId}
                        disabled={disabled || readOnly}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => changeByStep(-1)}
                        className={stepButtonClass}
                    >
                        <FaChevronDown aria-hidden="true" className="h-2.5 w-2.5" />
                    </button>
                </span>
            </span>
        </>
    );
}
