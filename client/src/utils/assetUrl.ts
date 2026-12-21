export const isValidAssetUrl = (value: string): boolean => {
    try {
        if (value.startsWith("/api/koala/content/")) {
            const base = "https://koala.invalid";
            const url = new URL(value, base);
            return (
                url.origin === base &&
                url.pathname.startsWith("/api/koala/content/") &&
                !/[\s\\]/.test(value)
            );
        }
        return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
        return false;
    }
};
