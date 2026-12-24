import type {
    ApiEdition,
    ApiKoalicjant,
    ApiPost,
    ApiPublicFile,
    ApiSchool,
    ApiSponsor,
    ApiStaticPage,
    Edition,
    Koalicjant,
    ManagedFile,
    Post,
    ProblemsByEdition,
    School,
    Sponsor,
} from "../types/models";

const parseContent = (contentJson: string): Record<string, unknown> => {
    try {
        const value: unknown = JSON.parse(contentJson);
        return typeof value === "object" && value !== null
            ? (value as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
};

const stringField = (value: unknown) => (typeof value === "string" ? value : "");

export const homePageName = "HOME_PAGE";
export const homePageDescription = "Wpisy dotyczące bieżącej edycji konkursu KOALA.";
export const defaultHomeKoalaSrc = `${import.meta.env.BASE_URL}images/koala/koala_mis.webp`;

export const homePageKoalaPath = (page: ApiStaticPage) => {
    const path = stringField(parseContent(page.contentJson).koala_image_path);
    return /^\/api\/koala\/content\/[\w-]+\.(?:jpe?g|png|webp|gif)$/i.test(path) ? path : null;
};

export const homePageWithKoala = (page: ApiStaticPage, path: string | null) => {
    const content = parseContent(page.contentJson);
    return JSON.stringify({
        ...(Array.isArray(content) ? {} : content),
        version: stringField(content.version).trim() ? content.version : "1",
        body_pl: stringField(content.body_pl).trim() ? content.body_pl : homePageDescription,
        koala_image_path: path,
    });
};

export const staticPageMarkdown = (page: ApiStaticPage | undefined) => {
    if (!page) return "";
    const content = parseContent(page.contentJson);
    return (
        stringField(content.body_pl) ||
        stringField(content.markdownBody) ||
        stringField(content.content)
    );
};

export const adaptPublicFile = (file: ApiPublicFile): ManagedFile => ({
    id: file.id,
    title: file.name,
    filePath: `/api/koala/content/${file.path}`,
    description: file.description ?? undefined,
    createdAt: file.createdAt,
});

export const staticPageProblems = (page: ApiStaticPage | undefined): ProblemsByEdition => {
    if (!page) return {};
    const content = parseContent(page.contentJson);
    const nested = content.problemsByEdition;
    if (typeof nested === "object" && nested !== null) return nested as ProblemsByEdition;
    const serialized =
        stringField(content.body_pl) ||
        stringField(content.markdownBody) ||
        stringField(content.content);
    if (!serialized) return {};
    try {
        const parsed: unknown = JSON.parse(serialized);
        return typeof parsed === "object" && parsed !== null ? (parsed as ProblemsByEdition) : {};
    } catch {
        return {};
    }
};

export const adaptEdition = (edition: ApiEdition): Edition => ({
    id: edition.id,
    title: edition.name,
    startDate: edition.teamRegisterOpen,
    endDate: edition.teamRegisterClose,
    state: edition.state,
    createdAt: edition.createdAt,
    updatedAt: edition.updatedAt,
    version: edition.version,
});

export const adaptSchool = (school: ApiSchool): School => ({
    id: school.id,
    rspo: Number(school.rspo),
    name: school.nameFull,
    nameShort: school.nameShort,
    state: school.state,
    city: school.city,
    type: school.type,
    tier: school.tier,
    addres: [school.road, school.building].filter(Boolean).join(" "),
    createdAt: school.createdAt,
    updatedAt: school.updatedAt,
});

export const adaptPost = (post: ApiPost): Post => {
    const content = parseContent(post.contentJson);
    return {
        id: post.id,
        editionId: post.editionId,
        title: stringField(content.title_pl) || post.name,
        markdownBody:
            stringField(content.body_pl) ||
            stringField(content.markdownBody) ||
            stringField(content.content) ||
            post.contentJson,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        isVisible: post.isVisible,
        isPinned: post.isPinned === true,
    };
};

export const adaptSponsor = (sponsor: ApiSponsor): Sponsor => {
    const content = parseContent(sponsor.contentJson);
    return {
        id: sponsor.id,
        name: sponsor.name,
        websiteUrl: stringField(content.sponsor_web_url) || stringField(content.websiteUrl),
        logoLightUrl: stringField(content.sponsor_logo_image_url_light_theme) || undefined,
        logoDarkUrl: stringField(content.sponsor_logo_image_url_dark_theme) || undefined,
        logoUrl:
            stringField(content.sponsor_logo_image_url) ||
            stringField(content.logoUrl) ||
            undefined,
        description: stringField(content.body_pl) || stringField(content.description) || undefined,
        isVisible: sponsor.isVisible,
        createdAt: sponsor.createdAt,
        updatedAt: sponsor.updatedAt,
        type:
            content.sponsor_type === "organizer" || content.sponsor_type === "patron"
                ? content.sponsor_type
                : "sponsor",
    };
};

export const adaptKoalicjant = (person: ApiKoalicjant): Koalicjant => {
    const content = parseContent(person.contentJson);
    return {
        id: person.id,
        name: `${person.nameFirst} ${person.nameLast}`.trim(),
        profilePicture:
            stringField(content.koalicjant_profile_image_url) ||
            stringField(content.profilePicture),
        description:
            stringField(content.body_pl) ||
            stringField(content.description) ||
            stringField(content.markdownBody),
        isVisible: person.isVisible,
        createdAt: person.createdAt,
        updatedAt: person.updatedAt,
    };
};
