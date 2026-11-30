import { render } from 'preact';
import { App, quizIdFromAddress } from './App';

render(<App quizId={quizIdFromAddress(window.location.search)} />, document.getElementById('app')!);
