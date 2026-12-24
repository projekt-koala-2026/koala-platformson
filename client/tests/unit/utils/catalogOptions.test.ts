import { describe, expect, it } from "vitest";
import { apiEndpoints } from "../../../src/utils/apiEndpoints";
import { schoolCategoryFilterOptions } from "../../../src/utils/schoolTypes";
import {
    sponsorFilterTypeOptions,
    sponsorGroups,
    sponsorTypeOptions,
} from "../../../src/utils/sponsorTypes";

describe("options and API route builders", () => {
    it("provides the unfiltered choice and the two contest school categories", () => {
        expect(schoolCategoryFilterOptions).toEqual([
            { value: "", label: "Wszystkie szkoły" },
            { value: "TIER_1", label: "Szkoły podstawowe" },
            { value: "TIER_2", label: "Szkoły ponadpodstawowe" },
        ]);
    });

    it("keeps sponsor types, filters and public group labels aligned", () => {
        expect(sponsorTypeOptions.map(({ value }) => value)).toEqual([
            "organizer",
            "sponsor",
            "patron",
        ]);
        expect(sponsorFilterTypeOptions.map(({ value }) => value)).toEqual([
            "organizer",
            "sponsor",
            "patron",
            "all",
        ]);
        expect(sponsorGroups.map(({ type }) => type)).toEqual(
            sponsorTypeOptions.map(({ value }) => value)
        );
    });

    it("encodes dynamic identifiers in nested task routes", () => {
        expect(apiEndpoints.adminReview("series 1", "team/a", "part?x", true)).toContain(
            "/review-conflicts/submission/part?x/team/team/a/etap1series/series 1"
        );
        expect(apiEndpoints.teamMember("team-1", "member-2")).toBe(
            "/api/koala/account/teams/team-1/member/member-2"
        );
    });
});
