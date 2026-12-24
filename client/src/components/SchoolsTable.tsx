import type { KeyboardEvent } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FaSlidersH } from "react-icons/fa";
import { usePaginationScroll } from "../hooks/usePaginationScroll";
import type { School } from "../types/models";
import { schoolCategoryFilterOptions, schoolCategoryLabel } from "../utils/schoolTypes";
import Button from "./Button";
import Modal from "./Modal";
import Pagination from "./Pagination";
import RecordDates from "./RecordDates";
import SelectListbox from "./SelectListbox";

const columns = [
    { key: "rspo", label: "RSPO" },
    { key: "name", label: "Pełna nazwa szkoły" },
    { key: "nameShort", label: "Nazwa skrócona" },
    { key: "tier", label: "Kategoria szkoły" },
    { key: "state", label: "Województwo" },
    { key: "city", label: "Miejscowość" },
    { key: "addres", label: "Adres" },
] as const;

type SchoolColumn = (typeof columns)[number]["key"];
type SchoolFilters = Record<SchoolColumn, string>;

const emptyFilters: SchoolFilters = {
    rspo: "",
    name: "",
    nameShort: "",
    tier: "",
    state: "",
    city: "",
    addres: "",
};

interface SchoolsTableProps {
    schools?: School[];
    onRowClick?: (school: School) => void;
    selectedRspo?: number | null;
    compact?: boolean;
}

const SchoolsTable = ({
    schools = [],
    onRowClick,
    selectedRspo = null,
    compact = false,
}: SchoolsTableProps) => {
    const [filters, setFilters] = useState<SchoolFilters>(emptyFilters);
    const [filterDraft, setFilterDraft] = useState<SchoolFilters | null>(null);
    const filterPanelId = useId();
    const directoryRef = useRef<HTMLDivElement>(null);
    const filterButtonRef = useRef<HTMLButtonElement>(null);
    const filtersOpen = filterDraft !== null;
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    useEffect(() => {
        const directory = directoryRef.current;
        const button = filterButtonRef.current;
        if (!filtersOpen || !directory || !button) return;

        const observer = new ResizeObserver(() => {
            if (getComputedStyle(button).display === "none") setFilterDraft(null);
        });
        observer.observe(directory);
        return () => observer.disconnect();
    }, [filtersOpen]);

    const filteredSchools = useMemo(
        () =>
            schools.filter((school) =>
                columns.every(({ key }) =>
                    key === "tier"
                        ? !filters.tier || school.tier === filters.tier
                        : String(school[key] ?? "")
                              .toLocaleLowerCase("pl-PL")
                              .includes(filters[key].trim().toLocaleLowerCase("pl-PL"))
                )
            ),
        [filters, schools]
    );

    const totalPages = Math.max(1, Math.ceil(filteredSchools.length / pageSize));
    const visiblePage = Math.min(currentPage, totalPages);
    const paginatedSchools = useMemo(() => {
        const start = (visiblePage - 1) * pageSize;
        return filteredSchools.slice(start, start + pageSize);
    }, [filteredSchools, visiblePage, pageSize]);

    const setFilter = (column: SchoolColumn, value: string) => {
        setFilters((previous) => ({ ...previous, [column]: value }));
        setCurrentPage(1);
    };

    const applyFilters = (next: SchoolFilters) => {
        setFilters(next);
        setCurrentPage(1);
    };
    const closeFilterPanel = () => setFilterDraft(null);

    const activateRow = (event: KeyboardEvent<HTMLTableRowElement>, school: School) => {
        if (!onRowClick || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onRowClick(school);
    };

    const pageButton =
        "rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink transition hover:border-brand-border-strong hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus";
    const filterInput =
        "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm font-normal text-ink-heading outline-none transition placeholder:text-ink-subtle hover:border-brand-border focus:border-brand-focus focus:ring-2 focus:ring-brand-muted";
    const activeFilters = Object.values(filters).filter((value) => value.trim()).length;

    const renderFilter = (key: SchoolColumn, label: string, value: string, mobile = false) => {
        const labelId = `${filterPanelId}-${mobile ? "mobile" : "desktop"}-${key}`;
        const change = (next: string) => {
            if (mobile) setFilterDraft((previous) => previous && { ...previous, [key]: next });
            else setFilter(key, next);
        };
        return (
            <div className="min-w-0 text-sm font-normal">
                <span
                    id={labelId}
                    className={mobile ? "mb-2 block font-medium text-ink" : "sr-only"}
                >
                    {mobile ? label : `Filtruj: ${label}`}
                </span>
                {key === "tier" ? (
                    <SelectListbox
                        className="w-full [&>button]:min-h-11 [&>button]:gap-1"
                        inline={mobile}
                        value={value}
                        onChange={change}
                        ariaLabelledBy={labelId}
                        options={schoolCategoryFilterOptions}
                    />
                ) : (
                    <input
                        type="search"
                        value={value}
                        onChange={(event) => change(event.target.value)}
                        className={filterInput}
                        placeholder="Filtruj…"
                        aria-labelledby={labelId}
                        onKeyDown={(event) => {
                            if (event.key !== "Enter") return;
                            event.preventDefault();
                            if (mobile && filterDraft) {
                                applyFilters(filterDraft);
                                closeFilterPanel();
                            }
                        }}
                    />
                )}
            </div>
        );
    };

    const { paginationRef, requestScroll } = usePaginationScroll(false);
    const renderPagination = (position: "top" | "bottom") => (
        <Pagination
            anchorRef={paginationRef}
            onNavigate={requestScroll}
            position={position}
            onPageSize={(size) => {
                setPageSize(size);
                setCurrentPage(1);
            }}
            label="Strony szkół"
            page={visiblePage - 1}
            pageSize={pageSize}
            total={filteredSchools.length}
            visibleCount={paginatedSchools.length}
            onPage={(page) => setCurrentPage(page + 1)}
            buttonSuffix=" strona"
            className="flex-1"
        />
    );
    return (
        <div
            ref={directoryRef}
            className="school-directory min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm"
        >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas px-2 py-3 sm:gap-3 sm:px-4">
                {renderPagination("top")}
                <button
                    type="button"
                    onClick={() => applyFilters(emptyFilters)}
                    disabled={!activeFilters}
                    className={`school-desktop-filter-action ${pageButton}`}
                >
                    Wyczyść filtry
                </button>
                <button
                    ref={filterButtonRef}
                    type="button"
                    aria-label="Filtry szkół"
                    aria-haspopup="dialog"
                    aria-expanded={filtersOpen}
                    title="Filtry szkół"
                    className={`school-card-only relative ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus ${activeFilters || filterDraft ? "bg-brand-soft text-brand-text-strong" : "bg-surface text-ink hover:bg-surface-muted"}`}
                    onClick={() => setFilterDraft({ ...filters })}
                >
                    <FaSlidersH aria-hidden="true" />
                    {activeFilters > 0 && (
                        <span
                            aria-hidden="true"
                            className="absolute -right-1 -top-1 min-w-4 rounded-full bg-brand px-1 text-[10px] text-ink-inverse"
                        >
                            {activeFilters}
                        </span>
                    )}
                </button>
            </div>
            <Modal
                isOpen={filtersOpen}
                onClose={closeFilterPanel}
                title="Filtry szkół"
                maxWidth="md"
                footer={
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button
                            variant="secondary"
                            text="Wyczyść filtry"
                            onClick={() => {
                                applyFilters(emptyFilters);
                                closeFilterPanel();
                            }}
                        />
                        <Button
                            text="Zastosuj filtry"
                            onClick={() => {
                                if (!filterDraft) return;
                                applyFilters(filterDraft);
                                closeFilterPanel();
                            }}
                        />
                    </div>
                }
            >
                {filterDraft && (
                    <div className="grid gap-3 sm:grid-cols-2">
                        {columns.map(({ key, label }) => (
                            <div key={key}>{renderFilter(key, label, filterDraft[key], true)}</div>
                        ))}
                    </div>
                )}
            </Modal>

            <div
                className={`${compact ? "max-h-[clamp(10rem,35dvh,24rem)]" : "max-h-[38rem]"} overflow-x-hidden overflow-y-auto`}
            >
                <table className="block w-full border-collapse text-left text-sm [overflow-wrap:anywhere]">
                    <thead className="school-table-only sticky top-0 z-10 hidden bg-surface-muted shadow-table-header">
                        <tr>
                            {columns.map(({ key, label }) => (
                                <th
                                    key={key}
                                    scope="col"
                                    data-column={key}
                                    className="px-3 py-3 align-top font-semibold text-ink-strong"
                                >
                                    <div className="space-y-2">
                                        <span className="flex min-h-10 items-center justify-center text-center leading-5">
                                            {label}
                                        </span>
                                        {renderFilter(key, label, filters[key])}
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="block divide-y divide-line-subtle">
                        {paginatedSchools.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={columns.length}
                                    className="px-6 py-14 text-center text-ink-muted"
                                >
                                    Brak szkół spełniających kryteria wyszukiwania.
                                </td>
                            </tr>
                        ) : (
                            paginatedSchools.map((school) => {
                                const selected = school.rspo === selectedRspo;
                                return (
                                    <tr
                                        key={school.rspo}
                                        tabIndex={onRowClick ? 0 : undefined}
                                        aria-selected={selected}
                                        onClick={() => onRowClick?.(school)}
                                        onKeyDown={(event) => activateRow(event, school)}
                                        className={`grid grid-cols-2 gap-x-3 px-4 py-3 ${onRowClick ? "cursor-pointer focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-focus" : ""} ${selected ? "bg-brand-soft" : "bg-surface hover:bg-canvas"}`}
                                    >
                                        <td className="order-1 min-w-0 py-1 font-mono text-xs font-semibold text-ink">
                                            <span className="mr-1 font-sans font-normal text-ink-secondary school-card-only">
                                                RSPO:
                                            </span>
                                            {school.rspo}
                                        </td>
                                        <td className="order-first col-span-2 min-w-0 pb-2 font-medium text-ink-heading">
                                            <div className="[overflow-wrap:anywhere]">
                                                {school.name}
                                            </div>
                                            {selected && (
                                                <span className="text-xs font-semibold text-brand-text school-card-only">
                                                    Wybrana szkoła
                                                </span>
                                            )}
                                            <div className="school-table-only hidden">
                                                <RecordDates
                                                    createdAt={school.createdAt}
                                                    updatedAt={school.updatedAt}
                                                    className="mt-1"
                                                />
                                            </div>
                                        </td>
                                        <td className="school-table-only hidden px-3 py-3 text-ink-secondary">
                                            {school.nameShort || "—"}
                                        </td>
                                        <td className="order-0 col-span-2 min-w-0 pb-2 text-sm text-ink-secondary [overflow-wrap:anywhere]">
                                            <span className="school-card-only">Kategoria: </span>
                                            {schoolCategoryLabel(school.tier)}
                                        </td>
                                        <td className="school-table-only hidden px-3 py-3 lowercase text-ink-secondary">
                                            {school.state}
                                        </td>
                                        <td className="order-2 min-w-0 py-1 text-ink-secondary [overflow-wrap:anywhere]">
                                            {school.city}
                                        </td>
                                        <td className="order-3 col-span-2 min-w-0 py-1 text-ink-secondary [overflow-wrap:anywhere]">
                                            {school.addres}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
            {filteredSchools.length > 0 && (
                <div className="border-t border-line bg-canvas px-4 py-3">
                    {renderPagination("bottom")}
                </div>
            )}
        </div>
    );
};

export default SchoolsTable;
