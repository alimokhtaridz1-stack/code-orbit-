// Privacy sentences shared by the privacy page, the student Start page and the teacher sign-in page.
// Plain text only: this file loads nothing else, so the privacy page stays small and never loads Firebase.

export const SERVER_PRIVACY = 'Code Orbit saves your nickname, scores, stars, times and number of tries in Google Firebase. It also saves which questions were right or wrong. The quiz server marks your answers and keeps them with your try. Code Orbit does not show your answers to your teacher.';
/** Followed by "Use Not you? on shared computers to remove everything." */
export const DEVICE_PRIVACY = 'This device stores your nickname and how many tries you started. It also stores the try you are doing, so you can continue it: its questions and your answers. In practice mode, it also stores which answers you checked, in order, and whether each was right. It never stores the correct answers. When the try is saved, only a short code for it stays, so your next try is different.';
export const HEARTBEAT_PRIVACY = 'Firebase, the Google tool the quiz uses, also keeps a small technical note on this device. It lists the days it was used.';
export const NAME_SHOWN = 'Your name is shown to other teachers next to questions you add. With Google, it is your Google name.';
/** Who provides teacher sign-in. Shown on the teacher sign-in page and the privacy page. */
export const SIGN_IN_PROVIDER = 'Google provides teacher sign-in, with Google or with email and password. Email sign-in uses Google reCAPTCHA to check that you are a person.';
