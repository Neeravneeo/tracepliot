import { useState } from 'react';
import { ArrowUpRight, ChevronDown, Globe, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface WebsiteAudit {
  id: string;
  scanType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  healthScore: number | null;
  pagesScanned: number;
  pagesDiscovered: number;
  createdAt: string;
}

interface Props {
  audits: WebsiteAudit[];
  loading: boolean;
  loadError: boolean;
  onRefresh: () => void;
}

const auditDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function AuditCard({ audit }: { audit: WebsiteAudit }) {
  const completed = audit.status === 'completed';
  const destination = completed ? 'reports' : 'scans';
  const action = completed ? 'View report' : 'View scan';

  return (
    <Link className="audit-card" to={`/dashboard/website-scanner/${destination}/${audit.id}`} aria-label={`${action} for ${audit.scanType} audit ${audit.id}`}>
      <span className="audit-card-icon"><Globe size={19} aria-hidden="true" /></span>
      <div className="audit-card-identity">
        <div className="audit-card-title">
          <strong>{audit.scanType} audit</strong>
          <span className="audit-card-status" data-status={audit.status}>{audit.status}</span>
        </div>
        <time dateTime={audit.createdAt}>{auditDate.format(new Date(audit.createdAt))}</time>
        <code title={audit.id}>{audit.id}</code>
      </div>
      <dl className="audit-card-metrics">
        <div><dt>Pages</dt><dd>{audit.pagesScanned}/{audit.pagesDiscovered}</dd></div>
        <div><dt>Health score</dt><dd>{audit.healthScore == null ? '—' : `${audit.healthScore}/100`}</dd></div>
      </dl>
      <span className="audit-card-action">{action} <ArrowUpRight size={16} aria-hidden="true" /></span>
    </Link>
  );
}

export default function RecentWebsiteAudits({ audits, loading, loadError, onRefresh }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [latest, ...older] = audits;

  return (
    <section className="audit-history" aria-labelledby="audit-history-title" aria-busy={loading}>
      <div className="audit-history-header">
        <h2 id="audit-history-title">Recent Website Audits</h2>
        <button type="button" className="audit-history-button" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {loadError && <p className="audit-history-error" role="alert">Couldn’t load audit history. Try refreshing.</p>}
      {latest ? (
        <>
          <div className="audit-stack" data-layers={expanded ? 0 : Math.min(older.length, 2)}>
            <AuditCard audit={latest} />
          </div>
          {older.length > 0 && (
            <>
              <div className="audit-stack-reveal" id="older-website-audits" data-expanded={expanded} inert={!expanded}>
                <ul>
                  {older.map((audit) => <li key={audit.id}><AuditCard audit={audit} /></li>)}
                </ul>
              </div>
              <button
                className="audit-history-button audit-stack-toggle"
                type="button"
                aria-expanded={expanded}
                aria-controls="older-website-audits"
                onClick={() => setExpanded((open) => !open)}
              >
                {expanded ? 'Show fewer audits' : `Show ${older.length} earlier ${older.length === 1 ? 'audit' : 'audits'}`}
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </>
          )}
        </>
      ) : (
        <div className="audit-history-empty">
          <span className="audit-card-icon"><Globe size={22} aria-hidden="true" /></span>
          <p>{loading ? 'Loading audit history…' : loadError ? 'Audit history is unavailable.' : 'No website audits yet.'}</p>
          {!loading && !loadError && <span>Enter a URL above to start your first audit.</span>}
        </div>
      )}
    </section>
  );
}
