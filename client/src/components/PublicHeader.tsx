import { useMemo, useState } from "react";
import type { NavigateFunction } from "react-router-dom";
import { useLocation } from "react-router-dom";
import type { NavigationLink } from "../types/ui";
import { apiEndpoints } from "../utils/apiEndpoints";
import { apiRequestResult } from "../utils/apiFetcher";
import { clearStoredSession, getOrganizationHomePath, getUserRoles } from "../utils/authService";
import ChangeNameModal from "./ChangeNameModal";
import ChangePasswordModal from "./ChangePasswordModal";
import Hamburger from "./Hamburger";
import NavigationIcon from "./NavigationIcon";
import ProfileButton from "./ProfileButton";
import ThemeToggle from "./ThemeToggle";

interface PublicHeaderProps {
    navigate: NavigateFunction;
}

const baseLinks: NavigationLink[] = [
    { label: "Aktualności", path: "/" },
    { label: "Poprzednie zadania", path: "/problems" },
    { label: "Regulamin", path: "/rules" },
    { label: "Historia", path: "/history" },
    { label: "Wyniki I etapu", path: "/rankings" },
    { label: "KOALicjA", path: "/koalicja" },
];

const PublicHeader = ({ navigate }: PublicHeaderProps) => {
    const location = useLocation();
    const [isPasswordOpen, setIsPasswordOpen] = useState(false);
    const [isNameOpen, setIsNameOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const roles = useMemo(() => getUserRoles(), []);
    const isOrganizationUser =
        roles.isAdmin || roles.isEditor || roles.isReviewer || roles.isRodoModerator;
    const isTeamAccount = roles.isCaptain || roles.isGuardian;
    const isCaptain = roles.isCaptain;
    const isGuardian = roles.isGuardian;
    const isLoggedIn = isOrganizationUser || isTeamAccount;
    const organizationHomePath = getOrganizationHomePath(roles);
    const links: NavigationLink[] = isCaptain
        ? [
              ...baseLinks,
              { label: "Drużyna", path: "/captain", separatorBefore: true },
              { label: "Zadania", path: "/captain/tasks" },
          ]
        : isGuardian
          ? [...baseLinks, { label: "Drużyny", path: "/captain", separatorBefore: true }]
          : baseLinks;
    const navigationOptions = links.map((link) => ({
        label: link.label,
        icon: <NavigationIcon path={link.path} />,
        separatorBefore: link.separatorBefore,
        active: location.pathname === link.path,
        onClick: () => navigate(link.path),
    }));

    const logout = async () => {
        if (loggingOut) return;
        setLoggingOut(true);
        await apiRequestResult<boolean>(apiEndpoints.sessions, null, "DELETE", navigate);
        clearStoredSession();
        navigate(isOrganizationUser ? "/admin/login" : "/login");
        setLoggingOut(false);
    };

    return (
        <>
            <header className="site-header sticky top-0 z-40 border-b border-line bg-surface/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="header-layout grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                        <div>
                            <Hamburger
                                options={[
                                    ...navigationOptions,
                                    ...(!isLoggedIn
                                        ? [
                                              {
                                                  label: "Zaloguj",
                                                  icon: <NavigationIcon path="/login" />,
                                                  onClick: () => navigate("/login"),
                                              },
                                          ]
                                        : []),
                                ]}
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate("/")}
                            aria-label="Przejdź na stronę główną"
                            className="rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-focus"
                        >
                            <span className="block text-xl font-bold tracking-tight text-ink-heading">
                                KOALA
                            </span>
                            <span className="hidden text-xs font-semibold text-brand-text sm:block">
                                Kombinatoryka · Algorytmika · Logika
                            </span>
                        </button>
                    </div>

                    <nav
                        aria-label="Główna nawigacja"
                        className="header-shortcuts hidden items-center gap-1"
                    >
                        {links.map((link) => {
                            const isActive = location.pathname === link.path;
                            return (
                                <button
                                    type="button"
                                    key={link.path}
                                    onClick={() => navigate(link.path)}
                                    aria-current={isActive ? "page" : undefined}
                                    className={`rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-brand-focus ${
                                        isActive
                                            ? "bg-brand-soft text-brand-text-strong"
                                            : "text-ink hover:bg-surface-muted hover:text-ink-heading"
                                    }`}
                                >
                                    {link.label}
                                </button>
                            );
                        })}
                    </nav>

                    <div className="flex shrink-0 items-center justify-self-end gap-3">
                        <ThemeToggle />
                        {isLoggedIn ? (
                            <ProfileButton
                                options={[
                                    ...(isTeamAccount
                                        ? [
                                              {
                                                  label: "Panel drużyn",
                                                  onClick: () => navigate("/captain"),
                                              },
                                          ]
                                        : []),
                                    ...(isCaptain
                                        ? [
                                              {
                                                  label: "Panel drużyny",
                                                  onClick: () => navigate("/captain"),
                                              },
                                              {
                                                  label: "Zadania drużyny",
                                                  onClick: () => navigate("/captain/tasks"),
                                              },
                                          ]
                                        : []),
                                    ...(isGuardian
                                        ? [
                                              {
                                                  label: "Panel drużyn",
                                                  onClick: () => navigate("/captain"),
                                              },
                                              {
                                                  label: "Zmień swoje dane",
                                                  onClick: () => setIsNameOpen(true),
                                              },
                                          ]
                                        : []),
                                    ...(isOrganizationUser && organizationHomePath !== "/"
                                        ? [
                                              {
                                                  label: "Panel administracyjny",
                                                  onClick: () => navigate(organizationHomePath),
                                              },
                                          ]
                                        : []),
                                    ...(isLoggedIn
                                        ? [
                                              {
                                                  label: "Zmień hasło",
                                                  onClick: () => setIsPasswordOpen(true),
                                              },
                                          ]
                                        : []),
                                    {
                                        label: "Moje sesje",
                                        onClick: () =>
                                            navigate(
                                                isOrganizationUser ? "/admin/sessions" : "/sessions"
                                            ),
                                    },
                                    {
                                        label: loggingOut ? "Wylogowywanie…" : "Wyloguj",
                                        onClick: () => void logout(),
                                        disabled: loggingOut,
                                    },
                                ]}
                            />
                        ) : (
                            <button
                                type="button"
                                onClick={() => navigate("/login")}
                                className="hidden min-h-10 appearance-none items-center overflow-hidden rounded-xl border-0 bg-brand bg-clip-border px-4 py-2 text-sm font-medium text-ink-inverse shadow-sm transition hover:bg-brand-hover active:bg-brand-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-border-strong lg:inline-flex"
                            >
                                Zaloguj
                            </button>
                        )}
                    </div>
                </div>
            </header>
            <ChangePasswordModal isOpen={isPasswordOpen} onClose={() => setIsPasswordOpen(false)} />
            <ChangeNameModal isOpen={isNameOpen} onClose={() => setIsNameOpen(false)} />
        </>
    );
};

export default PublicHeader;
