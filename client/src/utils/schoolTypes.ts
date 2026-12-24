const schoolCategories = [
    { value: "TIER_1", label: "Szkoły podstawowe" },
    { value: "TIER_2", label: "Szkoły ponadpodstawowe" },
];

export const schoolCategoryFilterOptions = [
    { value: "", label: "Wszystkie szkoły" },
    ...schoolCategories,
];

export const schoolCategoryLabel = (tier: string) =>
    schoolCategories.find((category) => category.value === tier)?.label ?? "Nie podano";
