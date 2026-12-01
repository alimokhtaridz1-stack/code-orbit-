import { render } from 'preact';
import { privacyDetails } from '../config';
import { PrivacyPage } from './Privacy';

// The build writes its values into import.meta.env; scripts/check-build.mjs checks that the privacy details are there.
render(<PrivacyPage details={privacyDetails(import.meta.env)} />, document.getElementById('app')!);
