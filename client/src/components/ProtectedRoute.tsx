import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import type { Role } from "../types/models";
import { hasAnyRole } from "../utils/authService";

interface ProtectedRouteProps {
    allowedRoles: Role[];
    children: ReactNode;
}

function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
    return hasAnyRole(allowedRoles) ? children : <Navigate to="/login" replace />;
}

export default ProtectedRoute;
