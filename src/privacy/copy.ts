// Privacy sentences shared by the privacy page, the student Start page and the teacher sign-in page.
// Plain text only: this file loads nothing else, so the privacy page stays small and never loads Firebase.

/** The one privacy line on the student Start page, before the link to the privacy page. */
export const START_PRIVACY = 'Your teacher sees your nickname, scores and stars, and your class name / student ID if you add one, but not your answers.';
/** The privacy page's full list of what this device stores. */
export const DEVICE_PRIVACY = 'This device stores your nickname and how many tries you started. It also stores your class name / student ID if you added one, so you do not type it each time. Empty the class name / student ID box on the quiz page to remove it from this device. It also stores the try you are doing, so you can continue it: its questions and your answers. In practice mode, it also stores which answers you checked, in order, and whether each was right. It never stores the correct answers. When the try is saved, only a short code for it stays, so your next try is different. It also keeps a short progress list for each nickname — the dates of finished tries, their scores, and how each concept went — so the results page can show your progress on this device. Progress entries older than 30 days are dropped, and you can clear the list on the results page.';
export const HEARTBEAT_PRIVACY = 'Firebase (by Google) also keeps a small technical note on this device with the days it was used.';
export const NAME_SHOWN = 'Your name is shown to other teachers next to questions you add. With Google, it is your Google name.';
/** Who provides teacher sign-in. Shown on the teacher sign-in page and the privacy page. */
export const SIGN_IN_PROVIDER = 'Google provides teacher sign-in, with Google or with email and password. Email sign-in uses Google reCAPTCHA to check that you are a person.';
