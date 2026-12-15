import type { ReactNode } from "react";
import { FaAngleDoubleLeft, FaAngleDoubleRight, FaAngleLeft, FaAngleRight } from "react-icons/fa";
import NumberInput from "./NumberInput";

interface PaginationProps {
    page: number;
    pageSize: number;
    total: number;
    onPage: (page: number) => void;
    disabled?: boolean;
    label: string;
    summary?: ReactNode;
    className?: string;
    buttonSuffix?: string;
}

// Pages are zero-based in API requests and one-based in the interface.
const Pagination = ({
    page,
    pageSize,
    total,
    onPage,
    disabled = false,
    label,
    summary,
    className = "",
    buttonSuffix = "",
}: PaginationProps) => {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(Math.max(0, page), pages - 1);
    const blocked = disabled || total === 0;
    const buttonClass =
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus disabled:cursor-not-allowed disabled:opacity-40";
    const choose = (input: HTMLInputElement) => {
        const value = input.valueAsNumber;
        if (!disabled && Number.isInteger(value) && value >= 1 && value <= pages) {
            if (value - 1 !== current) onPage(value - 1);
        } else input.value = String(current + 1);
    };
    return (
        <nav
            aria-label={label}
            className={`flex min-w-0 flex-wrap items-center justify-between gap-3 ${className}`}
        >
            <p className="text-sm text-ink-secondary" aria-live="polite">
                Strona {current + 1} z {pages}
                {summary != null && <> · {summary}</>}
            </p>
            <div
                role="group"
                aria-label={label}
                className="flex shrink-0 flex-nowrap items-center gap-1"
            >
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Pierwsza${buttonSuffix}`}
                    title="Pierwsza strona"
                    disabled={blocked || current === 0}
                    onClick={() => onPage(0)}
                >
                    <FaAngleDoubleLeft aria-hidden="true" />
                </button>
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Poprzednia${buttonSuffix}`}
                    title="Poprzednia strona"
                    disabled={blocked || current === 0}
                    onClick={() => onPage(current - 1)}
                >
                    <FaAngleLeft aria-hidden="true" />
                </button>
                <NumberInput
                    containerClassName="w-20 shrink-0"
                    key={`${current}-${pages}`}
                    min={1}
                    max={pages}
                    step={1}
                    defaultValue={current + 1}
                    disabled={blocked}
                    aria-label="Numer strony"
                    title="Wpisz numer strony i naciśnij Enter"
                    className="h-9 w-full rounded-lg border border-line bg-surface px-1 text-center text-sm text-ink outline-none focus:ring-2 focus:ring-brand-focus disabled:opacity-40"
                    onBlur={(event) => choose(event.currentTarget)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            choose(event.currentTarget);
                        }
                        if (event.key === "Escape") {
                            event.preventDefault();
                            event.currentTarget.value = String(current + 1);
                        }
                    }}
                />
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Następna${buttonSuffix}`}
                    title="Następna strona"
                    disabled={blocked || current >= pages - 1}
                    onClick={() => onPage(current + 1)}
                >
                    <FaAngleRight aria-hidden="true" />
                </button>
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Ostatnia${buttonSuffix}`}
                    title="Ostatnia strona"
                    disabled={blocked || current >= pages - 1}
                    onClick={() => onPage(pages - 1)}
                >
                    <FaAngleDoubleRight aria-hidden="true" />
                </button>
            </div>
        </nav>
    );
};

export default Pagination;
