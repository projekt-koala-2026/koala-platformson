import type { ApiTaskPart } from "../types/models";

const partNameOrder = new Intl.Collator("pl", { numeric: true, sensitivity: "base" });

export const sortTaskParts = (parts: readonly ApiTaskPart[] | null | undefined): ApiTaskPart[] =>
    [...(parts ?? [])].sort((a, b) => partNameOrder.compare(a.name.trim(), b.name.trim()));
