import { render } from 'preact';
import { APP_NAME, NOTICE } from '../config';

function Page() {
  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p>Privacy</p>
      <p>{NOTICE}</p>
    </main>
  );
}

render(<Page />, document.getElementById('app')!);
