export type Role =
    | "ORGANIZATION_ADMIN"
    | "ORGANIZATION_EDITOR"
    | "ORGANIZATION_REVIEWER"
    | "ORGANIZATION_RODO_MODERATOR"
    | "TEAM_CAPTAIN"
    | "TEAM_GUARDIAN";

export interface ApiSession {
    sessionId: string;
    userId: string;
    state: string;
    createdAt: string;
    updatedAt: string;
    expiresAt: string;
}

export interface User {
    id: string;
    email: string;
    roles: Role[];
    nameFirst?: string | null;
    nameLast?: string | null;
    censored?: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
}
export interface SessionUser {
    id: string;
    nameFirst?: string | null;
    nameLast?: string | null;
    email?: string;
    censored?: boolean;
    roles: Role[];
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiEdition {
    id: string;
    name: string;
    state: "ACTIVE" | "INACTIVE" | "CLOSED" | string;
    teamRegisterOpen: string;
    teamRegisterClose: string;
    createdAt: string;
    updatedAt: string;
    version: number;
    hasTaskFile?: boolean;
    taskFileTimeWindowOpen?: string | null;
    taskFileTimeWindowClose?: string | null;
}

export interface ApiTaskPart {
    id: string;
    taskItemId: string;
    name: string;
    description: string;
    maxSubmissionLength: number;
    createdAt: string;
    updatedAt: string;
    version: number;
    taskAnswerDtos: ApiTaskAnswer[] | null;
}
export interface ApiTaskItem {
    id: string;
    etap1SeriesId: string;
    name: string;
    isPrimarySchoolTask: boolean;
    isSecondarySchoolTask: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
    taskPartDtos: ApiTaskPart[] | null;
}
export interface ApiTaskPartSubmission {
    teamId: string;
    taskItemId: string;
    taskPartId: string;
    submission: string;
    createdAt: string;
    updatedAt: string;
    version: number;
    reviewer1Id: string | null;
    reviewer2Id: string | null;
    autoReviewState: boolean | null;
    review1Score: boolean | null;
    review2Score: boolean | null;
}

export interface ApiAdminTaskReview {
    etap1SeriesId: string;
    teamId: string;
    taskItemId: string;
    taskPartId: string;
    taskName: string;
    taskPartName: string;
    taskPartDescription: string;
    submission: string | null;
    updatedAt: string | null;
    version: number | null;
    reviewer1Id: string | null;
    reviewer2Id: string | null;
    review1Score: boolean | null;
    review2Score: boolean | null;
    autoReviewState: boolean | null;
    state: "UNANSWERED" | "SUBMITTED" | "CONFLICT" | "PASS" | "FAIL";
}

export interface ApiSubedition {
    id: string;
    editionId: string;
    name: string;
    answerOpen: string;
    answerClose: string;
    state: "ACTIVE" | "INACTIVE" | "CLOSED";
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiTaskAnswer {
    id: string;
    taskPartId: string;
    answer: string;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiRanking {
    rankingId: string;
    editionId: string | null;
    etap1SeriesId: string | null;
    name: string;
    isPublic: boolean;
    tier: "TIER_1" | "TIER_2" | string;
    createdAt: string;
    updatedAt: string;
    version: number;
}
export interface ApiRankingData {
    schoolName?: string | null;
    schoolCity?: string | null;
    id: string;
    rankingId: string;
    teamName: string;
    hasQualifiedToNextEtap: boolean;
    pointsAchived: number | null;
    isPointsCensored?: boolean;
    teamId?: string | null;
    pointsMax: number;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiPost {
    id: string;
    editionId: string;
    name: string;
    contentJson: string;
    createdAt: string;
    updatedAt: string;
    isVisible: boolean;
    isPinned?: boolean;
    version: number;
}

export interface ApiSponsor {
    id: string;
    name: string;
    contentJson: string;
    isVisible: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiKoalicjant {
    id: string;
    nameFirst: string;
    nameLast: string;
    contentJson: string;
    isVisible: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiStaticPage {
    id: string;
    name: string;
    contentJson: string;
    updatedAt: string;
    version: number;
}

export interface ApiTeamMember {
    teamMemberId: string;
    teamId: string;
    nameFist: string;
    nameLast: string;
    rodoState: RodoState;
    rodoVersion: number | null;
    rodoCreatedAt: string | null;
    rodoUpdatedAt: string | null;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiTeamJoinCode {
    joinCode: string;
    createdAt: string;
    updatedAt: string;
    expiresAt: string;
}

export type ApiTeamCaptain = {
    id: string;
    nameFirst: string;
    nameLast: string;
    email: string;
    censored: boolean;
    roles: Role[];
    createdAt: string;
    updatedAt: string;
    version: number;
};

export type ApiTeam = {
    id: string;
    editionId: string;
    schoolId: string;
    name: string;
    tier: string;
    isCensored: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
    teamCaptain: ApiTeamCaptain | null;
    teamGuardian: ApiTeamCaptain | null;
    teamMembers: ApiTeamMember[];
    joinCode: ApiTeamJoinCode | null;
};
/*export type ApiAdminTeam = Omit<
    ApiTeam,
    "teamCaptain" | "teamGuardian" | "teamMembers" | "joinCode"
>;*/

export interface ApiAdminTeam {
    id: string;
    editionId: string;
    schoolId: string;
    name: string;
    tier: string;
    isCensored: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiTeamUser {
    id: string;
    nameFirst: string;
    nameLast: string;
    email: string;
    censored: boolean;
    roles: Role[];
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiNamedTeamMember {
    teamMemberId: string;
    teamId: string;
    // Backend currently exposes the property with this typo.
    nameFist: string;
    nameLast: string;
    rodoState: RodoState;
    rodoVersion: number | null;
    rodoCreatedAt: string | null;
    rodoUpdatedAt: string | null;
    createdAt: string;
    updatedAt: string;
    version: number;
}

export interface ApiTeamDetails {
    id: string;
    editionId: string;
    schoolId: string;
    name: string;
    tier: string;
    isCensored: boolean;
    createdAt: string;
    updatedAt: string;
    version: number;
    teamCaptain: ApiTeamUser | null;
    teamGuardian: ApiTeamUser | null;
    teamMembers: ApiNamedTeamMember[];
    joinCode: ApiTeamJoinCode | null;
}

export type RodoState = "RODO_NONE" | "RODO_UNVERIFIED" | "RODO_ACCEPTED" | "RODO_REJECTED";

export interface Team {
    id: string;
    teamName?: string;
    name1?: string;
    name2?: string;
    name3?: string;
    name4?: string;
    schoolRSPO?: number;
}
export interface TeamPayload {
    id?: string;
    teamName: string;
    name1: string;
    name2: string;
    name3: string;
    name4: string;
    schoolRSPO: number;
}
export interface ApiSchool {
    id: string;
    nameFull: string;
    nameShort: string;
    state: string;
    city: string;
    road: string;
    building: string;
    rspo: string;
    type: string;
    tier: string;
    email: string;
    createdAt: string;
    updatedAt: string;
    version: number;
}
export interface School {
    id?: string;
    rspo: number;
    name: string;
    nameShort?: string;
    state: string;
    city: string;
    type: string;
    tier: string;
    addres: string;
    createdAt: string;
    updatedAt: string;
}
export interface Edition {
    id: string;
    title: string;
    startDate: string;
    endDate: string;
    state: ApiEdition["state"];
    createdAt: string;
    updatedAt: string;
    version: number;
}
export interface Post {
    id: string;
    title: string;
    markdownBody: string;
    editionId: string;
    createdAt: string;
    updatedAt: string;
    isVisible: boolean;
    isPinned?: boolean;
}
export type SponsorType = "organizer" | "sponsor" | "patron";
export interface Sponsor {
    logoLightUrl?: string;
    logoDarkUrl?: string;
    id: string;
    name: string;
    websiteUrl: string;
    logoUrl?: string;
    description?: string;
    isVisible: boolean;
    createdAt: string;
    updatedAt: string;
    type: SponsorType;
}
export interface Koalicjant {
    id: string;
    name: string;
    profilePicture: string;
    description?: string;
    isVisible: boolean;
    createdAt: string;
    updatedAt: string;
}
export interface ManagedFile {
    type?: string;
    id: string;
    title: string;
    filePath: string;
    url?: string;
    description?: string;
    createdAt?: string;
}
export interface ApiPublicFile {
    id: string;
    name: string;
    description?: string | null;
    path: string;
    type: string;
    createdAt: string;
    version: number;
}
export interface ProblemFile {
    id: string;
    libraryFileId?: string;
    title: string;
    fileName: string;
    url: string;
    description?: string;
}
export type ProblemsByEdition = Record<string, Record<string, ProblemFile[]>>;
export interface MarkdownStaticPage {
    markdownBody: string;
}
export interface UserRoles {
    isAdmin: boolean;
    isEditor: boolean;
    isReviewer: boolean;
    isRodoModerator: boolean;
    isGuardian: boolean;
    isCaptain: boolean;
}
