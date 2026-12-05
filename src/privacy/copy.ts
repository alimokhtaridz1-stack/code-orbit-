// Privacy sentences shared by the privacy page, the student Start page and the teacher sign-in page.
// Plain text only: this file loads nothing else, so the privacy page stays small and never loads Firebase.

/** The one privacy line on the student Start page, before the link to the privacy page. */
export const START_PRIVACY = 'Only your teacher sees your Logiscool username. Other students only see your nickname.';
/** The privacy page's full list of what this device stores. */
export const DEVICE_PRIVACY = 'This device remembers your nickname, your Logiscool username and the try you are doing, so you can continue it. It never keeps the correct answers. It also keeps a short list of your recent scores for the results page. Entries older than 30 days are dropped.';
export const HEARTBEAT_PRIVACY = 'Firebase (by Google) keeps a small technical note with the days the site was used.';
export const NAME_SHOWN = 'Other teachers see your name on questions you add.';
/** Who provides teacher sign-in. Shown on the teacher sign-in page and the privacy page. */
export const SIGN_IN_PROVIDER = 'Google runs teacher sign-in. Email sign-in uses Google reCAPTCHA to check that you are a person.';
