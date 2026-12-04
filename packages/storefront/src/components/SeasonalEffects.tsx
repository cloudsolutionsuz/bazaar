import { useMemo, type CSSProperties } from "react";

type Season = "winter" | "spring" | "summer" | "autumn";

function getCurrentSeason(date: Date): Season {
  const month = date.getMonth(); // 0 = January
  if (month === 11 || month === 0 || month === 1) return "winter";
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  return "autumn";
}

interface Particle {
  id: number;
  left: number;
  duration: number;
  delay: number;
  size: number;
  drift: number;
}

function useParticles(count: number): Particle[] {
  return useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        duration: 9 + Math.random() * 10,
        delay: Math.random() * 14,
        size: 10 + Math.random() * 14,
        drift: (Math.random() - 0.5) * 2 * 70,
      })),
    [count],
  );
}

function particleStyle(p: Particle): CSSProperties {
  return {
    left: `${p.left}%`,
    animation: `seasonal-fall ${p.duration}s linear ${-p.delay}s infinite`,
    ["--drift" as string]: `${p.drift}px`,
  };
}

function Snowfall() {
  const flakes = useParticles(36);
  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden motion-reduce:hidden">
      {flakes.map((f) => (
        <span
          key={f.id}
          className="absolute top-[-5%] select-none text-white"
          style={{ ...particleStyle(f), fontSize: `${f.size}px`, textShadow: "0 0 4px rgba(0,0,0,0.2)" }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

function LeafFall({ color }: { color: string }) {
  const leaves = useParticles(22);
  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden motion-reduce:hidden">
      {leaves.map((l) => (
        <svg key={l.id} viewBox="0 0 24 24" className="absolute top-[-8%]" style={{ ...particleStyle(l), width: l.size, height: l.size }}>
          <path fill={color} d="M12 2c5 2 9 6 9 11a9 9 0 0 1-9 9c-5-2-9-6-9-11a9 9 0 0 1 9-9z" />
          <path d="M12 2v20" stroke="rgba(0,0,0,0.25)" strokeWidth="0.6" fill="none" />
        </svg>
      ))}
    </div>
  );
}

const GARLAND_COLORS = ["#ff5c5c", "#ffd93d", "#4dd4ff", "#7cfc9a", "#ff8fd8"];

function Garland() {
  const bulbs = useMemo(() => Array.from({ length: 24 }, (_, i) => GARLAND_COLORS[i % GARLAND_COLORS.length]), []);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-5 overflow-hidden motion-reduce:hidden">
      <div className="absolute inset-x-0 top-1 border-t border-gray-400/60" />
      <div className="flex justify-around">
        {bulbs.map((color, i) => (
          <span
            key={i}
            className="mt-1.5 block h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor: color,
              boxShadow: `0 0 6px 2px ${color}`,
              animation: `seasonal-twinkle 1.6s ease-in-out ${(i % 5) * 0.2}s infinite`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function SeasonalEffects() {
  const season = useMemo(() => getCurrentSeason(new Date()), []);

  if (season === "summer") return null;

  if (season === "winter") {
    return (
      <>
        <Garland />
        <Snowfall />
      </>
    );
  }

  if (season === "spring") return <LeafFall color="#4da83d" />;

  return <LeafFall color="#e0a92e" />;
}
