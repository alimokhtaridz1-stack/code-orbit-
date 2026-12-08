import { render } from 'preact';
import { privacyDetails } from '../config';
import { PrivacyPage } from './Privacy';

// The build writes its values into import.meta.env; scripts/check-build.mjs checks that the privacy details are there.
// The page starts with a loading line inside #app; clear it so the app replaces it.
const root = document.getElementById('app')!;
root.replaceChildren();
render(<PrivacyPage details={privacyDetails(import.meta.env)} />, root);
