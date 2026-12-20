import { render } from 'preact';
import { DataError, getData } from './data/schema';
import { App } from './ui/app';
import { ctl } from './ui/controller';
import { activateCard, startFieldPhase } from './core/state';
import './ui/style.css';

const root = document.getElementById('app')!;
try {
  getData(); // validate all data files up front
  render(<App />, root);
  if (import.meta.env.DEV) (window as any).azadiad = { ctl, activateCard, startFieldPhase };
} catch (e) {
  const msg = e instanceof DataError ? e.message : String((e as Error)?.stack ?? e);
  render(
    <div class="data-error">
      <h2>{e instanceof DataError ? 'A data file has an error' : 'Something went wrong'}</h2>
      <pre>{msg}</pre>
    </div>,
    root,
  );
}
