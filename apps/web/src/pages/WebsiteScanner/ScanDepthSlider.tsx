import { motion, useReducedMotion } from 'motion/react';

export const scanDepths = [
  { value: 'quick', label: 'Quick', pages: 5 },
  { value: 'standard', label: 'Standard', pages: 15 },
  { value: 'deep', label: 'Deep', pages: 50 },
] as const;

export type ScanDepth = typeof scanDepths[number]['value'];

// Adapted from Watermelon's Adaptive Slider for three discrete scan presets.
export default function ScanDepthSlider({ value, onChange }: { value: ScanDepth; onChange: (value: ScanDepth) => void }) {
  const reducedMotion = useReducedMotion();
  const index = scanDepths.findIndex((depth) => depth.value === value);
  const depth = scanDepths[index];
  const fillWidth = `calc(${index * 50}% + ${(2 - index) * 20}px)`;
  const thumbPosition = `calc(${index * 50}% - ${index * 20}px)`;
  const transition = reducedMotion ? { duration: 0 } : { type: 'spring' as const, stiffness: 350, damping: 32 };

  return (
    <div className="scan-depth" data-depth={value}>
      <div className="scan-depth-heading">
        <label htmlFor="scan-depth">Scan depth</label>
        <span className="scan-depth-value">{depth.label} · Up to {depth.pages} pages</span>
      </div>
      <div className="scan-depth-track">
        <div className="scan-depth-ticks" aria-hidden="true"><i /><i /><i /></div>
        <motion.div className="scan-depth-fill" initial={false} animate={{ width: fillWidth }} transition={transition} />
        <motion.div className="scan-depth-thumb" initial={false} animate={{ left: thumbPosition }} transition={transition} />
        <input
          id="scan-depth"
          type="range"
          min={0}
          max={scanDepths.length - 1}
          step={1}
          value={index}
          aria-valuetext={`${depth.label}, up to ${depth.pages} pages`}
          onChange={(event) => onChange(scanDepths[event.currentTarget.valueAsNumber].value)}
        />
      </div>
      <div className="scan-depth-labels" aria-hidden="true">
        {scanDepths.map((preset) => <span key={preset.value}>{preset.label}</span>)}
      </div>
    </div>
  );
}
