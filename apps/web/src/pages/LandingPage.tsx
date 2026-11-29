import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUp, ArrowUpRight, Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import TraceCardSwipe from '../components/TraceCardSwipe';
import SignalField from '../components/SignalField';
import './landing.css';
import ScrollMotion from '../components/ScrollMotion';

const tools = [
  ['Incident management', 'Group related errors and see which services are affected.', '/incidents'],
  ['Distributed traces', 'Follow a request across service boundaries and inspect slow spans.', '/traces'],
  ['Service health', 'Review error activity and changes in service health.', '/dashboard'],
  ['AI diagnosis', 'Compare suggested root causes with the evidence from an incident.', '/incidents'],
  ['Website scanner', 'Scan a website and inspect its health report.', '/dashboard/website-scanner'],
];
const sample = [
  ['API gateway', '842 ms', 'Upstream error', 'The gateway returned HTTP 502 after checkout failed. Its span includes both downstream services.'],
  ['Checkout', '778 ms', 'Dependency error', 'Checkout waited on payments and returned the resulting error to the gateway.'],
  ['Payments', '736 ms', 'Provider timeout', 'The payment provider missed its deadline. This is the first failing span in this request.'],
];
function Brand() {
  return <a className="signal-brand" href="#hero" aria-label="TracePilot home"><i aria-hidden="true" />TracePilot</a>;
}
function Lines({ text }: { text: string[] }) {
  return text.map((line, i) => <span key={line} className="signal-mask"><span className="signal-line">{line}{i < text.length - 1 ? ' ' : ''}</span></span>);
}

// Sample the reference's quartic and exponential curves as WAAPI keyframes.
function revealFrames(rotation: number, expo: boolean) {
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const remaining = expo && i < 40 ? 2 ** (-10*t) : (1-t) ** 4;
    return { transform: `translateY(${remaining*120}%) rotate(${remaining*rotation}deg)`, offset: t };
  });
}
function useEntrances(root: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const node = root.current;
    if (!node || typeof Element.prototype.animate !== 'function') return;
    const animations: Animation[] = [];
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        play(entry.target);
      }
    });
    function play(group: Element) {
      if (motion.matches) return;
      const type = group.getAttribute('data-reveal');
      const lines = Array.from(group.querySelectorAll<HTMLElement>('.signal-line'));
      const action = type === 'action';
      const body = type === 'summary' || type === 'paragraph';
      const frames = revealFrames(action ? 2 : body ? 7 : 0, action);
      const delay = type === 'summary' ? 1000 : action ? 1500 : type === 'paragraph' ? 500 : 0;
      const duration = type === 'section' ? 1500 : type === 'paragraph' ? 800 : 1000;
      lines.forEach((line, i) => {
        const stagger = lines.length > 1 ? 100*i*i/(lines.length-1) : 0;
        const anim = line.animate(frames, { duration, delay: 16 + delay + stagger, fill: 'backwards' });
        animations.push(anim);
      });
    }
    for (const group of node.querySelectorAll('[data-reveal]')) {
      if (group.closest('.signal-hero')) play(group);
      else observer.observe(group);
    }
    const stop = () => { if (motion.matches) animations.forEach(a => a.cancel()); };
    motion.addEventListener('change',stop);
    return () => { observer.disconnect(); motion.removeEventListener('change',stop); animations.forEach(a=>a.cancel()); };
  }, [root]);
}
export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { theme, toggleTheme } = useTheme();
  const [menu, setMenu] = useState(false);
  const [span, setSpan] = useState(2);
  useEntrances(root);
  useEffect(() => {
    const oldTitle = document.title;
    document.title = 'TracePilot | Follow the trace';
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menu) { setMenu(false); menuButton.current?.focus(); }
    };
    document.addEventListener('keydown', close);
    return () => { document.title = oldTitle; document.removeEventListener('keydown', close); };
  }, [menu]);


  return <div className="signal-page" ref={root} data-theme={theme}>
    <ScrollMotion />
    <a className="signal-skip" href="#main">Skip to content</a>
    <header className="signal-nav">
      <Brand />
      <nav id="signal-links" aria-label="Site navigation" data-open={menu} onClick={()=>setMenu(false)}>
        <a href="#about">Overview</a><a href="#product">Platform</a><a href="#how-it-works">Workflow</a>
      </nav>
      <button className="signal-round" type="button" onClick={toggleTheme} aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'}>{theme==='dark'?<Sun/>:<Moon/>}</button>
      <Link className="signal-pill" to="/auth?mode=signin">Sign in / Sign up</Link>
      <button className="signal-round signal-menu" ref={menuButton} aria-expanded={menu} aria-controls="signal-links" aria-label={menu?'Close navigation':'Open navigation'} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
    </header>
    <main id="main" className="signal-story">
      <div className="signal-stage-layer" aria-hidden="true">
        <div className="signal-stage"><SignalField light={theme==='light'}/></div>
      </div>
      <section id="hero" className="signal-hero signal-frame" aria-labelledby="signal-title">
        <h1 id="signal-title" className="signal-title" data-reveal="title"><Lines text={['Trace the','fault to its','source.']} /></h1>
        <div className="signal-hero-body">
          <p className="signal-tag" data-reveal="summary"><Lines text={['Incident observability']} /></p>
          <p className="signal-summary" data-reveal="summary"><Lines text={['Follow a request across services.','Compare its errors and timings with','AI diagnosis to find the first failure','and see what happened next.']} /></p>
          <div className="signal-hero-action" data-reveal="action"><span className="signal-mask"><span className="signal-line signal-action-in"><a className="signal-pill" href="#demo">Explore a trace <ArrowRight size={16}/></a></span></span>
          </div>
        </div>
      </section>
      <section className="signal-intro signal-frame" id="about">
        <div><h2 data-reveal="section"><Lines text={['See the whole','request.']}/></h2>
        <p data-reveal="paragraph"><Lines text={['One incident can cross several services.','TracePilot puts their errors and timings','together so the first failure is easier to find.']}/></p></div>
      </section>
      <section className="signal-section signal-frame" id="product">
        <h2 data-reveal="section"><Lines text={['Inside','TracePilot.']}/></h2>
        <div className="signal-tools">{tools.map(([name,detail,url])=><Link key={name} to={url}><div><h3>{name}</h3><p>{detail}</p></div><ArrowRight aria-hidden="true"/></Link>)}</div>
      </section>
      <section className="signal-demo signal-frame" id="demo" aria-labelledby="demo-title">
        <header className="trace-blog-heading">
          <h2 data-reveal="section" id="demo-title"><Lines text={['Trace explorer.']}/></h2>
          <Link className="signal-shiny" to="/traces">Open traces <ArrowUpRight size={16} aria-hidden="true"/></Link>
        </header>
        <div className="trace-blog-grid">
          {sample.map(([name, time, status, description]) => (
            <article className="trace-blog-card" key={name}>
              <div className="trace-blog-meta"><span>{status}</span><code>{time}</code></div>
              <h3>{name}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
        <div className="trace-blog-mobile">
          <div className="trace-blog-picker" role="group" aria-label="Service spans">
            {sample.map(([name], i) => <button key={name} onClick={() => setSpan(i)} aria-pressed={span === i}>{name}</button>)}
          </div>
          <TraceCardSwipe spans={sample} selected={span} onSelect={setSpan}/>
        </div>
      </section>
      <section className="signal-section signal-frame" id="how-it-works">
        <h2 data-reveal="section"><Lines text={['From alert','to answer.']}/></h2>
        <ol>{[
          ['Detect the incident','Group related errors and identify which requests are affected.'],
          ['Follow the trace','Inspect each span to see where latency or an error first appeared.'],
          ['Review the diagnosis','Compare the suggested root cause with the evidence before choosing a fix.'],
        ].map(([name,detail])=><li key={name}><h3>{name}</h3><p>{detail}</p></li>)}</ol>
      </section>
      <section className="signal-close signal-frame" id="pricing"><h2 data-reveal="section"><Lines text={['Investigate your','next incident.']}/></h2><Link className="signal-pill" to="/auth?mode=signin">Sign in / Sign up <ArrowRight size={16} aria-hidden="true" /></Link></section>
    </main>
    <footer className="signal-footer" id="features">
      <div className="signal-frame signal-footer-inner">
        <div className="signal-footer-top">
          <nav className="signal-footer-primary" aria-label="Explore TracePilot">
            <a href="#about">Overview</a>
            <a href="#product">Platform</a>
            <a href="#how-it-works">Workflow</a>
          </nav>
          <div className="signal-footer-intro">
            <h2>Investigate production errors with evidence you can review.</h2>
            <p>Connect stack traces to relevant source code and see the evidence behind each suggested cause.</p>
            <Link to="/auth">Create an account <ArrowRight size={20} aria-hidden="true" /></Link>
          </div>
        </div>
        <nav className="signal-footer-utility" aria-label="TracePilot resources">
          <Link to="/projects">SDK setup <ArrowUpRight size={16} aria-hidden="true" /></Link>
          <a href="#demo">Sample incident <ArrowUpRight size={16} aria-hidden="true" /></a>
          <Link to="/auth?mode=signin">Sign in <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </nav>
        <a className="signal-footer-wordmark" href="#hero" aria-label="TracePilot home">
          <i aria-hidden="true" />TracePilot
        </a>
        <div className="signal-footer-meta">
          <p>TracePilot · Evidence-driven incident diagnosis</p>
          <a href="#hero"><span>Back to top</span> <ArrowUp size={16} aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  </div>;
}
