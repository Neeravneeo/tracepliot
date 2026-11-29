import { useState, useEffect, useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Search,
  RefreshCw
} from 'lucide-react';
import { fetchApi } from '../api';
import { useAppContext } from '../context/AppContext';

interface SpanRecord {
  id: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string | null;
  serviceName: string;
  name: string;
  startTime: string;
  endTime: string;
  durationMs: number;
  statusCode: 'ok' | 'error' | 'unset';
  statusMessage?: string | null;
  attributes: Record<string, any>;
}

interface TraceSummary {
  traceId: string;
  projectId: string;
  rootSpanName: string;
  serviceName: string;
  serviceCount: number;
  spanCount: number;
  durationMs: number;
  hasError: boolean;
  startTime: string;
}

export default function Traces() {
  const { currentProjectId, environment } = useAppContext();
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [minDuration, setMinDuration] = useState<string>('');

  // Selected Trace for Waterfall Detail View
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedTraceSpans, setSelectedTraceSpans] = useState<SpanRecord[]>([]);
  const [loadingSpans, setLoadingSpans] = useState(false);
  const [expandedSpanId, setExpandedSpanId] = useState<string | null>(null);

  async function loadTraces() {
    if (!currentProjectId) {
      setTraces([]);
      setSelectedTraceId(null);
      setSelectedTraceSpans([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.append('projectId', currentProjectId);
      if (environment && environment !== 'all') params.append('environment', environment);
      if (serviceFilter !== 'ALL') params.append('service', serviceFilter);
      if (statusFilter === 'ERROR') params.append('status', 'error');
      if (statusFilter === 'OK') params.append('status', 'ok');
      if (minDuration) params.append('minDuration', minDuration);
      params.append('limit', '50');

      const res = await fetchApi(`/traces?${params.toString()}`);
      if (res && Array.isArray(res.data)) {
        setTraces(res.data);
        if (res.data.length > 0) {
          loadTraceDetail(res.data[0].traceId);
        } else {
          setSelectedTraceId(null);
          setSelectedTraceSpans([]);
        }
      } else {
        setTraces([]);
        setSelectedTraceId(null);
        setSelectedTraceSpans([]);
      }
    } catch (err: any) {
      console.warn('[Traces] Error fetching traces:', err);
      setError(err?.message || 'Unable to load traces from TracePilot API.');
      setTraces([]);
      setSelectedTraceId(null);
      setSelectedTraceSpans([]);
    } finally {
      setLoading(false);
    }
  }

  async function loadTraceDetail(traceId: string) {
    setSelectedTraceId(traceId);
    setLoadingSpans(true);
    try {
      const res = await fetchApi(`/traces/${traceId}`);
      if (res && res.data && Array.isArray(res.data.spans)) {
        setSelectedTraceSpans(res.data.spans);
      } else {
        setSelectedTraceSpans([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load trace spans.');
      setSelectedTraceSpans([]);
    } finally {
      setLoadingSpans(false);
    }
  }

  useEffect(() => {
    setSelectedTraceId(null);
    setSelectedTraceSpans([]);
    loadTraces();
  }, [currentProjectId, environment, serviceFilter, statusFilter, minDuration]);

  const uniqueServices = useMemo(() => {
    const s = new Set<string>();
    traces.forEach(t => {
      if (t.serviceName) s.add(t.serviceName);
    });
    return ['ALL', ...Array.from(s)];
  }, [traces]);

  const filteredTraces = useMemo(() => {
    return traces.filter(t => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesId = t.traceId.toLowerCase().includes(q);
        const matchesName = t.rootSpanName.toLowerCase().includes(q);
        const matchesService = t.serviceName.toLowerCase().includes(q);
        if (!matchesId && !matchesName && !matchesService) return false;
      }
      return true;
    });
  }, [traces, search]);

  // Waterfall timing calculations
  const waterfallMetrics = useMemo(() => {
    if (!selectedTraceSpans || selectedTraceSpans.length === 0) return { traceStart: 0, totalDuration: 1 };
    const starts = selectedTraceSpans.map(s => new Date(s.startTime).getTime());
    const ends = selectedTraceSpans.map(s => new Date(s.endTime).getTime());
    const minStart = Math.min(...starts);
    const maxEnd = Math.max(...ends);
    return {
      traceStart: minStart,
      totalDuration: Math.max(1, maxEnd - minStart)
    };
  }, [selectedTraceSpans]);

  return (
    <div style={{ maxWidth: 'var(--page-max-width)', margin: '0 auto', width: '100%', padding: '24px 0' }}>
      {/* Header */}
      <div className="page-header traces-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.02em' }}>
            Distributed Traces
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, margin: 0 }}>
            Inspect microservice execution paths, span waterfalls, and latency bottlenecks.
          </p>
        </div>
        <button
          onClick={loadTraces}
          className="btn"
          style={{
            background: 'var(--surface-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 14px',
            borderRadius: 8,
            fontSize: 13
          }}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      {error && (
        <div style={{ color: 'var(--warning)', fontSize: 12, marginBottom: 16, background: 'rgba(245, 158, 11, 0.1)', padding: '8px 12px', borderRadius: 8, border: '1px solid #f59e0b' }}>
          {error}
        </div>
      )}

      {/* Filter Toolbar */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          marginBottom: 20,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 12,
          alignItems: 'center',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search by Trace ID, span name, or endpoint..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px 8px 34px',
              background: 'var(--surface-elevated)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              color: 'var(--text-primary)',
              fontSize: 13
            }}
          />
        </div>

        <select
          value={serviceFilter}
          onChange={e => setServiceFilter(e.target.value)}
          style={{
            padding: '8px 12px',
            background: 'var(--surface-elevated)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--text-secondary)',
            fontSize: 12,
            fontFamily: 'var(--font-mono)'
          }}
        >
          {uniqueServices.map(s => (
            <option key={s} value={s}>
              SERVICE: {s.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          style={{
            padding: '8px 12px',
            background: 'var(--surface-elevated)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--text-secondary)',
            fontSize: 12,
            fontFamily: 'var(--font-mono)'
          }}
        >
          <option value="ALL">STATUS: ALL</option>
          <option value="OK">STATUS: OK</option>
          <option value="ERROR">STATUS: ERRORS</option>
        </select>

        <input
          type="number"
          placeholder="Min ms (e.g. 200)"
          value={minDuration}
          onChange={e => setMinDuration(e.target.value)}
          style={{
            width: 140,
            padding: '8px 12px',
            background: 'var(--surface-elevated)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--text-primary)',
            fontSize: 12,
            fontFamily: 'var(--font-mono)'
          }}
        />
      </div>

      {/* Main Split Layout: Left List, Right Waterfall */}
      <div className="page-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1.35fr', gap: 16 }}>
        {/* Left Column: Trace List */}
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--border)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-muted)',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              display: 'flex',
              justifyContent: 'space-between'
            }}
          >
            <span>Traces ({filteredTraces.length})</span>
            <span>Duration / Spans</span>
          </div>

          <div style={{ maxHeight: 620, overflowY: 'auto' }}>
            {filteredTraces.map(t => {
              const isSelected = t.traceId === selectedTraceId;
              return (
                <div
                  key={t.traceId}
                  onClick={() => loadTraceDetail(t.traceId)}
                  style={{
                    padding: '14px 16px',
                    borderBottom: '1px solid var(--surface-elevated)',
                    cursor: 'pointer',
                    background: isSelected ? 'rgba(204, 145, 102, 0.08)' : 'transparent',
                    borderLeft: isSelected ? '3px solid var(--accent-primary)' : '3px solid transparent',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {t.hasError ? (
                        <AlertCircle size={14} style={{ color: 'var(--danger)' }} />
                      ) : (
                        <CheckCircle2 size={14} style={{ color: 'var(--success)' }} />
                      )}
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 500,
                          color: 'var(--text-primary)',
                          fontFamily: 'var(--font-mono)'
                        }}
                      >
                        {t.rootSpanName}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 12,
                        fontFamily: 'var(--font-mono)',
                        color: t.durationMs > 500 ? '#f59e0b' : '#38c976',
                        fontWeight: 600
                      }}
                    >
                      {t.durationMs} ms
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 9999,
                          background: 'var(--surface-elevated)',
                          border: '1px solid var(--border)',
                          color: 'var(--accent-primary)'
                        }}
                      >
                        {t.serviceName}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {t.traceId.slice(0, 14)}...
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {t.spanCount} spans • {t.serviceCount} services
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredTraces.length === 0 && (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
                No traces match the selected filters.
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Span Waterfall & Tree */}
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            padding: 18,
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
                Trace Waterfall
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                {selectedTraceId || 'Select a trace'}
              </div>
            </div>
            {selectedTraceSpans.length > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Total duration: <strong style={{ color: 'var(--text-primary)' }}>{waterfallMetrics.totalDuration} ms</strong>
              </div>
            )}
          </div>

          {loadingSpans && (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading span timeline...
            </div>
          )}

          {!loadingSpans && selectedTraceSpans.length === 0 && (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
              No span data available for this trace.
            </div>
          )}

          {!loadingSpans && selectedTraceSpans.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedTraceSpans.map(span => {
                const spanStart = new Date(span.startTime).getTime();
                const offsetMs = Math.max(0, spanStart - waterfallMetrics.traceStart);
                const leftPercent = Math.min(95, Math.max(0, (offsetMs / waterfallMetrics.totalDuration) * 100));
                const widthPercent = Math.max(4, Math.min(100 - leftPercent, (span.durationMs / waterfallMetrics.totalDuration) * 100));
                const isError = span.statusCode === 'error';
                const isExpanded = expandedSpanId === span.spanId;

                return (
                  <div
                    key={span.spanId}
                    style={{
                      background: 'var(--surface-elevated)',
                      border: isExpanded ? '1px solid #77716b' : '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '10px 14px',
                      transition: 'border-color 0.15s ease'
                    }}
                  >
                    <div
                      onClick={() => setExpandedSpanId(isExpanded ? null : span.spanId)}
                      style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {isExpanded ? <ChevronDown size={14} color="var(--text-muted)" /> : <ChevronRight size={14} color="var(--text-muted)" />}
                        <span style={{ fontSize: 11, padding: '2px 6px', borderRadius: 4, background: 'var(--border)', color: 'var(--text-secondary)' }}>
                          {span.serviceName}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>
                          {span.name}
                        </span>
                        {isError && (
                          <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(248, 113, 113, 0.15)', color: 'var(--danger)' }}>
                            ERROR
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: isError ? '#f87171' : 'var(--text-secondary)' }}>
                        {span.durationMs} ms
                      </span>
                    </div>

                    {/* Timeline Bar */}
                    <div
                      style={{
                        position: 'relative',
                        height: 6,
                        background: 'var(--surface-elevated)',
                        borderRadius: 3,
                        marginTop: 10,
                        overflow: 'hidden'
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          left: `${leftPercent}%`,
                          width: `${widthPercent}%`,
                          height: '100%',
                          background: isError ? '#f87171' : 'var(--accent-primary)',
                          borderRadius: 3
                        }}
                      />
                    </div>

                    {/* Expanded Attributes View */}
                    {isExpanded && (
                      <div
                        style={{
                          marginTop: 12,
                          paddingTop: 10,
                          borderTop: '1px solid var(--border)',
                          fontSize: 12,
                          fontFamily: 'var(--font-mono)'
                        }}
                      >
                        <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>
                          Span ID: <span style={{ color: 'var(--text-primary)' }}>{span.spanId}</span> • Parent:{' '}
                          <span style={{ color: 'var(--text-primary)' }}>{span.parentSpanId || 'none (root)'}</span>
                        </div>
                        {span.statusMessage && (
                          <div style={{ color: 'var(--danger)', marginBottom: 6 }}>
                            Message: {span.statusMessage}
                          </div>
                        )}
                        <div style={{ color: 'var(--text-muted)', marginBottom: 2 }}>Attributes:</div>
                        <pre
                          style={{
                            background: 'var(--surface-elevated)',
                            padding: 8,
                            borderRadius: 6,
                            fontSize: 11,
                            color: 'var(--accent-primary)',
                            overflowX: 'auto',
                            margin: 0
                          }}
                        >
                          {JSON.stringify(span.attributes, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
