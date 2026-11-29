import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Globe, Play, AlertTriangle, RefreshCw, Check } from 'lucide-react';
import { fetchApi } from '../../api';
import ScanDepthSlider, { type ScanDepth } from './ScanDepthSlider';

import RecentWebsiteAudits, { type WebsiteAudit } from './RecentWebsiteAudits';

export default function WebsiteScannerPage() {
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [scanType, setScanType] = useState<ScanDepth>('quick');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentScans, setRecentScans] = useState<WebsiteAudit[]>([]);
  const [loadingScans, setLoadingScans] = useState(true);
  const [historyError, setHistoryError] = useState(false);

  // Advanced toggles
  const [categories, setCategories] = useState({
    accessibility: true,
    responsive: true,
    security: true,
    seo: true
  });

  const loadPastScans = async () => {
    setLoadingScans(true);
    setHistoryError(false);
    try {
      const res = await fetchApi('/website-scans');
      if (res.success && Array.isArray(res.data)) {
        setRecentScans(res.data);
      } else {
        setHistoryError(true);
      }
    } catch {
      setHistoryError(true);
    } finally {
      setLoadingScans(false);
    }
  };

  useEffect(() => {
    loadPastScans();
  }, []);

  const handleStartScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let cleanUrl = url.trim();
    if (!cleanUrl) {
      setError('Please enter a website URL.');
      return;
    }
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`;
    }

    setSubmitting(true);
    try {
      const res = await fetchApi('/website-scans', {
        method: 'POST',
        body: JSON.stringify({
          url: cleanUrl,
          scanType,
          configuration: {
            engine: 'crawl4ai',
            enableAccessibility: categories.accessibility,
            enableResponsive: categories.responsive,
            enableSecurity: categories.security,
            enableSeo: categories.seo
          }
        })
      });

      if (res.success && res.data?.id) {
        navigate(`/dashboard/website-scanner/scans/${res.data.id}`);
      } else {
        setError(res.message || 'Failed to start scan.');
      }
    } catch (err: any) {
      setError(err.message || 'Error initiating scan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '24px 16px' }}>
      {/* Header Banner */}
      <div className="page-header scanner-head" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <div style={{
            background: 'var(--action)',
            padding: 10,
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Globe size={24} color="#ffffff" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
              Website scanner
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
              Find website bugs, broken functionality, responsive overflows, performance bottlenecks, and WCAG accessibility issues with automated browser testing.
            </p>
          </div>
        </div>
      </div>

      <div className="scanner-card-shell">
        <form className="scanner-form" onSubmit={handleStartScan}>
          <div className="scanner-url-row">
            <div className="scanner-url-field">
              <label htmlFor="scan-url">Target Website URL</label>
              <div className="scanner-url-input">
                <Globe size={18} aria-hidden="true" />
                <input
                  id="scan-url"
                  type="text"
                  inputMode="url"
                  placeholder="https://example.com"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
            </div>
            <button className="scanner-submit" type="submit" disabled={submitting}>
              {submitting ? (
                <><RefreshCw size={16} aria-hidden="true" /> Starting…</>
              ) : (
                <><Play size={16} fill="currentColor" aria-hidden="true" /> Start Automated Scan</>
              )}
            </button>
          </div>

          <div className="scanner-options">
            <ScanDepthSlider value={scanType} onChange={setScanType} />
            <fieldset className="scan-audit">
              <legend>Enabled audit modules</legend>
              <div className="scan-audit-options">
                {([
                  ['accessibility', 'Accessibility'],
                  ['seo', 'SEO'],
                  ['responsive', 'Responsive'],
                  ['security', 'Security'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="scan-audit-option">
                    <input
                      type="checkbox"
                      checked={categories[key]}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setCategories((previous) => ({ ...previous, [key]: checked }));
                      }}
                    />
                    <span className="scan-audit-check" aria-hidden="true"><Check size={13} strokeWidth={2.8} /></span>
                    {label}
                  </label>
                ))}
              </div>
              <p className="scan-audit-hint">Responsive and security options apply when a local browser is used.</p>
            </fieldset>
          </div>

          {error && (
            <div role="alert" style={{
              marginTop: 16,
              padding: '10px 14px',
              backgroundColor: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              borderRadius: 8,
              color: 'var(--danger)',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}>
              <AlertTriangle size={16} /> {error}
            </div>
          )}
        </form>
      </div>

      <RecentWebsiteAudits audits={recentScans} loading={loadingScans} loadError={historyError} onRefresh={loadPastScans} />
    </div>
  );
}
