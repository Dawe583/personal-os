import type { ReactNode } from "react";
import { ArrowRight, BookOpen, NotePencil, PencilSimple, Plus } from "@/components/icons";
import { Card } from "@/components/ui/primitives";
import { formatRelativeTime } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import type { Note } from "@/lib/types";
import { FolioPrint } from "./FolioPrint";
import { noteExcerpt, type LibraryView } from "./library";
import type { TemplateId } from "./templates";

interface DeskProps {
  note?: Note;
  view: LibraryView;
  empty: boolean;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onCreate: () => void;
  onTemplate: (id: TemplateId) => void;
  templates: { id: TemplateId; icon: ReactNode; label: string }[];
}

/** A read-only desk. Nothing is selected, fetched or created until an action is pressed. */
export function NoteDesk({ note, view, empty, onOpen, onEdit, onCreate, templates, onTemplate }: DeskProps) {
  const t = useT();
  const locale = useLocale();
  const caption = view.order === "title" ? t("notes.folio.first")
    : view.order === "default" && view.query.trim() ? t("notes.folio.best") : t("notes.folio.latest");
  return (
    <div className="folio-desk" data-testid="note-desk">
      <section className="folio-cover">
        <FolioPrint />
        <div className="folio-cover-copy">
          <p className="folio-kicker">
            <BookOpen weight="duotone" aria-hidden />
            {note ? caption : t("notes.folio.library")}
          </p>
          <h2>{note ? note.title.trim() || t("notes.untitled") : t(empty ? "notes.empty" : "notes.noResults")}</h2>
          <p className="folio-description">{note ? noteExcerpt(note) || t("notes.emptyBody") : t(empty ? "notes.emptyHint" : "notes.folio.tryAnother")}</p>
          {note && <time dateTime={note.updatedAt}>{formatRelativeTime(locale, note.updatedAt)}</time>}
          <div className="folio-cover-actions">
            {note ? (
              <>
                <button type="button" onClick={() => onOpen(note.id)}>{t("common.open")}<ArrowRight aria-hidden weight="bold" /></button>
                <button type="button" onClick={() => onEdit(note.id)}><PencilSimple aria-hidden />{t("common.edit")}</button>
              </>
            ) : <button type="button" onClick={onCreate}><Plus aria-hidden />{t("notes.blank")}</button>}
          </div>
        </div>
      </section>
      <Card className="folio-templates">
        <h2><NotePencil aria-hidden weight="duotone" />{t("notes.newFromTemplate")}</h2>
        <div>
          {templates.map((item) => (
            <button type="button" key={item.id} onClick={() => onTemplate(item.id)}>
              <span className="folio-sample" data-kind={item.id} aria-hidden>{item.icon}</span>
              <span>
                <strong>{item.label}</strong>
                <span>{t(`notes.folio.template.${item.id}`)}</span>
              </span>
              <ArrowRight aria-hidden />
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
