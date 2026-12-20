import type { MouseEventHandler, ReactNode } from "react";

interface ButtonProps {
    text: ReactNode;
    icon?: ReactNode;
    onClick?: MouseEventHandler<HTMLButtonElement>;
    type?: "button" | "submit";
    disabled?: boolean;
    className?: string;
    title?: string;
    form?: string;
    variant?: "primary" | "secondary" | "danger" | "warning" | "selected";
}
const variants = {
    primary: "bg-brand text-ink-inverse hover:bg-brand-hover active:bg-brand-active",
    secondary: "bg-surface-subtle text-ink hover:bg-surface-disabled active:bg-surface-active",
    selected:
        "bg-brand-soft text-brand-text-strong ring-1 ring-inset ring-brand-border hover:bg-brand-muted active:bg-brand-muted",
    danger: "bg-danger text-ink-inverse hover:bg-danger-hover active:bg-danger-active",
    warning: "bg-warning text-ink-inverse hover:bg-warning-hover",
};
const Button = ({
    text,
    icon,
    onClick,
    type = "button",
    disabled = false,
    className = "",
    title,
    form,
    variant = "primary",
}: ButtonProps) => (
    <button
        type={type}
        form={form}
        disabled={disabled}
        onClick={onClick}
        title={title}
        className={`inline-flex min-h-10 appearance-none items-center justify-center gap-2 overflow-hidden rounded-xl border-0 bg-clip-border px-4 py-2.5 text-sm font-medium shadow-sm transition ${variants[variant]} disabled:cursor-not-allowed disabled:bg-surface-disabled disabled:text-ink-secondary disabled:shadow-none ${className}`}
    >
        {icon && (
            <span aria-hidden="true" className="shrink-0">
                {icon}
            </span>
        )}
        {text}
    </button>
);

export default Button;
