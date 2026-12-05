import type { KeyboardEvent } from "react";
import { useMemo, useState } from "react";
import { FaAngleDoubleLeft, FaAngleDoubleRight, FaAngleLeft, FaAngleRight } from "react-icons/fa";
import type { School } from "../types/models";
import RecordDates from "./RecordDates";

const ITEMS_PER_PAGE = 50;

const columns = [
    { key: "rspo", label: "RSPO", width: "w-28" },
    { key: "name", label: "Pełna nazwa szkoły", width: "min-w-72" },
    { key: "nameShort", label: "Nazwa skrócona", width: "min-w-48" },
    { key: "type", label: "Typ placówki", width: "min-w-44" },
    { key: "state", label: "Województwo", width: "min-w-40" },
    { key: "city", label: "Miejscowość", width: "min-w-40" },
    { key: "addres", label: "Adres", width: "min-w-56" },
] as const;

type SchoolColumn = (typeof columns)[number]["key"];
type SchoolFilters = Record<SchoolColumn, string>;

const emptyFilters: SchoolFilters = {
    rspo: "",
    name: "",
    nameShort: "",
    type: "",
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
    const [search, setSearch] = useState("");
    const [currentPage, setCurrentPage] = useState(1);

    const filteredSchools = useMemo(
        () =>
            schools.filter(
                (school) =>
                    search
                        .trim()
                        .toLocaleLowerCase("pl-PL")
                        .split(/\s+/)
                        .every((term) =>
                            columns.some(({ key }) =>
                                String(school[key] ?? "")
                                    .toLocaleLowerCase("pl-PL")
                                    .includes(term)
                            )
                        ) &&
                    columns.every(({ key }) =>
                        String(school[key] ?? "")
                            .toLocaleLowerCase("pl-PL")
                            .includes(filters[key].trim().toLocaleLowerCase("pl-PL"))
                    )
            ),
        [filters, schools, search]
    );

    const totalPages = Math.max(1, Math.ceil(filteredSchools.length / ITEMS_PER_PAGE));
    const visiblePage = Math.min(currentPage, totalPages);
    const paginatedSchools = useMemo(() => {
        const start = (visiblePage - 1) * ITEMS_PER_PAGE;
        return filteredSchools.slice(start, start + ITEMS_PER_PAGE);
    }, [filteredSchools, visiblePage]);

    const setFilter = (column: SchoolColumn, value: string) => {
        setFilters((previous) => ({ ...previous, [column]: value }));
        setCurrentPage(1);
    };

    const clearFilters = () => {
        setFilters(emptyFilters);
        setSearch("");
        setCurrentPage(1);
    };

    const activateRow = (event: KeyboardEvent<HTMLTableRowElement>, school: School) => {
        if (!onRowClick || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onRowClick(school);
    };

    const pageButton =
        "rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink transition hover:border-brand-border-strong hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-focus";
    const navigationButton = `${pageButton} inline-flex h-10 w-10 shrink-0 items-center justify-center`;
    const filterInput =
        "mt-2 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm font-normal text-ink-strong outline-none placeholder:text-ink-subtle focus:border-brand-focus focus:ring-2 focus:ring-brand-muted";

    return (
        <div className="school-directory min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <div className="border-b border-line px-4 py-3">
                <label className="block text-sm font-semibold text-ink">
                    Znajdź szkołę
                    <input
                        type="search"
                        value={search}
                        onChange={(event) => {
                            setSearch(event.target.value);
                            setCurrentPage(1);
                        }}
                        placeholder="Nazwa szkoły, miejscowość lub RSPO…"
                        className={filterInput}
                    />
                </label>
                {onRowClick && (
                    <p className="mt-2 text-xs text-ink-secondary school-card-only">
                        Wyszukaj szkołę i dotknij jej karty, aby ją wybrać.
                    </p>
                )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-3">
                <p className="text-sm text-ink-secondary">
                    Strona <strong className="text-ink-heading">{visiblePage}</strong> z{" "}
                    <strong className="text-ink-heading">{totalPages}</strong>
                    <span className="ml-2 text-ink-muted">({filteredSchools.length} wyników)</span>
                </p>
                <div className="flex max-w-full flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={clearFilters}
                        disabled={!search && !Object.values(filters).some(Boolean)}
                        className={pageButton}
                    >
                        Wyczyść filtry
                    </button>
                    <div
                        className="flex shrink-0 flex-nowrap items-center gap-1"
                        role="group"
                        aria-label="Strony szkół"
                    >
                        <button
                            type="button"
                            aria-label="Pierwsza strona"
                            title="Pierwsza strona"
                            onClick={() => setCurrentPage(1)}
                            disabled={visiblePage === 1}
                            className={navigationButton}
                        >
                            <FaAngleDoubleLeft aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            aria-label="Poprzednia strona"
                            title="Poprzednia strona"
                            onClick={() => setCurrentPage(Math.max(1, visiblePage - 1))}
                            disabled={visiblePage === 1}
                            className={navigationButton}
                        >
                            <FaAngleLeft aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            aria-label="Następna strona"
                            title="Następna strona"
                            onClick={() => setCurrentPage(Math.min(totalPages, visiblePage + 1))}
                            disabled={visiblePage === totalPages}
                            className={navigationButton}
                        >
                            <FaAngleRight aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            aria-label="Ostatnia strona"
                            title="Ostatnia strona"
                            onClick={() => setCurrentPage(totalPages)}
                            disabled={visiblePage === totalPages}
                            className={navigationButton}
                        >
                            <FaAngleDoubleRight aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>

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
                                    className={`px-3 py-3 align-top font-semibold text-ink-strong`}
                                >
                                    <label>
                                        <span>{label}</span>
                                        <input
                                            type="search"
                                            value={filters[key]}
                                            onChange={(event) => setFilter(key, event.target.value)}
                                            className={filterInput}
                                            placeholder="Filtruj…"
                                            aria-label={`Filtruj: ${label}`}
                                        />
                                    </label>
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
                                            <span className="school-card-only">Typ placówki: </span>
                                            {school.type || "Nie podano"}
                                        </td>
                                        <td className="school-table-only hidden px-3 py-3 text-ink-secondary">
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
        </div>
    );
};

export default SchoolsTable;
