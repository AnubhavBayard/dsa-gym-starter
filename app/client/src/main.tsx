import '@fontsource-variable/archivo';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/shell.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installDesktop } from './shell/desktop';
import { ViewBoundary } from './shell/ViewBoundary';
import { loadMonaco } from './ui';

installDesktop();
// The app's one code theme ("gym", the design's syntax tints) for the editor and for highlighted code in markdown.
// Monaco is in the main bundle already (the Practice editor), so this costs no extra download.
void loadMonaco();
// the last resort: if the shell itself throws, the window shows the error block, never an empty page
createRoot(document.getElementById('root')!).render(<ViewBoundary name="DSA Gym"><App /></ViewBoundary>);
