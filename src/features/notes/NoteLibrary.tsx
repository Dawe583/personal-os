import type { ReactNode } from "react";
import { motion } from "motion/react";
import { BookmarkSimple, FileText, MagnifyingGlass, Notebook, Plus, PushPin } from "@/components/icons";
import { Button, Card, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { formatRelativeTime } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { spring } from "@/lib/motion";
import type { Note } from "@/lib/types";
import { defaultLibrary, noteExcerpt, shelves, type LibraryView, type Shelf } from "./library";

const icons = { all: Notebook, pinned: PushPin, bookmarks: BookmarkSimple, untagged: FileText };

interface LibraryProps {
  quickCreate: ReactNode;
  rows: Note[];
  counts: Record<Shelf, number>;
  tags: { tag: string; count: number }[];
  activeId: string | null;
  view: LibraryView;
  onChange: (change: Partial<LibraryView>) => void;
  onOpen: (id: string) => void;
  onCreate: (title?: string) => void;
}

export function NoteLibrary({ quickCreate, rows, counts, tags, activeId, view, onChange, onOpen, onCreate }: LibraryProps) {
  const t = useT();
  const locale = useLocale();
  const filtering = !!view.query.trim() || !!view.tag || view.shelf !== "all";

  return (
    <Card className="notes-library folio-index" aria-label={t("notes.folio.library")}>
      <div className="folio-find">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlass aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input type="search" value={view.query} onChange={(e) => onChange({ query: e.target.value })}
            placeholder={t("shell.search")} aria-label={t("notes.search")} className="notes-search h-11 pl-10" />
        </div>
        {quickCreate}
      </div>
      <div data-testid="notes-overview">
        <Segmented
          label={t("notes.folio.collections")}
          value={view.shelf}
          onChange={(shelf) => onChange({ shelf })}
          className="folio-filters"
          options={shelves.map((shelf) => {
            const Icon = icons[shelf];
            const label = t(`notes.folio.${shelf}`);
            return {
              value: shelf,
              title: `${label} (${counts[shelf]})`,
              label: (
                <span aria-hidden className="folio-shelf">
                  <span><Icon weight="duotone" />{counts[shelf]}</span>
                  <span>{label}</span>
                </span>
              ),
            };
          })}
        />
      </div>
      <div className="folio-selectors">
        <Select value={view.tag ?? ""} onChange={(e) => onChange({ tag: e.target.value || null })} aria-label={t("notes.folio.tag")}>
          <option value="">{t("notes.folio.allTags")}</option>
          {!!tags.length && (
            <optgroup label={`${t("notes.overview.tagged")} (${counts.all - counts.untagged})`}>
              {tags.map(({ tag, count }) => <option key={tag} value={tag}>#{tag} ({count})</option>)}
            </optgroup>
          )}
        </Select>
        <Select value={view.order} onChange={(e) => onChange({ order: e.target.value as LibraryView["order"] })} aria-label={t("notes.folio.sort")}>
          <option value="default">{t(view.query.trim() ? "notes.folio.relevance" : "notes.folio.pinFirst")}</option>
          <option value="recent">{t("notes.folio.recent")}</option>
          <option value="title">{t("notes.folio.title")}</option>
        </Select>
      </div>
      {filtering && (
        <div className="folio-filter-status">
          <span role="status">{t("notes.folio.matches", { shown: rows.length, total: counts.all })}</span>
          <button type="button" onClick={() => onChange({ ...defaultLibrary, order: view.order })}>{t("notes.folio.clear")}</button>
        </div>
      )}

      <div className="notes-list min-w-0">
        {!rows.length ? (
          <EmptyState
            icon={<Notebook />}
            title={t(filtering ? "notes.noResults" : "notes.empty")}
            hint={filtering ? undefined : t("notes.emptyHint")}
            action={view.query.trim() ? (
              <Button className="folio-create-name" size="sm" onClick={() => onCreate(view.query.trim())}>
                <Plus /><span>{t("notes.createNamed", { title: view.query.trim() })}</span>
              </Button>
            ) : undefined}
          />
        ) : (
          <ul>
            {rows.map((entry) => (
              <li key={entry.id} className="note-list-item">
                <button type="button" id={`folio-entry-${entry.id}`} onClick={() => onOpen(entry.id)}
                  aria-current={entry.id === activeId ? "true" : undefined} className="folio-entry">
                  {entry.id === activeId && <motion.span layoutId="notes-active" aria-hidden transition={spring.indicator} className="folio-selection" />}
                  <span className="folio-leaf" aria-hidden>
                    {entry.url ? <BookmarkSimple weight="fill" /> : <FileText weight="duotone" />}
                  </span>
                  <span className="folio-snippet">
                    <span className="folio-title">
                      <span>{entry.title.trim() || t("notes.untitled")}</span>
                      {entry.pinned && <PushPin weight="fill" aria-label={t("notes.overview.pinned")} />}
                    </span>
                    <span className="folio-excerpt">{noteExcerpt(entry) || t("notes.emptyBody")}</span>
                    <span className="folio-meta">
                      <time dateTime={entry.updatedAt}>{formatRelativeTime(locale, entry.updatedAt)}</time>
                      {entry.tags.slice(0, 3).map((tag) => <span key={tag}>#{tag}</span>)}
                      {entry.tags.length > 3 && <span>+{entry.tags.length - 3}</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
