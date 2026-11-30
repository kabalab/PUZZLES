import './styles.css';
import './shell/shell.css';
import { startShell } from './shell/shell';

const root = document.getElementById('app');
if (!root) throw new Error('missing #app');

try {
  startShell(root);
} catch (error) {
  // Never leave a blank screen: say what went wrong.
  root.textContent = `Puzzles could not start: ${error instanceof Error ? error.message : String(error)}`;
  root.setAttribute('style', 'padding:24px;color:#f2f4f8;font:16px system-ui');
}
