import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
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

function focusOptionInListbox(option: HTMLButtonElement | null | undefined) {
    const listbox = option?.parentElement;
    if (!option || !listbox) return;
    option.focus({ preventScroll: true });
    const optionBounds = option.getBoundingClientRect();
    const listBounds = listbox.getBoundingClientRect();
    if (optionBounds.top < listBounds.top) listbox.scrollTop -= listBounds.top - optionBounds.top;
    if (optionBounds.bottom > listBounds.bottom)
        listbox.scrollTop += optionBounds.bottom - listBounds.bottom;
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
    const listboxRef = useRef<HTMLDivElement>(null);
    const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const listboxId = useId();
    const selectedOption = options[selectedIndex];
    const listboxPosition = inline
        ? "relative mt-2 w-full"
        : `absolute left-0 z-30 w-max min-w-full max-w-[max(100%,24rem)] ${placement === "top" ? "bottom-full mb-2" : "top-full mt-2"}`;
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

    useLayoutEffect(() => {
        const root = rootRef.current;
        const listbox = listboxRef.current;
        if (!isOpen || inline || !root || !listbox) return;

        const positionListbox = () => {
            const trigger = root.getBoundingClientRect();
            let left = 8;
            let right = document.documentElement.clientWidth - 8;
            for (let element = root.parentElement; element; element = element.parentElement) {
                if (!/^(auto|scroll|hidden|clip)$/.test(getComputedStyle(element).overflowX))
                    continue;
                const bounds = element.getBoundingClientRect();
                const contentLeft = bounds.left + element.clientLeft;
                left = Math.max(left, contentLeft);
                right = Math.min(right, contentLeft + element.clientWidth);
            }
            const availableWidth = right - left;
            if (availableWidth <= 0) return;

            const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
            listbox.style.minWidth = `${Math.min(trigger.width, availableWidth)}px`;
            listbox.style.maxWidth = `${Math.min(availableWidth, Math.max(trigger.width, 24 * rem))}px`;
            const menuWidth = listbox.getBoundingClientRect().width;
            const menuLeft = Math.max(left, Math.min(trigger.left, right - menuWidth));
            listbox.style.left = `${menuLeft - trigger.left}px`;
        };

        positionListbox();
        const observer = new ResizeObserver(positionListbox);
        observer.observe(root);
        observer.observe(listbox);
        window.addEventListener("resize", positionListbox);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", positionListbox);
        };
    }, [inline, isOpen]);

    const focusOption = (index: number) => {
        const nextIndex = (index + options.length) % options.length;
        setActiveIndex(nextIndex);
        focusOptionInListbox(optionRefs.current[nextIndex]);
    };

    const openListbox = (index = selectedIndex) => {
        if (!options.length) return;
        setActiveIndex(index);
        setIsOpen(true);
        requestAnimationFrame(() => focusOptionInListbox(optionRefs.current[index]));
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
                    ref={listboxRef}
                    role="listbox"
                    aria-labelledby={ariaLabelledBy}
                    className={`${listboxPosition} max-h-52 overflow-auto rounded-xl border border-line bg-surface p-1.5 shadow-panel`}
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
