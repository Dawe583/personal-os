"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ArrowDownToLine, ArrowRight, CalendarClock, CalendarDays, FileText, Layers3, NotebookText } from "@/components/icons";
import type { ApprovalDecision, SubmitApproval } from "./approval-data";
import type { PortalDashboardData, PortalFile, PortalReport } from "./data";
import { PortalDeliverableReview } from "./PortalDeliverableReview";
import { findOverdueApprovals, subscribeToUtcDay, utcDay, type OverdueApproval } from "./approval-deadlines";

export function PortalLayout({ children, actions, identity = "Agency Client Portal", color, demo }: {
  children: ReactNode; actions?: ReactNode; identity?: string; color?: string; demo?: boolean;
}) {
  const initials = identity.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase();
  const brand = color && /^#[0-9a-f]{6}$/i.test(color) ? { "--portal-brand": color } as CSSProperties : undefined;
  return <div className="portal-frame" style={brand}>
    <header className="portal-header">
      <Link href="/portal" className="portal-brand"><span className="portal-monogram" aria-hidden>{initials}</span><span>{identity}</span></Link>
      <div className="portal-actions">{demo && <span className="portal-demo-tag">Sample data</span>}{actions}</div>
    </header>
    <main className="portal-main">{children}</main>
  </div>;
}

export function PortalMessage({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return <section className="portal-message">
    <p className="portal-kicker">Client workspace</p>
    <h1>{title}</h1>
    <p>{detail}</p>
    {children}
  </section>;
}

export function DemoLink() {
  return <Link href="/portal/demo" className="portal-link-button">Explore the demo <ArrowRight size={16} aria-hidden /></Link>;
}

const statusLabels = { on_track: "On track", needs_attention: "Needs attention", complete: "Complete", planned: "Planned", in_progress: "In progress", delivered: "Delivered" };
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function PortalReports({ reports }: { reports: PortalReport[] | null }) {
  return <section className="portal-card portal-reports" aria-labelledby="portal-weekly-reports">
    <div className="portal-section-title"><NotebookText size={20} aria-hidden /><h2 id="portal-weekly-reports">Weekly reports</h2></div>
    {reports === null ? <p className="portal-empty">Weekly reports are unavailable.</p>
      : reports.length === 0 ? <p className="portal-empty">No weekly reports have been published yet.</p>
      : <ul className="portal-list">
        {reports.map((report, index) => <li key={report.id} className="portal-row">
          <details open={index === 0}>
            <summary>{report.title}</summary>
            <span className="portal-date"><CalendarDays size={14} aria-hidden /> Week of <time dateTime={report.week_of}>{dateFormat.format(new Date(report.week_of + "T00:00:00Z"))}</time></span>
            <p className="portal-report-body">{report.body}</p>
          </details>
        </li>)}
      </ul>}
  </section>;
}

const deliverableAnchor = (id: string) => `portal-deliverable-${id}`;
const noServerDay = () => "";

function OverdueApprovals({ items }: { items: OverdueApproval[] }) {
  if (!items.length) return null;
  return <section className="portal-overdue" aria-labelledby="portal-overdue-approvals">
    <h3 id="portal-overdue-approvals"><CalendarClock size={17} aria-hidden /> Overdue approvals <span>{items.length}</span></h3>
    <p>These reviews are still awaiting a decision after their deadline. Review dates use UTC.</p>
    <ul>
      {items.map(({ id, title, reviewBy }) => <li key={id}>
        <a href={`#${deliverableAnchor(id)}`}>{title}</a>
        <time dateTime={reviewBy}>{dateFormat.format(new Date(reviewBy + "T00:00:00Z"))}</time>
      </li>)}
    </ul>
  </section>;
}

export function PortalDashboard({ data, download, submitApproval }: {
  data: PortalDashboardData; download: (file: PortalFile, signal: AbortSignal) => Promise<Blob>; submitApproval?: SubmitApproval;
}) {
  const { client, deliverables, files, reports, approvals } = data;
  const requests = new Map(approvals?.requests.map((item) => [item.deliverable_id, item]));
  const [decisionsHere, setDecisionsHere] = useState(() => new Map<string, ApprovalDecision>());
  const today = useSyncExternalStore(subscribeToUtcDay, utcDay, noServerDay);
  const outcomes = new Map(approvals?.decisions.map((item) => [item.deliverable_id, item]));
  for (const [id, decision] of decisionsHere) outcomes.set(id, decision);
  const overdue = approvals ? findOverdueApprovals(deliverables, approvals.requests, new Set(outcomes.keys()), today) : [];
  const recordDecision = (decision: ApprovalDecision) => {
    setDecisionsHere((current) => new Map(current).set(decision.deliverable_id, decision));
  };
  const [downloading, setDownloading] = useState<string>();
  const [downloadError, setDownloadError] = useState<string>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function saveFile(file: PortalFile) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setDownloading(file.id);
    setDownloadError(undefined);
    try {
      const blob = await download(file, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const anchor = Object.assign(document.createElement("a"), { href: url, download: file.filename });
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (!controller.signal.aborted) setDownloadError(file.filename);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setDownloading(undefined);
    }
  }

  return <>
    <section className="portal-hero" aria-labelledby="portal-project-title">
      <p className="portal-kicker"><span className="portal-brand-dot" /> Project overview</p>
      <h1 id="portal-project-title">{client.project_title}</h1>
      <p className="portal-summary">{client.summary || "No project update yet."}</p>
      <div className="portal-project-meta">
        <span className="portal-chip" data-status={client.status}>{statusLabels[client.status]}</span>
        <span>Updated <time dateTime={client.updated_at}>{dateFormat.format(new Date(client.updated_at))}</time></span>
      </div>
    </section>
    <div className="portal-grid">
      <section className="portal-card" aria-labelledby="portal-deliverables">
        <div className="portal-section-title"><Layers3 size={20} aria-hidden /><h2 id="portal-deliverables">Deliverables</h2></div>
        {!approvals && <p className="portal-empty">Deliverable approvals are unavailable.</p>}
        <OverdueApprovals items={overdue} />
        {deliverables.length === 0 ? <p className="portal-empty">No deliverables yet.</p> : <ul className="portal-list">
          {deliverables.map((item) => {
            const request = requests.get(item.id);
            const outcome = outcomes.get(item.id);
            return <li key={item.id} id={deliverableAnchor(item.id)} tabIndex={-1} className="portal-row">
              <div className="portal-row-heading"><h3>{item.title}</h3><span className="portal-chip" data-status={item.status}>{statusLabels[item.status]}</span></div>
              {item.description && <p>{item.description}</p>}
              {item.due_on && <span className="portal-date"><CalendarDays size={14} aria-hidden /> Due <time dateTime={item.due_on}>{dateFormat.format(new Date(item.due_on + "T00:00:00Z"))}</time></span>}
              {request && (outcome || item.status === "delivered") && <PortalDeliverableReview request={request} outcome={outcome} onDecision={recordDecision}
                submit={approvals?.canReview && item.status === "delivered" ? submitApproval : undefined} />}
            </li>;
          })}
        </ul>}
      </section>
      <section className="portal-card" aria-labelledby="portal-files">
        <div className="portal-section-title"><FileText size={20} aria-hidden /><h2 id="portal-files">Files</h2></div>
        {files.length === 0 ? <p className="portal-empty">No files shared yet.</p> : <ul className="portal-list">
          {files.map((file) => <li key={file.id} className="portal-row portal-file">
            <span>{file.filename}</span>
            <button className="portal-icon-button" type="button" aria-label={`Download ${file.filename}`} title={`Download ${file.filename}`} disabled={!!downloading} onClick={() => void saveFile(file)}>
              <ArrowDownToLine size={19} aria-hidden />
            </button>
          </li>)}
        </ul>}
        {downloadError && <p className="portal-error" role="alert">Could not download {downloadError}. Try again.</p>}
      </section>
    </div>
    <PortalReports reports={reports} />
  </>;
}
