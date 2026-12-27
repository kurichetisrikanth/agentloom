import { Moon, Sun } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import './design.css';
import { type Direction, directions, type Theme } from './directions';
import { Scene } from './Scene';

const SCENE_WIDTH = 1440;
const SCENE_HEIGHT = 800;

const systemTheme = (): Theme =>
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

const cssVars = (tokens: Direction['tokens'][Theme]) =>
  Object.fromEntries(Object.entries(tokens).map(([k, v]) => [`--${k}`, v])) as CSSProperties;

function ScaledScene({ direction, theme }: { direction: Direction; theme: Theme }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setScale(Math.max(0.6, el.clientWidth / SCENE_WIDTH)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="scene-box"
      style={{ ...cssVars(direction.tokens[theme]), height: SCENE_HEIGHT * scale }}
    >
      <div
        className={`scene scene-${direction.id}`}
        style={{ width: SCENE_WIDTH, height: SCENE_HEIGHT, transform: `scale(${scale})` }}
      >
        <Scene direction={direction} />
      </div>
    </div>
  );
}

export function DesignDirections() {
  const [theme, setTheme] = useState<Theme>(systemTheme);
  const other = theme === 'dark' ? 'light' : 'dark';
  return (
    <div className="compare" data-theme={theme}>
      <header className="compare-bar">
        <h1>AgentLoom: choose a direction</h1>
        <nav aria-label="Directions">
          {directions.map((d) => (
            <a key={d.id} href={`#${d.id}`}>
              {d.letter}. {d.name}
            </a>
          ))}
        </nav>
        <button type="button" onClick={() => setTheme(other)}>
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          Show {other} theme
        </button>
      </header>
      <main>
        {directions.map((d) => (
          <section key={d.id} id={d.id} aria-labelledby={`${d.id}-title`}>
            <div className="compare-intro">
              <h2 id={`${d.id}-title`}>
                {d.letter}. {d.name}
              </h2>
              <p>{d.idea}</p>
              <p>
                <b>Best for:</b> {d.goodFor} <b>Trade-off:</b> {d.tradeOff}
              </p>
            </div>
            <ScaledScene direction={d} theme={theme} />
          </section>
        ))}
      </main>
    </div>
  );
}
