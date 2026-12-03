import { render } from 'preact';
import { App, quizIdFromAddress } from './App';

// The page starts with a loading line inside #app; clear it so the app replaces it.
const root = document.getElementById('app')!;
root.replaceChildren();
render(<App quizId={quizIdFromAddress(window.location.search)} />, root);
