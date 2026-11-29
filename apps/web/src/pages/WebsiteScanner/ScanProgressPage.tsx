import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, ArrowLeft, ArrowRight, CircleAlert, CircleCheck, CircleStop, Clock3, Globe } from 'lucide-react';
import { fetchApi } from '../../api';
import './scan-progress.css';

interface ProgressData {
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  pagesDiscovered: number;
  pagesScanned: number;
  currentUrl?: string;
  errorSummary?: string;
}

const statuses = {
  loading: { title: 'Loading scan', label: 'Connecting', icon: Clock3 },
  pending: { title: 'Scan queued', label: 'Queued', icon: Clock3 },
  running: { title: 'Website scan in progress', label: 'Running', icon: Activity },
  completed: { title: 'Website audit complete', label: 'Completed', icon: CircleCheck },
  failed: { title: 'Website scan failed', label: 'Failed', icon: CircleAlert },
  cancelled: { title: 'Website scan cancelled', label: 'Cancelled', icon: CircleStop },
};

const scannerPath = '/dashboard/website-scanner';
const dotCount = 50;

export default function ScanProgressPage() {
  const { scanId } = useParams<{ scanId: string }>();
  return scanId ? <ScanProgress key={scanId} scanId={scanId} /> : null;
}

function ScanProgress({ scanId }: { scanId: string }) {
  const [data, setData] = useState<ProgressData | null>(null);
  const [cancelState, setCancelState] = useState<'idle' | 'sending' | 'requested'>('idle');
  const [pollError, setPollError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;

    async function poll() {
      try {
        const response = await fetchApi(`/website-scans/${scanId}/progress`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!response.success || !response.data) throw new Error('Could not read scan progress.');
        const progress: ProgressData = response.data;
        setData(progress);
        setPollError(null);
        failures = 0;
        if (progress.status !== 'pending' && progress.status !== 'running') return;
      } catch (error) {
        if (controller.signal.aborted) return;
        setPollError(error instanceof Error ? error.message : 'Could not read scan progress.');
        failures += 1;
      }
      timer = setTimeout(poll, Math.min(10000, 1500 * 1.5 ** failures));
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [scanId]);

  async function cancelScan() {
    setCancelState('sending');
    setCancelError(null);
    try {
      const response = await fetchApi(`/website-scans/${scanId}/cancel`, { method: 'POST' });
      if (!response.success) throw new Error(response.message || 'Could not request cancellation.');
      setCancelState('requested');
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : 'Could not request cancellation.');
      setCancelState('idle');
    }
  }

  const status = data?.status ?? 'loading';
  const { title, label, icon: StatusIcon } = statuses[status];
  const active = status === 'running' || status === 'pending';
  const scanned = data?.pagesScanned ?? 0;
  const discovered = data?.pagesDiscovered ?? 0;
  const progress = discovered > 0 ? Math.min(100, Math.round(100 * scanned / discovered)) : undefined;
  const filledDots = progress === undefined ? 0 : Math.floor(progress * dotCount / 100);

  return (
    <section className="scan-monitor" aria-labelledby="scan-monitor-title" data-status={status}>
      <header className="scan-monitor-header">
        <span className="scan-monitor-icon"><StatusIcon size={23} aria-hidden="true" /></span>
        <div>
          <h1 id="scan-monitor-title">{title}</h1>
          <p>Scan ID <code>{scanId}</code></p>
        </div>
        <span className="scan-monitor-status" role="status">{label}</span>
      </header>

      <div className="scan-monitor-chart">
        <div className="scan-monitor-metric">
          <div>
            <h2>Pages audited</h2>
            <p>{scanned} of {discovered} discovered</p>
          </div>
          <strong>{progress === undefined ? '—' : `${progress}%`}</strong>
        </div>
        <div
          className="scan-monitor-dots"
          role="progressbar"
          aria-label="Pages audited"
          aria-valuenow={progress}
          aria-valuetext={progress === undefined ? 'Page total unavailable' : `${scanned} of ${discovered} pages audited`}
        >
          {Array.from({ length: dotCount }, (_, index) => (
            <span key={index} aria-hidden="true" data-filled={index < filledDots} />
          ))}
        </div>
      </div>

      {status === 'running' && (
        <div className="scan-monitor-target">
          <Globe size={18} aria-hidden="true" />
          <div><span>Auditing URL</span><code>{data?.currentUrl || 'Discovering pages…'}</code></div>
        </div>
      )}

      {data?.errorSummary && <p className="scan-monitor-error" role="alert">{data.errorSummary}</p>}
      {pollError && <p className="scan-monitor-error" role="alert">Couldn’t refresh progress. Retrying. {pollError}</p>}
      {active && cancelError && <p className="scan-monitor-error" role="alert">{cancelError}</p>}

      <footer className="scan-monitor-footer">
        <Link className="scan-monitor-back" to={scannerPath}><ArrowLeft size={15} aria-hidden="true" /> Website Scanner</Link>
        {status === 'completed' && (
          <Link className="scan-monitor-report" to={`${scannerPath}/reports/${scanId}`}>
            View health report <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
        {active && (
          <button className="scan-monitor-cancel" type="button" onClick={cancelScan} disabled={cancelState !== 'idle'}>
            <span className="scan-monitor-cancel-icon"><CircleStop size={17} aria-hidden="true" /></span>
            {cancelState === 'requested' ? 'Cancellation requested' : cancelState === 'sending' ? 'Requesting cancellation…' : 'Cancel scan'}
          </button>
        )}
      </footer>
    </section>
  );
}
