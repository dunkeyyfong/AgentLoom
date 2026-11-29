import { Construction } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../components/common/empty-state.js";

/** Pages of later tasks (runs M1-14, providers M1-15, settings M1-17, templates M3). */
export function ComingSoonRoute() {
  const { t } = useTranslation();
  return (
    <EmptyState icon={<Construction />} title={t("comingSoon.title")} body={t("comingSoon.body")} />
  );
}
