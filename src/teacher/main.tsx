import { render } from 'preact';
import { App } from './App';

// The page starts with a loading line inside #app; clear it so the app replaces it.
const root = document.getElementById('app')!;
root.replaceChildren();
render(<App />, root);
