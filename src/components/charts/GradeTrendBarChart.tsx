export interface GradeTrendItem {
  label: string;
  percentage: number;
  scoreLabel: string;
}

export function GradeTrendBarChart({
  items,
  ariaLabel,
}: {
  items: GradeTrendItem[];
  ariaLabel: string;
}) {
  if (items.length === 0) return null;

  const colWidth = 96;
  const leftPad = 40;
  const chartHeight = 140;
  const topPad = 20;
  const bottomPad = 36;
  const svgWidth = Math.max(360, leftPad + items.length * colWidth + 20);
  const svgHeight = topPad + chartHeight + bottomPad;

  return (
    <div className="bg-[var(--sheet)] border border-[var(--rule)] p-5 overflow-x-auto">
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full max-w-[700px] h-auto"
      >
        {[0, 50, 100].map((pct) => {
          const y = topPad + chartHeight - (pct / 100) * chartHeight;
          return (
            <g key={pct}>
              <line
                x1={leftPad}
                y1={y}
                x2={svgWidth - 10}
                y2={y}
                stroke="var(--rule)"
                strokeWidth="1"
              />
              <text
                x={0}
                y={y + 4}
                fill="var(--graphite)"
                fontSize="11"
              >
                {pct}%
              </text>
            </g>
          );
        })}

        {items.map((item, idx) => {
          const barW = 36;
          const x = leftPad + idx * colWidth + 24;
          const barH = Math.max(2, (item.percentage / 100) * chartHeight);
          const y = topPad + chartHeight - barH;
          const shortLabel =
            item.label.length > 12 ? `${item.label.slice(0, 10)}..` : item.label;

          return (
            <g key={`${item.label}-${idx}`}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                fill="var(--ink)"
              />
              <text
                x={x + barW / 2}
                y={y - 6}
                textAnchor="middle"
                fill="var(--ink)"
                fontSize="12"
                fontWeight="600"
              >
                {item.percentage}%
              </text>
              <text
                x={x + barW / 2}
                y={topPad + chartHeight + 18}
                textAnchor="middle"
                fill="var(--graphite)"
                fontSize="12"
              >
                {shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

