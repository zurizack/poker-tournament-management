import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { MirroredGlyph } from "../components/MirroredGlyph";

export function NotFoundPage() {
  const { t } = useLanguage();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-4 text-center text-slate-100">
      <h1 className="text-2xl font-bold">{t("notFound.title")}</h1>
      <p className="max-w-sm text-sm text-slate-400">{t("notFound.message")}</p>
      <Link to="/" className="mt-2 text-slate-400 hover:text-slate-200">
        <MirroredGlyph>←</MirroredGlyph> {t("notFound.backHome")}
      </Link>
    </div>
  );
}
