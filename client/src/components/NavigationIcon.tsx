import type { IconType } from "react-icons";
import {
    FaCalendarAlt,
    FaClipboardCheck,
    FaClipboardList,
    FaEnvelope,
    FaFileArchive,
    FaFileSignature,
    FaHandshake,
    FaHistory,
    FaHome,
    FaLayerGroup,
    FaLink,
    FaRegImages,
    FaRegNewspaper,
    FaSchool,
    FaSignInAlt,
    FaTasks,
    FaTrophy,
    FaUserCheck,
    FaUserCog,
    FaUserFriends,
    FaUserShield,
    FaUsers,
} from "react-icons/fa";

// Sidebar icons by route. To change one, update its import and the entry below.
// Catalog: https://react-icons.github.io/react-icons/icons/fa/
const icons: Record<string, IconType> = {
    "/": FaRegNewspaper,
    "/problems": FaFileArchive,
    "/rules": FaClipboardList,
    "/history": FaHistory,
    "/rankings": FaTrophy,
    "/koalicja": FaUserFriends,
    "/captain": FaUsers,
    "/captain/tasks": FaTasks,
    "/login": FaSignInAlt,

    "/admin": FaHome,
    "/admin/users": FaUserCog,
    "/admin/emails": FaEnvelope,
    "/admin/editions": FaCalendarAlt,
    "/admin/subeditions": FaLayerGroup,
    "/admin/competition-tasks": FaTasks,
    "/admin/review-assignments": FaUserCheck,
    "/admin/reviews": FaClipboardCheck,
    "/admin/review-corrections": FaClipboardCheck,
    "/admin/rankings": FaTrophy,
    "/admin/posts": FaRegNewspaper,
    "/admin/history": FaHistory,
    "/admin/rules": FaClipboardList,
    "/admin/sponsors": FaHandshake,
    "/admin/koalicjants": FaUserFriends,
    "/admin/problems": FaFileArchive,
    "/admin/images": FaRegImages,
    "/admin/schools": FaSchool,
    "/admin/teams": FaUsers,
    "/admin/guardians": FaUserShield,
    "/admin/rodos": FaFileSignature,
};

export default function NavigationIcon({ path }: { path: string }) {
    const Icon = icons[path] ?? FaLink;
    return <Icon className="h-4 w-4" aria-hidden="true" focusable="false" />;
}
