const API_ROOT = "/api/koala";

export const apiEndpoints = {
    sessions: `${API_ROOT}/account/sessions`,
    activeSessions: `${API_ROOT}/account/sessions/active`,
    session: (id: string) => `${API_ROOT}/account/sessions/${id}`,
    deactivateSession: (id: string) => `${API_ROOT}/account/sessions/${id}/deactivate`,
    allSessions: `${API_ROOT}/account/sessions/all`,
    links: `${API_ROOT}/account/links`,
    users: `${API_ROOT}/account/users`,
    teamSeriesSubmissions: (teamId: string, seriesId: string) =>
        `${API_ROOT}/core/tasks/team/${teamId}/etap1series/${seriesId}/submissions`,
    adminReviewConflicts: `${API_ROOT}/core/tasks/review-conflicts`,
    adminTeamSubmissions: (seriesId: string, teamId: string) =>
        `${API_ROOT}/core/tasks/admin/etap1series/${seriesId}/team/${teamId}/submissions`,
    adminReview: (seriesId: string, teamId: string, partId: string, conflict: boolean) =>
        conflict
            ? `${API_ROOT}/core/tasks/review-conflicts/submission/${partId}/team/${teamId}/etap1series/${seriesId}`
            : `${API_ROOT}/core/tasks/admin/etap1series/${seriesId}/team/${teamId}/submissions/${partId}/review`,
    bulkEmails: (group: "schools" | "captains" | "guardians") =>
        `${API_ROOT}/account/emails/${group}`,
    emailsToUsers: `${API_ROOT}/account/emails/users`,
    teams: `${API_ROOT}/account/teams`,
    teamMembers: (teamId: string) => `${API_ROOT}/account/teams/${teamId}/member`,
    teamMember: (teamId: string, memberId: string) =>
        `${API_ROOT}/account/teams/${teamId}/member/${memberId}`,
    teamState: (id: string) => `${API_ROOT}/account/teams/${id}/state`,
    teamGuardian: (teamId: string) => `${API_ROOT}/account/teams/${teamId}/guardian`,
    assignTeamGuardian: (teamId: string, guardianId: string) =>
        `${API_ROOT}/account/teams/${teamId}/manual-add-guardian/${guardianId}`,
    teamRodos: (teamId: string) => `${API_ROOT}/account/teams/${teamId}/rodos`,
    editions: `${API_ROOT}/core/editions`,
    activeEdition: `${API_ROOT}/core/editions/active-edition`,
    subeditions: (editionId: string) => `${API_ROOT}/core/editions/${editionId}/Etap1Series`,
    subedition: (editionId: string, id: string) =>
        `${API_ROOT}/core/editions/${editionId}/Etap1Series/${id}`,
    subeditionAction: (editionId: string, id: string, action: "activate" | "close") =>
        `${API_ROOT}/core/editions/${editionId}/${action}_Etap1Series/${id}`,
    autoCheckProgress: (subeditionId: string) =>
        `${API_ROOT}/core/tasks/Etap1Series/${subeditionId}/autocheck-progress`,
    autoCheck: (subeditionId: string) =>
        `${API_ROOT}/core/tasks/Etap1Series/${subeditionId}/autocheck`,
    competitionTasks: (_editionId: string, subeditionId: string) =>
        `${API_ROOT}/core/tasks/etap1series/${subeditionId}/task_item`,
    competitionTask: (_editionId: string, subeditionId: string, taskId: string) =>
        `${API_ROOT}/core/tasks/etap1series/${subeditionId}/task_item/${taskId}`,
    taskParts: (taskItemId: string) => `${API_ROOT}/core/tasks/task_item/${taskItemId}/task_part`,
    activeTaskItems: `${API_ROOT}/core/tasks/active/task_items`,
    editionTaskFile: (editionId: string) => `${API_ROOT}/core/editions/${editionId}/tasks/file`,
    editionTaskFileWindow: (editionId: string) =>
        `${API_ROOT}/core/editions/${editionId}/tasks/file/window-time`,
    teamTaskSubmission: (taskId: string, teamId: string, subeditionId: string) =>
        `${API_ROOT}/core/tasks/${taskId}/team/${teamId}/Etap1Series/${subeditionId}`,
    rankings: `${API_ROOT}/core/ranking`,
    editionRankings: (editionId: string) => `${API_ROOT}/core/ranking/edition/${editionId}`,
    ranking: (editionId: string, rankingId: string) =>
        `${API_ROOT}/core/ranking/edition/${editionId}/ranking/${rankingId}`,
    rankingSeries: (editionId: string) => `${API_ROOT}/core/editions/${editionId}/Etap1Series`,
    seriesRanking: (seriesId: string, rankingId: string) =>
        `${API_ROOT}/core/ranking/etap1series/${seriesId}/ranking/${rankingId}`,
    generateRanking: (editionId: string, stageId: string) =>
        `${API_ROOT}/core/ranking/edition/${editionId}/generete/${stageId}`,
    generateTotalRanking: (editionId: string) =>
        `${API_ROOT}/core/ranking/edition/${editionId}/etap1-total-ranking`,
    totalRankingPublication: (editionId: string, visible: boolean) =>
        `${API_ROOT}/core/ranking/edition/${editionId}/total-ranking-make-${visible ? "public" : "not-public"}`,
    seriesRankingPublication: (seriesId: string, visible: boolean) =>
        `${API_ROOT}/core/ranking/etap1series/${seriesId}/ranking-make-${visible ? "public" : "not-public"}`,
    rankingData: (rankingId: string, rowId: string) =>
        `${API_ROOT}/core/ranking/ranking/${rankingId}/ranking-data/${rowId}`,
    taskAnswers: (taskId: string) => `${API_ROOT}/core/tasks/${taskId}/corr`,
    taskSubmissions: (taskId: string) => `${API_ROOT}/core/tasks/submissions/${taskId}`,
    taskReviewProgress: (taskId: string) =>
        `${API_ROOT}/core/tasks/task_item/${taskId}/review-progress`,
    taskPendingReviewers: (taskId: string) =>
        `${API_ROOT}/core/tasks/task_item/${taskId}/pending-reviewers`,
    assignReviewers: (subeditionId: string, taskId: string) =>
        `${API_ROOT}/core/tasks/${subeditionId}/assign-reviewers/task_item/${taskId}`,
    updateAssignedReviewer: (subeditionId: string, taskId: string) =>
        `${API_ROOT}/core/tasks/${subeditionId}/updated-assign-reviewer/task_item/${taskId}`,
    reviewerSubmissions: `${API_ROOT}/core/tasks/review/me`,
    reviewerScore: (taskId: string, teamId: string, subeditionId: string) =>
        `${API_ROOT}/core/tasks/review/me/submission/${taskId}/team/${teamId}/Etap1Series/${subeditionId}`,
    schools: `${API_ROOT}/core/schools`,
    posts: `${API_ROOT}/cms/posts`,
    postPin: (id: string, pinned: boolean) =>
        `${API_ROOT}/cms/posts/${id}/${pinned ? "pin" : "unpin"}`,
    sponsors: `${API_ROOT}/cms/sponsors`,
    koalicjants: `${API_ROOT}/cms/koalicjants`,
    staticPages: `${API_ROOT}/cms/static-pages`,
    publicFiles: `${API_ROOT}/cms/public-files`,
} as const;

export const firstPage = "PageNumber=0&PageSize=100";
