import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useState } from "react";
import { FaCheck, FaEdit, FaFilePdf, FaTrash } from "react-icons/fa";
import type { NavigateFunction } from "react-router-dom";
import { usePaginationScroll } from "../hooks/usePaginationScroll";
import type { ApiPublicFile, ManagedFile } from "../types/models";
import { adaptPublicFile } from "../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../utils/apiEndpoints";
import { apiListRequest, resolveApiAssetUrl } from "../utils/apiFetcher";
import Button from "./Button";
import Pagination from "./Pagination";
import SelectListbox from "./SelectListbox";

export interface ImagePickerHandle {
    refresh: () => void;
}
interface ImagePickerProps {
    onSelect: (file: ManagedFile) => void | Promise<void>;
    onEdit?: (file: ManagedFile) => void;
    navigate?: NavigateFunction;
    mode?: "select" | "manage";
    busyId?: string | null;
    allowDocuments?: boolean;
    documentsOnly?: boolean;
    disabled?: boolean;
}
const imageTypes = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

const ImagePicker = forwardRef<ImagePickerHandle, ImagePickerProps>(
    (
        {
            onSelect,
            onEdit,
            navigate,
            mode = "select",
            busyId = null,
            allowDocuments = mode === "manage",
            documentsOnly = false,
            disabled = false,
        },
        ref
    ) => {
        const blocked = disabled || busyId !== null;
        const [files, setFiles] = useState<ApiPublicFile[]>([]);
        const [isLoading, setIsLoading] = useState(true);
        const [hasError, setHasError] = useState(false);
        const [refreshVersion, setRefreshVersion] = useState(0);
        const [search, setSearch] = useState("");
        const [type, setType] = useState("all");
        const [page, setPage] = useState(0);
        const [pageSize, setPageSize] = useState(10);
        const filterId = useId();
        const refresh = () => {
            setIsLoading(true);
            setHasError(false);
            setRefreshVersion((v) => v + 1);
        };
        useImperativeHandle(ref, () => ({ refresh }));

        useEffect(() => {
            let active = true;
            void apiListRequest<ApiPublicFile>(
                `${apiEndpoints.publicFiles}?${firstPage}`,
                null,
                "GET",
                navigate
            ).then((data) => {
                if (!active) return;
                setFiles(data ?? []);
                setHasError(data === null);
                setIsLoading(false);
            });
            return () => {
                active = false;
            };
        }, [navigate, refreshVersion]);

        const visibleFiles = useMemo(() => {
            const terms = search.trim().toLocaleLowerCase("pl").split(/\s+/);
            return files
                .filter((file) => {
                    const extension = file.type.toLowerCase();
                    return (
                        (documentsOnly
                            ? extension === ".pdf"
                            : imageTypes.includes(extension) ||
                              (allowDocuments && extension === ".pdf")) &&
                        (type === "all" ||
                            (type === "images"
                                ? imageTypes.includes(extension)
                                : type === "jpeg"
                                  ? [".jpg", ".jpeg"].includes(extension)
                                  : extension === `.${type}`)) &&
                        terms.every((term) => file.name.toLocaleLowerCase("pl").includes(term))
                    );
                })
                .sort((a, b) => a.name.localeCompare(b.name, "pl") || a.id.localeCompare(b.id));
        }, [files, search, type, allowDocuments, documentsOnly]);
        const currentPage = Math.min(
            page,
            Math.max(0, Math.ceil(visibleFiles.length / pageSize) - 1)
        );
        const options = [
            { value: "all", label: allowDocuments ? "Wszystkie pliki" : "Wszystkie obrazy" },
            ...(allowDocuments
                ? [
                      { value: "images", label: "Wszystkie obrazy" },
                      { value: "pdf", label: "PDF" },
                  ]
                : []),
            { value: "jpeg", label: "JPG / JPEG" },
            { value: "png", label: "PNG" },
            { value: "webp", label: "WebP" },
            { value: "gif", label: "GIF" },
        ];
        const { paginationRef, requestScroll } = usePaginationScroll(isLoading);
        const renderPagination = (position: "top" | "bottom") => (
            <Pagination
                anchorRef={paginationRef}
                onNavigate={requestScroll}
                position={position}
                onPageSize={(size) => {
                    setPageSize(size);
                    setPage(0);
                }}
                label="Strony biblioteki"
                page={currentPage}
                pageSize={pageSize}
                total={visibleFiles.length}
                onPage={setPage}
                disabled={isLoading || blocked}
            />
        );
        return (
            <div className="min-w-0 space-y-4">
                <div
                    className={`grid items-end gap-3 ${documentsOnly ? "" : "sm:grid-cols-[minmax(0,1fr)_12rem]"}`}
                >
                    <label className="block text-sm font-medium text-ink">
                        Szukaj w bibliotece
                        <input
                            type="search"
                            value={search}
                            disabled={blocked}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(0);
                            }}
                            placeholder="Wpisz fragment nazwy…"
                            className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-ink outline-none focus:ring-2 focus:ring-brand-focus"
                        />
                    </label>
                    {!documentsOnly && (
                        <fieldset disabled={blocked} className="min-w-0">
                            <p id={filterId} className="mb-1.5 text-sm font-medium text-ink">
                                Typ pliku
                            </p>
                            <SelectListbox
                                value={type}
                                onChange={(value) => {
                                    setType(value);
                                    setPage(0);
                                }}
                                options={options}
                                ariaLabelledBy={filterId}
                            />
                        </fieldset>
                    )}
                </div>
                {!hasError && renderPagination("top")}
                {isLoading ? (
                    <p role="status" className="py-10 text-center text-sm text-ink-muted">
                        {allowDocuments || documentsOnly
                            ? "Ładowanie plików…"
                            : "Ładowanie obrazów…"}
                    </p>
                ) : hasError ? (
                    <div
                        role="alert"
                        className="app-status-danger rounded-xl border p-6 text-center"
                    >
                        <p className="text-sm">
                            {allowDocuments || documentsOnly
                                ? "Nie udało się pobrać biblioteki plików."
                                : "Nie udało się pobrać biblioteki obrazów."}
                        </p>
                        <button
                            type="button"
                            onClick={refresh}
                            className="mt-3 rounded-lg px-3 py-2 text-sm font-medium text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger-emphasis"
                        >
                            Spróbuj ponownie
                        </button>
                    </div>
                ) : visibleFiles.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-ink-muted">
                        {search || type !== "all"
                            ? "Brak plików pasujących do filtrów."
                            : documentsOnly
                              ? "Brak plików PDF w bibliotece."
                              : allowDocuments
                                ? "Brak plików w bibliotece."
                                : "Brak obrazów w bibliotece."}
                    </p>
                ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                        {visibleFiles
                            .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
                            .map((file) => {
                                const managed = adaptPublicFile(file);
                                const pdf = file.type.toLowerCase() === ".pdf";
                                const busy = busyId === file.id;
                                const preview = (
                                    <span className="relative grid aspect-square w-full place-items-center overflow-hidden bg-surface-muted">
                                        {pdf ? (
                                            <FaFilePdf
                                                aria-hidden="true"
                                                className="text-5xl text-danger-text"
                                            />
                                        ) : (
                                            <img
                                                src={resolveApiAssetUrl(managed.filePath)}
                                                alt=""
                                                loading="lazy"
                                                draggable={false}
                                                className="absolute inset-0 h-full w-full object-contain"
                                            />
                                        )}
                                    </span>
                                );
                                const title = (
                                    <span className="block break-words pt-2 pl-2 pr-2 text-xs font-medium text-ink [overflow-wrap:anywhere]">
                                        {file.name}
                                        <span className="mt-1 block font-bold text-ink-muted">
                                            {file.type.slice(1).toUpperCase()}
                                        </span>
                                    </span>
                                );
                                const description = file.description && (
                                    <span className="mt-1 block max-h-12 overflow-y-auto px-2 text-xs text-ink [overflow-wrap:anywhere]">
                                        {file.description}
                                    </span>
                                );
                                return (
                                    <div
                                        key={file.id}
                                        className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm"
                                    >
                                        {mode === "manage" ? (
                                            <>
                                                <a
                                                    href={resolveApiAssetUrl(managed.filePath)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    aria-label={`Otwórz plik ${file.name}`}
                                                    className="block rounded-t-xl pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-focus"
                                                >
                                                    {preview}
                                                    {title}
                                                    {description}
                                                </a>
                                                <div className="mt-auto flex shrink-0 flex-wrap gap-2 border-t border-line p-2">
                                                    {onEdit && (
                                                        <Button
                                                            text={
                                                                <>
                                                                    Edytuj{" "}
                                                                    <span className="sr-only">
                                                                        {file.name}
                                                                    </span>
                                                                </>
                                                            }
                                                            icon={<FaEdit />}
                                                            className="flex-1"
                                                            disabled={blocked}
                                                            onClick={() => onEdit(managed)}
                                                        />
                                                    )}
                                                    <Button
                                                        text={
                                                            <>
                                                                <span aria-hidden="true">
                                                                    {busy ? "Usuwanie…" : "Usuń"}
                                                                </span>
                                                                <span className="sr-only">{`Usuń ${pdf ? "plik" : "obraz"} ${file.name}`}</span>
                                                            </>
                                                        }
                                                        icon={<FaTrash />}
                                                        variant="danger"
                                                        className="flex-1"
                                                        disabled={blocked}
                                                        onClick={() => void onSelect(managed)}
                                                    />
                                                </div>
                                            </>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={blocked}
                                                aria-label={`Wybierz ${pdf ? "plik" : "obraz"} ${file.name}`}
                                                onClick={() =>
                                                    void onSelect(
                                                        pdf ? { ...managed, type: ".pdf" } : managed
                                                    )
                                                }
                                                className="group block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-focus disabled:opacity-40"
                                            >
                                                <span className="relative block">
                                                    {preview}
                                                    <span className="absolute right-2 top-2 rounded-full bg-brand p-2 text-ink-inverse">
                                                        <FaCheck aria-hidden="true" />
                                                    </span>
                                                </span>
                                                {title}
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                    </div>
                )}
                {!hasError && renderPagination("bottom")}
            </div>
        );
    }
);
ImagePicker.displayName = "ImagePicker";
export default ImagePicker;
