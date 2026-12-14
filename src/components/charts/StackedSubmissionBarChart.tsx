export interface StackedSubmissionBarItem {
  label: string;
  onTime: number;
  late: number;
  missing: number;
}

export function StackedSubmissionBarChart({
  items,
  ariaLabel,
}: {
  items: StackedSubmissionBarItem[];
  ariaLabel: string;
}) {
  if (items.length === 0) return null;

  const totals = items.map((i) => i.onTime + i.late + i.missing);
  const maxTotal = Math.max(1, ...totals);

  const rowHeight = 42;
  const labelWidth = 170;
  const barAreaWidth = 420;
  const rightPad = 90;
  const svgWidth = labelWidth + barAreaWidth + rightPad;
  const svgHeight = items.length * rowHeight + 24;

  return (
    <div className="bg-[var(--sheet)] border border-[var(--rule)] p-5 overflow-x-auto">
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full max-w-[700px] h-auto"
      >
        {[0.25, 0.5, 0.75, 1].map((frac) => {
          const x = labelWidth + barAreaWidth * frac;
          return (
            <line
              key={frac}
              x1={x}
              y1={8}
              x2={x}
              y2={svgHeight - 8}
              stroke="var(--rule)"
              strokeWidth="1"
            />
          );
        })}

        {items.map((item, idx) => {
          const y = 14 + idx * rowHeight;
          const onTimeW = (item.onTime / maxTotal) * barAreaWidth;
          const lateW = (item.late / maxTotal) * barAreaWidth;
          const missingW = (item.missing / maxTotal) * barAreaWidth;
          const totalW = onTimeW + lateW + missingW;
          const displayLabel =
            item.label.length > 22
              ? `${item.label.slice(0, 20)}...`
              : item.label;

          return (
            <g key={`${item.label}-${idx}`}>
              <text
                x={0}
                y={y + 16}
                fill="var(--ink)"
                fontSize="13"
                fontWeight="600"
              >
                {displayLabel}
              </text>

              {onTimeW > 0 && (
                <rect
                  x={labelWidth}
                  y={y + 3}
                  width={onTimeW}
                  height={18}
                  fill="var(--ink)"
                />
              )}
              {lateW > 0 && (
                <rect
                  x={labelWidth + onTimeW}
                  y={y + 3}
                  width={lateW}
                  height={18}
                  fill="var(--graphite)"
                />
              )}
              {missingW > 0 && (
                <rect
                  x={labelWidth + onTimeW + lateW}
                  y={y + 3}
                  width={missingW}
                  height={18}
                  fill="var(--redpen)"
                />
              )}

              <text
                x={labelWidth + totalW + 8}
                y={y + 16}
                fill="var(--graphite)"
                fontSize="12"
              >
                {item.onTime + item.late} / {item.missing} miss
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-[13px] text-[var(--graphite)] mt-2 mb-0">
        Dark ink: on time · Graphite: late · Red pen: missing
      </p>
    </div>
  );
}

