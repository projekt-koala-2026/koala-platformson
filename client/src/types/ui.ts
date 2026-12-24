import type { ReactNode } from "react";

export interface NavigationOption {
    label: string;
    icon?: ReactNode;
    onClick: () => void | Promise<void>;
    disabled?: boolean;
}

export interface NavigationLink {
    label: string;
    path: string;
    /** Draw a sidebar separator above this link (except when it is first). */
    separatorBefore?: boolean;
}

export interface ModalProps {
    scrollBody?: boolean;
    children: ReactNode;
    isOpen: boolean;
    onClose: () => void;
    title: string;
    maxWidth?: "md" | "lg" | "xl";
    footer?: ReactNode;
}
