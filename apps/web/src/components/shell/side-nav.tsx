import { History, LayoutTemplate, Plug, Settings, Workflow } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";
import { cn } from "../../lib/cn.js";
import { Tooltip } from "../ui/tooltip.js";

const ITEMS = [
  { to: "/workflows", key: "workflows", icon: Workflow },
  { to: "/runs", key: "runs", icon: History },
  { to: "/templates", key: "templates", icon: LayoutTemplate },
  { to: "/providers", key: "providers", icon: Plug },
  { to: "/settings", key: "settings", icon: Settings },
] as const;

/** Left icon rail, 56 px (§4). */
export function SideNav() {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t("nav.label")}
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border bg-bg-subtle py-2"
    >
      <span
        className="mb-2 flex size-8 items-center justify-center rounded-card bg-accent font-bold text-accent-fg"
        aria-hidden
      >
        A
      </span>
      {ITEMS.map(({ to, key, icon: Icon }) => (
        <Tooltip key={key} content={t(`nav.${key}`)} side="right">
          <NavLink
            to={to}
            aria-label={t(`nav.${key}`)}
            data-testid={`nav-${key}`}
            className={({ isActive }) =>
              cn(
                "flex size-10 items-center justify-center rounded-card text-fg-muted hover:bg-bg-elevated hover:text-fg",
                isActive && "bg-bg-elevated text-accent shadow-card",
              )
            }
          >
            <Icon className="size-5" />
          </NavLink>
        </Tooltip>
      ))}
    </nav>
  );
}
