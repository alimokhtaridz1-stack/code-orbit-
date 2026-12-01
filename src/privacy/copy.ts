// Privacy sentences shared by the privacy page, the student Start page and the teacher sign-in page.
// Plain text only: this file loads nothing else, so the privacy page stays small and never loads Firebase.

export const SERVER_PRIVACY = 'Firebase saves your nickname, scores, times and number of tries, and which questions were right or wrong. The quiz server marks your answers and keeps them with your try. Code Orbit does not show your answers to your teacher.';
/** Followed by "Use Not you? on shared computers to remove everything." */
export const DEVICE_PRIVACY = 'This device stores your nickname, how many tries you started, and the try you are doing so you can continue it: its questions, your answers and, in practice mode, which answers you checked, in order, and whether each was right. It never stores the correct answers. When the try is saved, only its ID stays, so your next try is different.';
export const HEARTBEAT_PRIVACY = 'The Firebase library also keeps a small technical record in this browser of the days it was used.';
export const NAME_SHOWN = 'Your Google name is shown to other teachers next to questions you add.';
