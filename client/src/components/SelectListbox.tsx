import { useEffect, useId, useRef, useState } from "react";
import { FaCheck, FaChevronDown } from "react-icons/fa";
import { refreshFieldError } from "../utils/formValidation";

export interface SelectListboxOption<T extends string> {
    value: T;
    label: string;
}

interface SelectListboxProps<T extends string> {
    value: T;
    options: readonly SelectListboxOption<T>[];
    onChange: (value: T) => void;
    ariaLabelledBy: string;
    className?: string;
    inline?: boolean;
    required?: boolean;
    fieldName?: string;
    placement?: "top" | "bottom";
}

function SelectListbox<T extends string>({
    value,
    options,
    onChange,
    ariaLabelledBy,
    className = "",
    inline = false,
    required = false,
    fieldName,
    placement = "bottom",
}: SelectListboxProps<T>) {
    const [isOpen, setIsOpen] = useState(false);
    const selectedIndex = Math.max(
        0,
        options.findIndex((option) => option.value === value)
    );
    const [activeIndex, setActiveIndex] = useState(selectedIndex);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const listboxId = useId();
    const selectedOption = options[selectedIndex];
    useEffect(() => {
        if (triggerRef.current) refreshFieldError(triggerRef.current);
    }, [value]);

    useEffect(() => {
        if (!isOpen) return;

        const closeOnOutsideClick = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
        };

        document.addEventListener("pointerdown", closeOnOutsideClick);
        return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
    }, [isOpen]);

    const focusOption = (index: number) => {
        const nextIndex = (index + options.length) % options.length;
        setActiveIndex(nextIndex);
        optionRefs.current[nextIndex]?.focus();
    };

    const openListbox = (index = selectedIndex) => {
        if (!options.length) return;
        setActiveIndex(index);
        setIsOpen(true);
        requestAnimationFrame(() => optionRefs.current[index]?.focus());
    };

    const closeListbox = () => {
        setIsOpen(false);
        triggerRef.current?.focus();
    };

    const selectOption = (option: SelectListboxOption<T>) => {
        onChange(option.value);
        closeListbox();
    };

    return (
        <div ref={rootRef} className={`relative min-w-0 ${className}`}>
            <button
                ref={triggerRef}
                type="button"
                data-field={fieldName}
                data-validation={required ? "required" : undefined}
                data-validation-value={value}
                aria-required={required || undefined}
                disabled={!options.length}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls={listboxId}
                aria-labelledby={ariaLabelledBy}
                onClick={() => (isOpen ? setIsOpen(false) : openListbox())}
                onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                        event.preventDefault();
                        openListbox(selectedIndex);
                    } else if (event.key === "ArrowUp") {
                        event.preventDefault();
                        openListbox(selectedIndex);
                    }
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-left text-ink-heading outline-none transition hover:border-brand-border focus:border-brand-focus focus:ring-2 focus:ring-brand-muted"
            >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                    {selectedOption?.label ?? "Brak dostępnych opcji"}
                </span>
                <FaChevronDown
                    aria-hidden="true"
                    className={`shrink-0 text-xs text-brand-text transition-transform ${
                        isOpen ? "rotate-180" : ""
                    }`}
                />
            </button>

            {isOpen && (
                <div
                    id={listboxId}
                    role="listbox"
                    aria-labelledby={ariaLabelledBy}
                    className={`${inline ? "relative mt-2" : placement === "top" ? "absolute bottom-full z-30 mb-2" : "absolute top-full z-30 mt-2"} max-h-52 w-full overflow-auto rounded-xl border border-line bg-surface p-1.5 shadow-panel`}
                >
                    {options.map((option, index) => {
                        const isSelected = option.value === value;
                        const isActive = index === activeIndex;

                        return (
                            <button
                                key={option.value}
                                ref={(element) => {
                                    optionRefs.current[index] = element;
                                }}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                tabIndex={isActive ? 0 : -1}
                                onFocus={() => setActiveIndex(index)}
                                onMouseMove={() => setActiveIndex(index)}
                                onClick={() => selectOption(option)}
                                onKeyDown={(event) => {
                                    if (event.key === "ArrowDown") {
                                        event.preventDefault();
                                        focusOption(index + 1);
                                    } else if (event.key === "ArrowUp") {
                                        event.preventDefault();
                                        focusOption(index - 1);
                                    } else if (event.key === "Home") {
                                        event.preventDefault();
                                        focusOption(0);
                                    } else if (event.key === "End") {
                                        event.preventDefault();
                                        focusOption(options.length - 1);
                                    } else if (event.key === "Escape") {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        closeListbox();
                                    } else if (event.key === "Tab") {
                                        setIsOpen(false);
                                    }
                                }}
                                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm outline-none transition-colors ${
                                    isSelected
                                        ? "bg-brand-soft font-semibold text-brand-text-strong"
                                        : isActive
                                          ? "bg-surface-muted text-ink-heading"
                                          : "text-ink-secondary"
                                }`}
                            >
                                <span className="min-w-0 [overflow-wrap:anywhere]">
                                    {option.label}
                                </span>
                                {isSelected && (
                                    <FaCheck
                                        aria-hidden="true"
                                        className="shrink-0 text-xs text-brand-text"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default SelectListbox;
