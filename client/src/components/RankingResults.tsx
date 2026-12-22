import type { Ref } from "react";
import { FaEdit, FaExclamationCircle, FaTrash } from "react-icons/fa";
import type { ApiRankingData } from "../types/models";
import Button from "./Button";
import Pagination from "./Pagination";

export default function RankingResults({
    paginationRef,
    onNavigate,
    rows,
    total,
    page,
    onPage,
    pageSize = 20,
    onPageSize,
    onEdit,
    onDelete,
    disabled = false,
}: {
    paginationRef?: Ref<HTMLElement>;
    onNavigate?: () => void;
    rows: ApiRankingData[];
    total: number;
    page: number;
    onPage: (page: number) => void;
    pageSize?: number;
    onPageSize: (size: number) => void;
    onEdit?: (row: ApiRankingData) => void;
    onDelete?: (row: ApiRankingData) => void;
    disabled?: boolean;
}) {
    const renderPagination = (position: "top" | "bottom") => (
        <Pagination
            anchorRef={paginationRef}
            onNavigate={onNavigate}
            position={position}
            onPageSize={onPageSize}
            label="Strony wyników"
            page={page}
            pageSize={pageSize}
            total={total}
            visibleCount={rows.length}
            onPage={onPage}
            disabled={disabled}
            className={position === "top" ? "mb-4" : "mt-4"}
        />
    );
    return (
        <>
            {renderPagination("top")}
            {!rows.length ? (
                <p className="rounded-xl border border-dashed border-line-strong p-6 text-center text-ink-muted">
                    Brak pozycji w rankingu.
                </p>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-surface-muted text-ink-secondary">
                            <tr>
                                <th className="px-4 py-3">Lp.</th>
                                <th className="px-4 py-3">Drużyna</th>
                                <th className="px-4 py-3">Szkoła</th>
                                <th className="px-4 py-3">Miejscowość</th>
                                <th className="px-4 py-3 text-right">Punkty</th>
                                <th className="px-4 py-3">Awans do kolejnego etapu</th>
                                {onEdit && <th className="px-4 py-3">Akcje</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, i) => (
                                <tr key={row.id} className="border-t border-line">
                                    <td className="px-4 py-3">{page * pageSize + i + 1}</td>
                                    <td className="break-words px-4 py-3 font-medium text-ink-heading">
                                        {row.teamName}
                                    </td>
                                    <td className="min-w-40 break-words px-4 py-3">
                                        {row.schoolName || "—"}
                                    </td>
                                    <td className="break-words px-4 py-3">
                                        {row.schoolCity || "—"}
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right">
                                        {row.pointsAchived === null ||
                                        (!onEdit && row.isPointsCensored) ? (
                                            <span className="text-ink-muted">
                                                {row.teamId && (
                                                    <FaExclamationCircle
                                                        className="mr-1 inline text-warning-text"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                Ukryte
                                            </span>
                                        ) : (
                                            <>
                                                {row.pointsAchived} / {row.pointsMax}
                                                {row.isPointsCensored && (
                                                    <span className="block text-xs text-ink-muted">
                                                        Ukryte publicznie
                                                    </span>
                                                )}
                                            </>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        {row.hasQualifiedToNextEtap ? (
                                            <span className="font-semibold text-brand-text">
                                                Tak
                                            </span>
                                        ) : (
                                            "—"
                                        )}
                                    </td>
                                    {onEdit && (
                                        <td className="px-4 py-3">
                                            <div className="flex gap-2">
                                                <Button
                                                    text="Edytuj"
                                                    icon={<FaEdit />}
                                                    disabled={disabled}
                                                    onClick={() => onEdit(row)}
                                                />
                                                <Button
                                                    variant="danger"
                                                    text="Usuń"
                                                    icon={<FaTrash />}
                                                    disabled={disabled}
                                                    onClick={() => onDelete?.(row)}
                                                />
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {renderPagination("bottom")}
        </>
    );
}
