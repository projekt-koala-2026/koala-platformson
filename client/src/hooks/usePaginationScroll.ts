import { useCallback, useEffect, useRef } from "react";

export function usePaginationScroll(loading = false) {
    const paginationRef = useRef<HTMLElement>(null);
    const pending = useRef(false);
    const requestScroll = useCallback(() => {
        pending.current = true;
    }, []);

    useEffect(() => {
        if (!pending.current || loading || !paginationRef.current) return;
        const frame = window.requestAnimationFrame(() => {
            if (!paginationRef.current) return;
            pending.current = false;
            paginationRef.current.scrollIntoView?.({ block: "start", behavior: "instant" });
        });
        return () => window.cancelAnimationFrame(frame);
    });

    return { paginationRef, requestScroll };
}
