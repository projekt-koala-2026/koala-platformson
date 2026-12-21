import type { Sponsor } from "../types/models";
import { resolveApiAssetUrl } from "../utils/apiFetcher";

export default function SponsorLogo({
    sponsor,
    className = "",
}: {
    sponsor: Sponsor;
    className?: string;
}) {
    const light = sponsor.logoLightUrl || sponsor.logoDarkUrl || sponsor.logoUrl;
    const dark = sponsor.logoDarkUrl || sponsor.logoLightUrl || sponsor.logoUrl;
    if (!light)
        return (
            <span className="line-clamp-2 break-words text-center text-xs text-ink">
                {sponsor.name}
            </span>
        );
    const imageClass = `h-full w-full object-contain ${className}`;
    if (light === dark)
        return (
            <img
                src={resolveApiAssetUrl(light)}
                alt={sponsor.name}
                loading="lazy"
                draggable={false}
                className={imageClass}
            />
        );
    return (
        <>
            <img
                src={resolveApiAssetUrl(light)}
                alt={sponsor.name}
                loading="lazy"
                draggable={false}
                className={`sponsor-logo-light ${imageClass}`}
            />
            <img
                src={resolveApiAssetUrl(dark)}
                alt={sponsor.name}
                loading="lazy"
                draggable={false}
                className={`sponsor-logo-dark ${imageClass}`}
            />
        </>
    );
}
