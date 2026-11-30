import { render } from 'preact';
import { LayoutExample } from './LayoutExample';
import { ReviewPage } from './ReviewPage';
import './review.css';

// review.html?layout=student and ?layout=teacher show the layouts with a menu.
const layout = new URLSearchParams(location.search).get('layout');
const page = layout === 'student' || layout === 'teacher' ? <LayoutExample area={layout} /> : <ReviewPage />;

render(page, document.getElementById('app')!);
