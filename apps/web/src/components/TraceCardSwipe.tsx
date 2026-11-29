import { useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'motion/react';

type Props = {
  spans: string[][];
  selected: number;
  onSelect: (index: number) => void;
};

const gap = 16;
const spring = { type: 'spring', stiffness: 330, damping: 30 } as const;

function SpanCard({ span, index, stride, x, active }: {
  span: string[]; index: number; stride: number; x: MotionValue<number>; active: boolean;
}) {
  const [name, duration, status, description] = span;
  const center = -index * stride;
  const rotateY = useTransform(x, [center - stride, center, center + stride], [90, 0, -90]);
  const reduced = useReducedMotion();
  return <motion.article className="signal-span-card" aria-hidden={!active} style={{ rotateY: reduced ? 0 : rotateY }}>
    <div><small>{status}</small><code>{duration}</code></div>
    <h3>{name}</h3><p>{description}</p>
  </motion.article>;
}

// Watermelon Card Swipe, sized to the explorer and controlled by its service list.
export default function TraceCardSwipe({ spans, selected, onSelect }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const x = useMotionValue(0);
  const reduced = useReducedMotion();
  const stride = width + gap;
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const control = animate(x, -selected * stride, reduced ? { duration: 0 } : spring);
    return () => control.stop();
  }, [selected, stride, reduced, x]);
  return <div className="signal-swipe" ref={viewport} role="group" aria-label="Swipeable service spans">
    <motion.div className="signal-swipe-track" drag="x" dragMomentum={false}
      dragConstraints={{ left: -(spans.length - 1) * stride, right: 0 }}
      style={{ x, gap, perspective: 1000, perspectiveOrigin: selected * stride + width / 2 }}
      onDragEnd={(_, { offset, velocity }) => {
        const direction = offset.x < -50 || velocity.x < -500 ? 1 : offset.x > 50 || velocity.x > 500 ? -1 : 0;
        const next = Math.max(0, Math.min(spans.length - 1, selected + direction));
        if (next === selected) animate(x, -selected * stride, reduced ? { duration: 0 } : spring);
        else onSelect(next);
      }}>
      {spans.map((span, index) => <SpanCard key={span[0]} span={span} index={index} stride={stride} x={x} active={selected === index}/>)}
    </motion.div>
    <span className="sr-only" role="status">{spans[selected].join('. ')}</span>
  </div>;
}
