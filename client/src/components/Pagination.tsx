import { useId, type Ref } from "react";
import { FaAngleDoubleLeft, FaAngleDoubleRight, FaAngleLeft, FaAngleRight } from "react-icons/fa";
import NumberInput from "./NumberInput";
import SelectListbox from "./SelectListbox";

const pageSizeOptions = [10, 20, 30].map((size) => ({ value: String(size), label: String(size) }));

interface PaginationProps {
    page: number;
    pageSize: number;
    total: number;
    onPage: (page: number) => void;
    disabled?: boolean;
    label: string;
    anchorRef?: Ref<HTMLElement>;
    onNavigate?: () => void;
    className?: string;
    buttonSuffix?: string;
    onPageSize?: (pageSize: number) => void;
    position?: "top" | "bottom";
}

// Pages are zero-based in API requests and one-based in the interface.
const Pagination = ({
    page,
    pageSize,
    total,
    onPage,
    disabled = false,
    label,
    anchorRef,
    onNavigate,
    className = "",
    buttonSuffix = "",
    onPageSize,
    position,
}: PaginationProps) => {
    const sizeId = useId();
    const navigationLabel = `${label}${position === "top" ? " — nad wynikami" : position === "bottom" ? " — pod wynikami" : ""}`;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(Math.max(0, page), pages - 1);
    const blocked = disabled || total === 0;
    const navigate = (next: number) => {
        if (blocked || next === current) return;
        onNavigate?.();
        onPage(next);
    };
    const buttonClass =
        "inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus disabled:cursor-not-allowed disabled:opacity-40 sm:w-9";
    const choose = (input: HTMLInputElement) => {
        const value = input.valueAsNumber;
        if (!disabled && Number.isInteger(value) && value >= 1 && value <= pages) {
            navigate(value - 1);
        } else input.value = String(current + 1);
    };
    return (
        <nav
            ref={position === "top" ? anchorRef : undefined}
            aria-label={navigationLabel}
            className={`flex min-w-[13.5rem] max-w-full scroll-mt-28 flex-wrap items-center justify-between gap-3 ${className}`}
        >
            <div
                role="group"
                aria-label={navigationLabel}
                className="flex shrink-0 flex-nowrap items-center gap-0.5 sm:gap-1"
            >
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Pierwsza${buttonSuffix}`}
                    title="Pierwsza strona"
                    disabled={blocked || current === 0}
                    onClick={() => navigate(0)}
                >
                    <FaAngleDoubleLeft aria-hidden="true" />
                </button>
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Poprzednia${buttonSuffix}`}
                    title="Poprzednia strona"
                    disabled={blocked || current === 0}
                    onClick={() => navigate(current - 1)}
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
                    onStep={(value) => {
                        const next = Number(value);
                        if (!blocked && Number.isInteger(next) && next >= 1 && next <= pages) {
                            navigate(next - 1);
                        }
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                            event.preventDefault();
                            if (event.key === "ArrowUp") event.currentTarget.stepUp();
                            else event.currentTarget.stepDown();
                            choose(event.currentTarget);
                        }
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
                    onClick={() => navigate(current + 1)}
                >
                    <FaAngleRight aria-hidden="true" />
                </button>
                <button
                    type="button"
                    className={buttonClass}
                    aria-label={`Ostatnia${buttonSuffix}`}
                    title="Ostatnia strona"
                    disabled={blocked || current >= pages - 1}
                    onClick={() => navigate(pages - 1)}
                >
                    <FaAngleDoubleRight aria-hidden="true" />
                </button>
            </div>
            <div className="flex min-w-[13.5rem] flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                <p className="min-w-28 flex-1 text-sm text-ink-secondary" aria-live="polite">
                    Strona {current + 1} z {pages}
                    {" · Wyniki: "}
                    {total === 0
                        ? "0"
                        : `${current * pageSize + 1}–${Math.min((current + 1) * pageSize, total)}`}{" "}
                    z {total}
                </p>
                {onPageSize && (
                    <fieldset
                        disabled={disabled}
                        className="flex shrink-0 items-center gap-2 text-sm text-ink-secondary"
                    >
                        <span id={sizeId}>Na stronie</span>
                        <SelectListbox
                            value={String(pageSize)}
                            options={pageSizeOptions}
                            onChange={(value) => {
                                if (Number(value) === pageSize) return;
                                onNavigate?.();
                                onPageSize(Number(value));
                            }}
                            ariaLabelledBy={sizeId}
                            placement={position === "bottom" ? "top" : "bottom"}
                            className="w-20"
                        />
                    </fieldset>
                )}
            </div>
        </nav>
    );
};

export default Pagination;
