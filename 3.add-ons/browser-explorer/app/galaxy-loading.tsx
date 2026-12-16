// Deterministic positions keep the static export and hydration identical.
// Paint the stars together so only two layers need to move.
function spiral(seed: number, count: number) {
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: count }, (_, i) => {
    const radius = 46 * random();
    const angle = i * Math.PI + radius * 0.14 + (random() - 0.5) * 1.25;
    const x = (radius * Math.cos(angle)).toFixed(2);
    const y = (radius * Math.sin(angle)).toFixed(2);
    const colour = ["#fff", "#a1dcff", "#ccbaff", "#82acff"][i % 4];
    return `${x}vmin ${y}vmin 0 ${random().toFixed(1)}px ${colour}`;
  }).join(",");
}

const dust = spiral(37, 480);
const stars = spiral(71, 160);

export default function GalaxyLoading() {
  return <div className="galaxy-loading" role="status">
    <span className="sr-only">Loading…</span>
    <div className="galaxy-disc" aria-hidden="true">
      <div style={{ boxShadow: dust }} />
      <div style={{ boxShadow: stars }} />
    </div>
  </div>;
}
