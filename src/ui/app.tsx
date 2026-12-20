import { useState } from 'preact/hooks';
import { unitCard } from '../core/stats';
import { ctl, useUI } from './controller';
import { PCOLOR } from './map/HexMap';
import { Game } from './screens/Game';
import { Rules } from './screens/Rules';

function Title() {
  const initial = new URLSearchParams(location.search).get('seed') ?? '';
  const [seed, setSeed] = useState(initial);
  const [rules, setRules] = useState(false);
  return (
    <div class="title-screen">
      <h1>AZADIAD</h1>
      <div class="subtitle">Draft · Field · Culmination — a three-board strategy game. Prototype: 1 player vs AI.</div>
      <div class="title-box">
        <button class="btn primary big" onClick={() => ctl.newGame(seed)}>New match vs AI</button>
        {ctl.hasSave() && <button class="btn big" onClick={() => ctl.continueGame()}>Continue saved match</button>}
        <button class="btn big" onClick={() => ctl.spectate(seed)}>Watch AI vs AI (fast-forward to Culmination)</button>
        <button class="btn" onClick={() => setRules(true)}>How to play</button>
        <label class="small">Seed (optional, reproduces a match): <input value={seed} onInput={(e) => setSeed((e.target as HTMLInputElement).value)} placeholder="random" /></label>
      </div>
      <div class="small muted">All art is placeholder. Teal = you, orange = the AI.</div>
      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}

function Results() {
  const ui = useUI();
  const s = ui.state!;
  const r = s.result!;
  const head = r.winner === null ? 'Draw' : ui.mode === 'spectate' ? `${ui.names[r.winner]} wins` : r.winner === 0 ? 'Victory!' : 'Defeat';
  return (
    <div class="title-screen results">
      <h1 style={{ color: r.winner === null ? '#555' : PCOLOR[r.winner] }}>{head}</h1>
      <div class="subtitle">{r.reason}</div>
      <div class="results-grid">
        {[0, 1].map((p) => (
          <div key={p} class="panel">
            <div class="panel-title" style={{ color: PCOLOR[p] }}>{ui.names[p]}</div>
            <div>Total XP earned: <b>{s.xpEarned[p]}</b></div>
            <div>Ascended: {s.units.filter((u) => u.owner === p && u.status === 'ascended').map((u) => unitCard(u.cardId).name).join(', ') || 'none'}</div>
          </div>
        ))}
      </div>
      <div class="small muted">Seed: {s.seed}</div>
      <div class="row center">
        <button class="btn primary big" onClick={() => (ui.mode === 'spectate' ? ctl.spectate() : ctl.newGame())}>{ui.mode === 'spectate' ? 'Watch another' : 'Play again'}</button>
        <button class="btn big" onClick={() => ctl.set({ screen: 'game' })}>View board</button>
        <button class="btn big" onClick={() => ctl.toTitle()}>Title screen</button>
      </div>
    </div>
  );
}

export function App() {
  const ui = useUI();
  if (ui.screen === 'title') return <Title />;
  if (ui.screen === 'results') return <Results />;
  return <Game ui={ui} />;
}
