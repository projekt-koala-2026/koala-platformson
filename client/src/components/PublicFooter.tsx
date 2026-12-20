import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ApiSponsor, Sponsor } from "../types/models";
import { adaptSponsor } from "../utils/apiAdapters";
import { apiEndpoints, firstPage } from "../utils/apiEndpoints";
import { apiListRequest, resolveApiAssetUrl } from "../utils/apiFetcher";
import { sponsorGroups } from "../utils/sponsorTypes";
import FooterLogoStrip from "./FooterLogoStrip";

const PublicFooter = ({ showSponsors = true }: { showSponsors?: boolean }) => {
    const navigate = useNavigate();
    const [sponsors, setSponsors] = useState<Sponsor[]>([]);

    useEffect(() => {
        if (!showSponsors) return;
        let active = true;
        void apiListRequest<ApiSponsor>(
            `${apiEndpoints.sponsors}?${firstPage}`,
            null,
            "GET",
            navigate
        ).then((data) => {
            if (active && data)
                setSponsors(data.filter((sponsor) => sponsor.isVisible).map(adaptSponsor));
        });
        return () => {
            active = false;
        };
    }, [navigate, showSponsors]);

    return (
        <footer className="mt-auto w-full border-t border-line bg-surface">
            <div className="mx-auto max-w-6xl px-4 py-2 sm:px-6">
                {showSponsors && sponsors.length > 0 && (
                    <div className="space-y-2">
                        {sponsorGroups.map(({ type, title }) => {
                            const items = sponsors.filter((sponsor) => sponsor.type === type);
                            if (!items.length) return null;
                            const prominent = type !== "sponsor";
                            const headingId = `footer-${type}-heading`;
                            return (
                                <section
                                    key={type}
                                    aria-labelledby={headingId}
                                    className="min-w-0 px-2.5 py-1.5"
                                >
                                    <h2
                                        id={headingId}
                                        className={`text-center text-xs uppercase leading-4 tracking-wide ${prominent ? "font-bold text-ink-heading" : "font-semibold text-ink-muted"}`}
                                    >
                                        {title}
                                    </h2>
                                    <FooterLogoStrip title={title}>
                                        {items.map((sponsor) => {
                                            const LogoContainer = sponsor.websiteUrl ? "a" : "div";
                                            return (
                                                <LogoContainer
                                                    key={sponsor.id}
                                                    href={sponsor.websiteUrl || undefined}
                                                    target={
                                                        sponsor.websiteUrl ? "_blank" : undefined
                                                    }
                                                    rel={
                                                        sponsor.websiteUrl
                                                            ? "noopener noreferrer"
                                                            : undefined
                                                    }
                                                    title={sponsor.description || sponsor.name}
                                                    className={`flex shrink-0 items-center justify-center overflow-hidden rounded-md p-1.5 transition hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-focus ${sponsor.logoUrl ? "bg-white" : "bg-surface-muted"} ${prominent ? "h-12 w-28 sm:w-32" : "h-10 w-24 sm:w-28"}`}
                                                >
                                                    {sponsor.logoUrl ? (
                                                        <img
                                                            src={resolveApiAssetUrl(
                                                                sponsor.logoUrl
                                                            )}
                                                            alt={sponsor.name}
                                                            loading="lazy"
                                                            draggable={false}
                                                            className="block h-full w-full min-w-0 object-contain"
                                                        />
                                                    ) : (
                                                        <span className="line-clamp-2 break-words text-center text-xs font-medium leading-4 text-ink [overflow-wrap:anywhere]">
                                                            {sponsor.name}
                                                        </span>
                                                    )}
                                                </LogoContainer>
                                            );
                                        })}
                                    </FooterLogoStrip>
                                </section>
                            );
                        })}
                    </div>
                )}
                <p
                    className={`${showSponsors && sponsors.length > 0 ? "mt-1.5" : ""} text-center text-xs text-ink-muted`}
                >
                    © {new Date().getFullYear()} KOALA — Wielkopolski konkurs grup szkolnych.
                </p>
            </div>
        </footer>
    );
};

export default PublicFooter;
