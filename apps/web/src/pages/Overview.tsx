import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Layers,
  Users,
  Box,
  AlertTriangle,
  Radio,
  Globe,
  Info,
  ChevronRight,
  Play,
  ArrowRight,
  Link as LinkIcon,
  Server,
  Cpu
} from 'lucide-react';
import { fetchApi } from '../api';
import { useAppContext } from '../context/AppContext';

const connectionBadgeStyle = (state?: string) => {
  switch (state) {
    case 'connected':
      return { label: 'Connected', color: 'var(--success)', bg: 'rgba(16, 185, 129, 0.14)' };
    case 'delayed':
      return { label: 'Delayed', color: 'var(--warning)', bg: 'rgba(245, 158, 11, 0.14)' };
    case 'offline':
      return { label: 'Offline', color: 'var(--danger)', bg: 'rgba(239, 68, 68, 0.14)' };
    default:
      return { label: 'Awaiting', color: 'var(--text-muted)', bg: 'rgba(145, 148, 161, 0.14)' };
  }
};

export default function Overview() {
  const navigate = useNavigate();
  const { currentProjectId, currentProject, environment, timeRange, setTimeRange } = useAppContext();

  const [hoveredPoint, setHoveredPoint] = useState<{ x: number; y: number; time: string; value: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [overviewData, setOverviewData] = useState<any>(null);
  const [servicesData, setServicesData] = useState<any[]>([]);
  const [liveTimeSeries, setLiveTimeSeries] = useState<any[]>([]);
  const [liveIncidents, setLiveIncidents] = useState<any[]>([]);
  const [liveActivity, setLiveActivity] = useState<any[]>([]);
  const [scannerSummary, setScannerSummary] = useState<{ totalScans: number; lastIssues: number } | null>(null);

  // Quick scanner card state
  const [scanUrl, setScanUrl] = useState('https://example.com');
  const [isStartingScan, setIsStartingScan] = useState(false);

  const chartRange = (timeRange || '24h').toUpperCase() as '1H' | '24H' | '7D' | '30D';

  const fetchDashboardData = useCallback(async () => {
    if (!currentProjectId) {
      setOverviewData(null);
      setServicesData([]);
      setLiveTimeSeries([]);
      setLiveIncidents([]);
      setLiveActivity([]);
      setLoading(false);
      return;
    }

    try {
      const envParam = environment && environment !== 'all' ? environment : '';
      const rangeParam = (timeRange || '24h').toLowerCase();

      const ovParams = new URLSearchParams({ timeRange: rangeParam });
      if (envParam) ovParams.set('environment', envParam);

      const svcParams = new URLSearchParams();
      if (envParam) svcParams.set('environment', envParam);

      const incParams = new URLSearchParams({ projectId: currentProjectId, limit: '4' });
      if (envParam) incParams.set('environment', envParam);

      const tsParams = new URLSearchParams({ projectId: currentProjectId, timeRange: rangeParam });
      if (envParam) tsParams.set('environment', envParam);

      const actParams = new URLSearchParams({ projectId: currentProjectId, limit: '10' });

      const [ovRes, svcRes, tsRes, incRes, actRes, scanRes] = await Promise.allSettled([
        fetchApi(`/projects/${currentProjectId}/overview?${ovParams.toString()}`),
        fetchApi(`/projects/${currentProjectId}/services?${svcParams.toString()}`),
        fetchApi(`/incidents/time-series?${tsParams.toString()}`),
        fetchApi(`/incidents?${incParams.toString()}`),
        fetchApi(`/incidents/activity?${actParams.toString()}`),
        fetchApi('/website-scans?limit=5')
      ]);

      if (ovRes.status === 'fulfilled' && ovRes.value?.data) {
        setOverviewData(ovRes.value.data);
        setApiError(null);
      } else if (ovRes.status === 'rejected') {
        setApiError(ovRes.reason?.message || 'Unable to load project overview');
      }

      if (svcRes.status === 'fulfilled' && Array.isArray(svcRes.value?.data)) {
        setServicesData(svcRes.value.data);
      }
      if (tsRes.status === 'fulfilled' && Array.isArray(tsRes.value?.data)) {
        setLiveTimeSeries(tsRes.value.data);
      }
      if (incRes.status === 'fulfilled' && Array.isArray(incRes.value?.data)) {
        setLiveIncidents(incRes.value.data);
      }
      if (actRes.status === 'fulfilled' && Array.isArray(actRes.value?.data)) {
        setLiveActivity(actRes.value.data);
      }
      if (scanRes.status === 'fulfilled' && Array.isArray(scanRes.value?.data)) {
        const scans = scanRes.value.data;
        setScannerSummary({
          totalScans: scans.length,
          lastIssues: scans[0]?.issueCount ?? scans[0]?.summary?.issuesFound ?? 0
        });
      }
    } catch (err: any) {
      setApiError(err?.message || 'Failed to connect to TracePilot API');
    } finally {
      setLoading(false);
    }
  }, [currentProjectId, environment, timeRange]);

  useEffect(() => {
    setLoading(true);
    setOverviewData(null);
    setServicesData([]);
    setLiveIncidents([]);
    setLiveActivity([]);
    fetchDashboardData();
    const timer = setInterval(fetchDashboardData, 8000);
    return () => clearInterval(timer);
  }, [fetchDashboardData]);

  const chartData = useMemo(() => {
    return (liveTimeSeries || []).map((pt) => ({
      time: pt.timestamp,
      value: Number(pt.value) || 0
    }));
  }, [liveTimeSeries]);

  const kpis = overviewData?.kpis || {};
  const connectivity = overviewData?.connectivity || {
    connectionState: currentProject?.connectionState || 'awaiting',
    connectedInstances: currentProject?.connectedInstances ?? 0,
    totalInstances: currentProject?.instanceCount ?? 0
  };
  const ragReadiness = overviewData?.ragReadiness || {};

  const openIncidentsCount = kpis.openIncidents ?? 0;
  const totalErrorsCount = kpis.totalErrors ?? 0;
  const affectedUsersCount = kpis.affectedUsers ?? 0;
  const servicesCount = kpis.servicesCount ?? servicesData.length ?? 0;
  const connectedInstances = connectivity.connectedInstances ?? 0;
  const totalInstances = connectivity.totalInstances ?? 0;
  const totalTraces = kpis.tracesCount ?? 0;
  const avgTraceDurationMs = kpis.avgTraceDurationMs ?? 0;

  const recentIncidentsList = useMemo(() => {
    return liveIncidents.slice(0, 4).map((inc) => {
      const isResolved = inc.status === 'resolved';
      const isInvestigating = inc.status === 'investigating';
      const statusColor = isResolved ? '#38c976' : isInvestigating ? 'var(--accent-primary)' : '#f59e0b';
      const statusLabel = isResolved ? 'Resolved' : isInvestigating ? 'Investigating' : 'Open';
      const diffMs = Date.now() - new Date(inc.lastSeenAt || inc.occurredAt || inc.createdAt || Date.now()).getTime();
      const minsAgo = Math.max(0, Math.floor(diffMs / 60000));
      const updatedLabel = minsAgo < 1 ? 'Just now' : minsAgo < 60 ? `${minsAgo}m ago` : `${Math.floor(minsAgo / 60)}h ago`;

      return {
        id: inc.id,
        title: `${inc.exceptionType || 'Error'}: ${(inc.message || 'Runtime issue').slice(0, 38)}`,
        service: inc.serviceName || inc.service || inc.context?.service || 'Unattributed',
        severity: (inc.severity || 'HIGH').toUpperCase(),
        status: statusLabel,
        statusColor,
        updated: updatedLabel
      };
    });
  }, [liveIncidents]);

  const activityFeedEvents = useMemo(() => {
    return liveActivity.map((a: any) => ({
      id: a.id,
      dotColor: a.level === 'warning' ? '#f59e0b' : a.level === 'danger' ? '#f87171' : '#38c976',
      title: a.title,
      desc: a.description,
      time: a.timeAgo || 'Just now'
    }));
  }, [liveActivity]);

  const timelineNodes = useMemo(() => {
    return liveActivity.slice(0, 4).map((a: any, idx: number) => ({
      id: a.id || `tl_${idx}`,
      title: a.title,
      detail: a.description,
      time: a.timeAgo || 'Just now'
    }));
  }, [liveActivity]);

  const handleRunScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanUrl.trim()) return;
    setIsStartingScan(true);
    try {
      const res = await fetchApi('/website-scans', {
        method: 'POST',
        body: JSON.stringify({
          url: scanUrl.trim(),
          scanType: 'quick',
          configuration: { engine: 'crawl4ai', device: 'both' }
        })
      });
      if (res?.data?.id) {
        navigate(`/dashboard/website-scanner/scans/${res.data.id}`);
      } else {
        navigate('/dashboard/website-scanner');
      }
    } catch {
      navigate('/dashboard/website-scanner');
    } finally {
      setIsStartingScan(false);
    }
  };

  // Dynamic chart spline
  const { pathD, areaD, pointsCoords, yMax } = useMemo(() => {
    const width = 800;
    const height = 140;
    const paddingX = 20;
    const paddingY = 15;
    const plotWidth = width - paddingX * 2;
    const plotHeight = height - paddingY * 2;
    const maxVal = Math.max(4, ...chartData.map((d) => d.value));

    if (chartData.length < 2) {
      return { pathD: '', areaD: '', pointsCoords: [], yMax: maxVal };
    }

    const coords = chartData.map((d, i) => {
      const x = paddingX + (i / (chartData.length - 1)) * plotWidth;
      const y = height - paddingY - (d.value / maxVal) * plotHeight;
      return { x, y, time: d.time, value: d.value };
    });

    let pD = `M ${coords[0].x},${coords[0].y}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(i - 1, 0)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(i + 2, coords.length - 1)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      pD += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }

    const aD = `${pD} L ${coords[coords.length - 1].x},${height} L ${coords[0].x},${height} Z`;
    return { pathD: pD, areaD: aD, pointsCoords: coords, yMax: maxVal };
  }, [chartData]);

  const needsProject = !currentProjectId && !loading;
  const banner = (
    <header className="overview-banner">
      <div>
        <p>{currentProject?.name || 'Project workspace'}</p>
        <h1>{needsProject ? 'Connect your first service' : 'Service overview'}</h1>
        {needsProject
          ? <Link className="overview-action" to="/projects">Set up a project <ArrowRight size={15} /></Link>
          : <span>{environment === 'all' ? 'All environments' : environment} · Last {timeRange}</span>}
      </div>
      <div className="signal-coil" aria-hidden="true">
        {Array.from({ length: 34 }, (_, i) => <i key={i} style={{ transform: `translate(${i * 4.8}px, ${Math.sin(i / 7) * 20}px) rotate(${i * 3.4 - 49}deg)` }} />)}
      </div>
    </header>
  );
  if (needsProject) {
    return <>{banner}<section className="workspace-start">
      <h2>Explore your workspace</h2>
      <div className="workspace-start-grid">
        <Link to="/projects"><Layers /><h3>Projects &amp; SDK</h3><p>Create a project and get the key to connect your application.</p><ArrowRight /></Link>
        <Link to="/traces"><Activity /><h3>Distributed traces</h3><p>Follow requests across your connected services.</p><ArrowRight /></Link>
        <Link to="/dashboard/website-scanner"><Globe /><h3>Website scanner</h3><p>Review scan history and website health reports.</p><ArrowRight /></Link>
      </div></section></>;
  }

  const connState = connectivity.connectionState || 'awaiting';
  const connBadge = connectionBadgeStyle(connState);

  return (
    <>{banner}<div className="tp-bento-layout">
      <div className="tp-main-col">
        {apiError && (
          <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--danger)', fontSize: 12 }}>
            API Notice: {apiError}
          </div>
        )}

        {/* 1. KPI 4-CARD ROW */}
        <div className="tp-kpi-grid">
          <Link className="tp-kpi-card" to="/incidents">
            <div className="tp-kpi-top">
              <span className="tp-kpi-title">Open incidents</span>
              <Activity size={15} style={{ color: 'var(--text-muted)' }} />
            </div>
            <div>
              <div className="tp-kpi-val">{loading && !overviewData ? '—' : openIncidentsCount}</div>
              <div className="tp-kpi-sub">{environment === 'all' ? 'All environments' : `Env: ${environment}`}</div>
            </div>
          </Link>

          <Link className="tp-kpi-card" to="/incidents">
            <div className="tp-kpi-top">
              <span className="tp-kpi-title">Total occurrences</span>
              <Layers size={15} style={{ color: 'var(--text-muted)' }} />
            </div>
            <div>
              <div className="tp-kpi-val">{loading && !overviewData ? '—' : totalErrorsCount.toLocaleString()}</div>
              <div className="tp-kpi-sub">Project-scoped events</div>
            </div>
          </Link>

          <div className="tp-kpi-card">
            <div className="tp-kpi-top">
              <span className="tp-kpi-title">Affected users</span>
              <Users size={15} style={{ color: 'var(--text-muted)' }} />
            </div>
            <div>
              <div className="tp-kpi-val">{loading && !overviewData ? '—' : affectedUsersCount}</div>
              <div className="tp-kpi-sub">Unique user contexts</div>
            </div>
          </div>

          <Link className="tp-kpi-card" to="/projects">
            <div className="tp-kpi-top">
              <span className="tp-kpi-title">Services</span>
              <Box size={15} style={{ color: 'var(--text-muted)' }} />
            </div>
            <div>
              <div className="tp-kpi-val">{loading && !overviewData ? '—' : servicesCount}</div>
              <div className="tp-kpi-sub" style={{ color: connBadge.color }}>
                {connectedInstances}/{totalInstances} instances {connBadge.label.toLowerCase()}
              </div>
            </div>
          </Link>
        </div>

        {/* 2. ERROR ACTIVITY SPLINE CHART */}
        <div className="tp-card" style={{ paddingBottom: 14 }}>
          <div className="tp-card-header" style={{ marginBottom: 8 }}>
            <div className="tp-card-title">
              <span>Error activity</span>
              <Info size={13} style={{ color: 'var(--text-muted)' }} />
            </div>

            <div style={{ display: 'flex', gap: 4 }}>
              {(['1H', '24H', '7D', '30D'] as const).map((range) => (
                <button
                  key={range}
                  onClick={() => setTimeRange(range.toLowerCase())}
                  className={`tp-chart-range-btn ${chartRange === range ? 'active' : ''}`}
                >
                  {range}
                </button>
              ))}
            </div>
          </div>

          {chartData.length < 2 ? (
            <div style={{ height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
              {loading ? 'Loading telemetry buckets...' : 'No error telemetry buckets recorded in this window.'}
            </div>
          ) : (
            <>
              <div style={{ position: 'relative', width: '100%', height: 160, display: 'flex' }}>
                <div
                  style={{
                    width: 34,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    paddingTop: 12,
                    paddingBottom: 24,
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    color: 'var(--text-muted)',
                    textAlign: 'right',
                    paddingRight: 8,
                    userSelect: 'none'
                  }}
                >
                  <div>{yMax}</div>
                  <div>{Math.round(yMax * 0.5)}</div>
                  <div>0</div>
                </div>

                <div style={{ flex: 1, position: 'relative', height: '100%' }}>
                  <svg width="100%" height="100%" viewBox="0 0 800 140" preserveAspectRatio="none" style={{ overflow: 'visible' }} onMouseLeave={() => setHoveredPoint(null)}>
                    <defs>
                      <linearGradient id="tpChartGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="20" x2="800" y2="20" stroke="var(--border)" strokeDasharray="3 3" />
                    <line x1="0" y1="75" x2="800" y2="75" stroke="var(--border)" strokeDasharray="3 3" />
                    <line x1="0" y1="130" x2="800" y2="130" stroke="var(--border)" />
                    {areaD && <path d={areaD} fill="url(#tpChartGradient)" />}
                    {pathD && <path d={pathD} fill="none" stroke="var(--accent-primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
                    {pointsCoords.map((pt, idx) => (
                      <g key={idx}>
                        <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" style={{ cursor: 'pointer' }} onMouseEnter={() => setHoveredPoint(pt)} />
                        {hoveredPoint?.time === pt.time && <circle cx={pt.x} cy={pt.y} r="4" fill="var(--background)" stroke="var(--accent-primary)" strokeWidth="2" />}
                      </g>
                    ))}
                  </svg>

                  {hoveredPoint && (
                    <div
                      style={{
                        position: 'absolute',
                        left: `${(hoveredPoint.x / 800) * 100}%`,
                        top: hoveredPoint.y - 34,
                        transform: 'translateX(-50%)',
                        background: 'var(--surface-elevated)',
                        border: '1px solid rgba(204, 145, 102, 0.45)',
                        borderRadius: 6,
                        padding: '3px 8px',
                        fontSize: 10,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        pointerEvents: 'none',
                        zIndex: 10
                      }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>{hoveredPoint.time}: </span>
                      <span style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>{hoveredPoint.value} errors</span>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 34, paddingRight: 10, marginTop: 4, fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                {chartData.filter((_, i) => i === chartData.length - 1 || (i < chartData.length - 2 && i % Math.ceil(chartData.length / 4) === 0)).map((pt, i) => (
                  <span key={i}>{/^\d{4}-\d{2}-\d{2}T/.test(pt.time) ? new Date(pt.time).toLocaleString(undefined, chartRange.endsWith('H') ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' }) : pt.time}</span>
                ))}
              </div>
            </>
          )}
        </div>

        {/* 3. CONNECTED SERVICES & RUNNING INSTANCES TABLE */}
        <div className="tp-card">
          <div className="tp-card-header">
            <div className="tp-card-title">
              <Server size={14} style={{ color: 'var(--accent-gold)' }} />
              <span>Services & instances</span>
            </div>
            <button className="tp-card-link" onClick={() => navigate('/projects')}>
              <span>Setup SDK</span>
              <ArrowRight size={12} />
            </button>
          </div>

          {servicesData.length === 0 ? (
            <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12, border: '1px dashed var(--border)', borderRadius: 8 }}>
              No SDK services registered yet for this project{environment !== 'all' ? ` in ${environment}` : ''}. Initialize{' '}
              <code>@neeravgoyal/tracepilot-sdk</code> to register automatically.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="tp-table">
                <thead>
                  <tr>
                    <th>SERVICE / INSTANCE</th>
                    <th>ENV</th>
                    <th>SDK & RUNTIME</th>
                    <th>CONNECTION</th>
                    <th>APP HEALTH</th>
                    <th style={{ textAlign: 'right' }}>LAST HEARTBEAT</th>
                  </tr>
                </thead>
                <tbody>
                  {servicesData.flatMap((svc) => {
                    const instList = Array.isArray(svc.instances) && svc.instances.length > 0 ? svc.instances : [null];
                    return instList.map((inst: any, idx: number) => {
                      const state = inst?.connectionState || svc.connectionState;
                      const stBadge = connectionBadgeStyle(state);
                      return (
                        <tr key={`${svc.id}_${inst?.id || idx}`}>
                          <td>
                            <div style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: 12 }}>{svc.name}</div>
                            <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                              {inst ? inst.instanceId : 'No instances recorded'}
                            </div>
                          </td>
                          <td>
                            <span style={{ fontSize: 10, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{svc.environment}</span>
                          </td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>
                            {inst ? `v${inst.sdkVersion} • ${inst.runtime?.language || 'js'} ${inst.runtime?.version || ''}` : '—'}
                          </td>
                          <td>
                            <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 9999, color: stBadge.color, background: stBadge.bg }}>
                              {stBadge.label}
                            </span>
                          </td>
                          <td>
                            <span style={{ fontSize: 11, color: svc.applicationHealth === 'degraded' ? '#F59E0B' : '#10B981' }}>
                              {svc.applicationHealth || 'healthy'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                            {inst?.lastHeartbeatAt ? new Date(inst.lastHeartbeatAt).toLocaleTimeString() : 'Never'}
                            {inst?.lastTelemetryAt ? (
                              <div style={{ color: 'var(--text-muted)' }}>tel: {new Date(inst.lastTelemetryAt).toLocaleTimeString()}</div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 4. RECENT INCIDENTS + TRACES + RECENT ACTIVITY */}
        <div className="tp-two-col">
          <div className="tp-card">
            <div className="tp-card-header">
              <div className="tp-card-title">
                <AlertTriangle size={14} style={{ color: 'var(--accent-gold)' }} />
                <span>Recent incidents</span>
              </div>
              <button className="tp-card-link" onClick={() => navigate('/incidents')}>
                <span>View all</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {recentIncidentsList.length === 0 ? (
              <div style={{ padding: '18px 0', color: 'var(--text-muted)', fontSize: 12 }}>
                No incidents captured for this project yet.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="tp-table">
                  <thead>
                    <tr>
                      <th>INCIDENT</th>
                      <th>SERVICE</th>
                      <th>STATUS</th>
                      <th style={{ textAlign: 'right' }}>UPDATED</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentIncidentsList.map((inc) => (
                      <tr key={inc.id} className="clickable" onClick={() => navigate(`/incidents/${inc.id}`)}>
                        <td style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-primary)', fontWeight: 500 }}>
                          {inc.title}
                        </td>
                        <td style={{ color: 'var(--text-muted)' }}>{inc.service}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: inc.statusColor }} />
                            <span>{inc.status}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{inc.updated}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="tp-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div className="tp-card-header">
                <div className="tp-card-title">
                  <Activity size={14} style={{ color: 'var(--accent-gold)' }} />
                  <span>Trace activity</span>
                </div>
                <button className="tp-card-link" onClick={() => navigate('/traces')}>
                  <span>View traces</span>
                  <ArrowRight size={12} />
                </button>
              </div>

              <div style={{ marginTop: 4, marginBottom: 14 }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>
                  {avgTraceDurationMs} <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' }}>ms</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  {totalTraces} trace{totalTraces === 1 ? '' : 's'} recorded in window
                </div>
              </div>
            </div>

            {timelineNodes.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>No recent telemetry or SDK events recorded.</div>
            ) : (
              <div className="tp-timeline">
                {timelineNodes.map((node) => (
                  <div key={node.id} className="tp-timeline-node">
                    <div className="tp-timeline-dot" />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                        <span style={{ fontWeight: 600 }}>{node.title}</span>
                        <span style={{ color: 'var(--text-muted)' }}> — </span>
                        <span style={{ color: 'var(--text-secondary)' }}>{node.detail}</span>
                      </div>
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{node.time}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: RAG READINESS, ACTIVITY FEED, WEBSITE SCANNER */}
      <div className="tp-side-col">
        {/* 1. RAG SOURCE INDEXING READINESS */}
        <div className="tp-card">
          <div className="tp-card-header">
            <div className="tp-card-title">
              <Cpu size={14} style={{ color: 'var(--accent-gold)' }} />
              <span>Source indexing</span>
            </div>
            <button className="tp-card-link" onClick={() => navigate('/settings')}>
              <span>Details</span>
              <ChevronRight size={12} />
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Source Indexed</span>
              <span style={{ color: (ragReadiness.indexedChunks ?? 0) > 0 ? 'var(--success)' : 'var(--warning)', fontWeight: 600 }}>
                {ragReadiness.indexedFiles ?? 0} files • {ragReadiness.indexedChunks ?? 0} chunks
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Embedding Model</span>
              <span style={{ color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                {ragReadiness.embeddingModel || 'nvidia/nemotron-3.5-embed-8b:free'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Vector Dimensions</span>
              <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                {ragReadiness.targetDimensions ?? 1024} dims
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Diagnosis Provider</span>
              <span style={{ color: ragReadiness.diagnosisProviderAvailable ? 'var(--success)' : 'var(--warning)', fontWeight: 600 }}>
                {ragReadiness.diagnosisProviderAvailable ? 'Configured' : 'Key Required'}
              </span>
            </div>
          </div>
        </div>

        {/* 2. ACTIVITY FEED CARD */}
        <div className="tp-card">
          <div className="tp-card-header">
            <div className="tp-card-title">
              <Radio size={14} style={{ color: connBadge.color }} />
              <span>Activity feed</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: connBadge.color, fontWeight: 600 }}>
              <span className="tp-live-dot" style={{ backgroundColor: connBadge.color, boxShadow: 'none', animation: 'none' }} />
              <span>{connBadge.label}</span>
            </div>
          </div>

          {activityFeedEvents.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 12, padding: '8px 0' }}>
              No SDK heartbeats, incidents, or indexing events yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {activityFeedEvents.map((evt) => (
                <div key={evt.id} className="tp-feed-item">
                  <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: evt.dotColor, marginTop: 5, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>{evt.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1, lineHeight: 1.3 }}>{evt.desc}</div>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap', marginTop: 1 }}>{evt.time}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. WEBSITE SCANNER CARD */}
        <div className="tp-card">
          <div className="tp-card-header" style={{ marginBottom: 10 }}>
            <div className="tp-card-title">
              <Globe size={14} style={{ color: 'var(--accent-primary)' }} />
              <span>Website scanner</span>
            </div>
            <span className="tp-badge-ai">AI</span>
          </div>

          <form onSubmit={handleRunScan} style={{ marginTop: 8 }}>
            <div className="tp-scanner-input-box">
              <LinkIcon size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                type="text"
                className="tp-scanner-input"
                placeholder="https://example.com"
                value={scanUrl}
                onChange={(e) => setScanUrl(e.target.value)}
                aria-label="Website Target URL"
              />
            </div>

            <button type="submit" className="tp-scan-btn" disabled={isStartingScan}>
              <Play size={12} fill="#ffffff" />
              <span>{isStartingScan ? 'Starting Scan...' : 'Run scan'}</span>
            </button>
          </form>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 12 }}>
            <span>Recent scans: {scannerSummary?.totalScans ?? 0}</span>
            <span>Last issues: {scannerSummary?.lastIssues ?? 0}</span>
          </div>

          <div style={{ marginTop: 8 }}>
            <button className="tp-card-link" onClick={() => navigate('/dashboard/website-scanner')} style={{ fontSize: 12 }}>
              <span>Open Website Scanner</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div></>
  );
}
