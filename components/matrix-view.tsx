'use client';

import {
  IMPORTANCE_THRESHOLD,
  type Quadrant,
  type Task,
  displayImportance,
  formatShort,
  progress,
  progressToX,
  quadrantOf,
  relativeWord,
  spreadY,
} from '@/lib/drift';

// SVG viewBox is fixed; the container scales it to fit.
const W = 1000;
const H = 560;
const L = 70; // plot left
const R = W - 30; // plot right
const T = 44; // plot top
const B = H - 46; // plot bottom
const midX = (L + R) / 2;
const midY = (T + B) / 2;

// Quadrant accents — mirror the CSS custom properties in globals.css so the
// matrix stays visually anchored to the rest of the UI.
const QUAD_HEX: Record<Quadrant, string> = {
  do: '#d87c4a',
  schedule: '#3fa6a0',
  delegate: '#c9a227',
  drop: '#6e6a8f',
};

const QUAD_TINT: Record<Quadrant, string> = {
  do: 'rgba(216,124,74,0.055)',
  schedule: 'rgba(63,166,160,0.060)',
  delegate: 'rgba(201,162,39,0.055)',
  drop: 'rgba(110,106,143,0.060)',
};

const MONO = 'var(--font-mono)';

type DotPlacement = {
  task: Task;
  x: number;
  y: number;
  color: string;
  trail: boolean;
  overdue: boolean;
};

export function MatrixView({
  tasks,
  today,
  onSelect,
}: {
  tasks: Task[];
  today: string;
  onSelect: (task: Task) => void;
}) {
  const live = tasks.filter((t) => !t.done);
  const placed: { x: number; y: number }[] = [];
  const dots: DotPlacement[] = [];

  for (const task of live) {
    const x = placeX(task, today);
    const yBase = importanceToY(displayImportance(task));
    const yJitter = (task.scatter - 0.5) * 30;
    const y = spreadY(placed, x, T + 26, B - 26, yBase + yJitter);
    placed.push({ x, y });

    const quadrant = quadrantOf(task, today);
    const trail = task.kind === 'oneoff' && (progress(task, today) ?? 0) > 0.5;
    const overdue =
      task.kind === 'oneoff' && task.deadline != null && task.deadline < today;

    dots.push({ task, x, y, color: QUAD_HEX[quadrant], trail, overdue });
  }

  return (
    <div className="bg-card/60 border-border/60 overflow-hidden rounded-lg border backdrop-blur">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Eisenhower matrix. Tasks drift left as their deadline nears."
        className="block w-full"
      >
        {/* faint quadrant tints */}
        <rect x={L} y={T} width={midX - L} height={midY - T} fill={QUAD_TINT.do} />
        <rect x={midX} y={T} width={R - midX} height={midY - T} fill={QUAD_TINT.schedule} />
        <rect x={L} y={midY} width={midX - L} height={B - midY} fill={QUAD_TINT.delegate} />
        <rect x={midX} y={midY} width={R - midX} height={B - midY} fill={QUAD_TINT.drop} />

        {/* axis cross + frame */}
        <line x1={midX} y1={T} x2={midX} y2={B} className="stroke-border" strokeWidth={1} />
        <line x1={L} y1={midY} x2={R} y2={midY} className="stroke-border" strokeWidth={1} />
        <rect
          x={L}
          y={T}
          width={R - L}
          height={B - T}
          fill="none"
          className="stroke-border"
          strokeWidth={1}
          rx={6}
        />

        {/* quadrant labels (corners) */}
        <QuadrantLabel x={L + 12} y={T + 22} anchor="start" color={QUAD_HEX.do}>
          DO NOW
        </QuadrantLabel>
        <QuadrantLabel x={R - 12} y={T + 22} anchor="end" color={QUAD_HEX.schedule}>
          SCHEDULE
        </QuadrantLabel>
        <QuadrantLabel x={L + 12} y={B - 12} anchor="start" color={QUAD_HEX.delegate}>
          DELEGATE
        </QuadrantLabel>
        <QuadrantLabel x={R - 12} y={B - 12} anchor="end" color={QUAD_HEX.drop}>
          DROP / LATER
        </QuadrantLabel>

        {/* axis captions */}
        <AxisCaption x={midX} y={22} anchor="middle">
          IMPORTANT ↑
        </AxisCaption>
        <AxisCaption x={midX} y={H - 14} anchor="middle">
          ↓ NOT IMPORTANT
        </AxisCaption>
        <AxisCaption x={34} y={midY} anchor="middle" rotate={`rotate(-90 34 ${midY})`}>
          OUT OF TIME
        </AxisCaption>
        <AxisCaption
          x={R + 14}
          y={midY}
          anchor="middle"
          rotate={`rotate(90 ${R + 14} ${midY})`}
        >
          TIME TO SPARE
        </AxisCaption>

        {dots.map((dot) => (
          <Dot key={dot.task.id} {...dot} today={today} onSelect={onSelect} />
        ))}
      </svg>
    </div>
  );
}

// X position rules:
//   - one-off: drifts left based on progress() (or scatters in the right half if undated)
//   - repeating: fixed within the urgent/not-urgent half it lives in; jittered by scatter
function placeX(task: Task, today: string): number {
  if (task.kind === 'repeating') {
    const [lo, hi] = task.isUrgent ? [L + 22, midX - 22] : [midX + 22, R - 22];
    return lo + (hi - lo) * (0.15 + 0.8 * task.scatter);
  }
  const p = progress(task, today);
  if (p == null) {
    // undated: scatter in the right half (matches prototype)
    return midX + (R - 22 - midX) * (0.15 + 0.8 * task.scatter);
  }
  return progressToX(p, L + 22, R - 22);
}

function importanceToY(importance: number): number {
  const norm = (Math.min(Math.max(importance, 1), 10) - 1) / 9;
  return B - 30 - norm * (B - 30 - (T + 30));
}

function QuadrantLabel({
  x,
  y,
  anchor,
  color,
  children,
}: {
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
  color: string;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontFamily={MONO}
      fontSize={10.5}
      fontWeight={500}
      letterSpacing={1.6}
      fill={color}
      opacity={0.9}
    >
      {children}
    </text>
  );
}

function AxisCaption({
  x,
  y,
  anchor,
  rotate,
  children,
}: {
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
  rotate?: string;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontFamily={MONO}
      fontSize={10}
      letterSpacing={2}
      className="fill-muted-foreground"
      transform={rotate}
    >
      {children}
    </text>
  );
}

function Dot({
  task,
  x,
  y,
  color,
  trail,
  overdue,
  today,
  onSelect,
}: DotPlacement & { today: string; onSelect: (task: Task) => void }) {
  const important = displayImportance(task) >= IMPORTANCE_THRESHOLD;
  const r = important ? 8 : 6.5;
  const label = clipTitle(task.title, 18);

  return (
    <g
      role="button"
      tabIndex={0}
      onClick={() => onSelect(task)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(task);
        }
      }}
      className="cursor-pointer focus:outline-none"
    >
      {trail && (
        <line
          x1={x}
          y1={y}
          x2={Math.min(x + 34, R - 30)}
          y2={y}
          stroke={color}
          strokeWidth={1.5}
          opacity={0.18}
          strokeDasharray="2 3"
        />
      )}
      {overdue && (
        <circle cx={x} cy={y} r={r + 4} fill="none" stroke={color} strokeWidth={1.5} opacity={0.5} />
      )}
      {/* Invisible hit-area so the entire vicinity of the dot is clickable, not just the visible circle. */}
      <circle cx={x} cy={y} r={r + 12} fill="transparent" />
      <circle cx={x} cy={y} r={r} fill={color} />
      <circle
        cx={x}
        cy={y}
        r={r}
        fill="none"
        className="stroke-background"
        strokeWidth={1.5}
      />
      <text
        x={x}
        y={y - r - 7}
        textAnchor="middle"
        fontSize={11}
        className="fill-foreground pointer-events-none"
        opacity={0.92}
      >
        {label}
      </text>
      <title>{tooltipText(task, today)}</title>
    </g>
  );
}

function tooltipText(task: Task, today: string): string {
  const parts = [task.title];
  if (task.kind === 'oneoff') {
    if (task.urgent) parts.push(`urgent ${formatShort(task.urgent)}`);
    if (task.deadline) parts.push(`due ${formatShort(task.deadline)} (${relativeWord(task.deadline, today)})`);
    if (!task.urgent && !task.deadline) parts.push('no dates');
  } else {
    parts.push(`repeats — next due ${formatShort(task.deadline)}`);
    if (task.missCount > 0) parts.push(`missed ${task.missCount}×`);
  }
  return parts.join(' · ');
}

function clipTitle(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
