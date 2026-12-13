import '@fontsource-variable/archivo';
import '../../client/src/styles/tokens.css';
import '../../client/src/styles/base.css';
import './phone.css';
import { createRoot } from 'react-dom/client';
import { Phone } from './Phone';

createRoot(document.getElementById('root')!).render(<Phone />);
