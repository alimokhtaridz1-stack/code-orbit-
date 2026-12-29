# Setting up MyLogiBoard

The production site is [mylogiboard.web.app](https://mylogiboard.web.app). For an approved release, push to main and follow the Tests workflow through deployment and live verification. The manual publishing steps below cover initial provisioning and recovery. Use only demo-code-orbit for local tests.

Class membership lasts through the active class. The daily cleanup job removes class lists 30 days after archiving, separately from the 30-day lifetime of quiz attempts. Branch nicknames persist between semesters. Only the owner can reset the ranking or start a semester. Homework images use private Storage. PDFs are generated locally.

**Unofficial practice quiz. Not made or approved by Logiscool.**

This guide is for the site owner (the trainer). It covers running the site on
your computer, creating the accounts, setting up Firebase, publishing, adding
pictures, limits and costs, deleting results, and fixing a failed update.

Do each online step yourself, in your own accounts. Never share passwords,
verification codes or payment details with anyone, including Claude.

Use only made-up nicknames and results until every check in
[Before real students](#before-real-students) is done.

---

## 1. Use it on your computer

You need Node.js 22.12 or newer (22 or 24 LTS), npm, Java 21 (for the local
Firebase emulators), Git and Google Chrome (for the browser tests).

**On Windows:**

- Install [Node.js 22 LTS](https://nodejs.org/) (npm comes with it),
  [Java 21](https://adoptium.net/temurin/releases/?version=21) (choose the
  `.msi` and tick **Set JAVA_HOME**) and [Git](https://git-scm.com/download/win).
  Keep the default options.
- Get the code: open **Command Prompt**, go to a folder, and run
  `git clone <your repository address>`, then `cd` into the new folder.
- Use **Command Prompt**, not PowerShell. PowerShell may block `npx` and `npm`
  with "running scripts is disabled". If you must use PowerShell, type
  `npx.cmd` and `npm.cmd` instead.

```bash
npm ci                    # install the exact versions
npm ci --prefix functions # the quiz server's packages
npm run dev               # the site at http://localhost:5173
```

Everything local uses the made-up project `demo-code-orbit` and the Firebase
emulators. It never touches your real project.

Before you publish anything, run every check:

```bash
npm run check
```

It runs the type checks, all tests (unit, database rules, data, quiz server,
browser), the picture check, the production build and the build check. The
production build needs your public settings and privacy details (section 7).

## 2. Accounts

You need:

- a **GitHub** account (it holds the code, and runs the tests);
- a **Google** account for Firebase (it holds the website on Firebase Hosting, the saved data and the quiz server).

Create them and accept their terms yourself. Turn on two-step sign-in for both.

## 3. Firebase project and the Blaze plan

1. Open the [Firebase console](https://console.firebase.google.com/) and
   create a project. Turn **off** Google Analytics. MyLogiBoard does not use it.
2. **Switch to Blaze.** The quiz server (Cloud Functions) marks tries on the
   server, so students never receive the answers. Cloud Functions need the Blaze
   (pay as you go) plan. In the console, open **Upgrade**, choose **Blaze** and
   add a payment method. Blaze keeps the free amounts. Use beyond them is
   billed, not blocked. At this size the cost is very likely $0 a month.
3. **Set a budget alert at $1.** Open
   [Google Cloud Billing > Budgets & alerts](https://console.cloud.google.com/billing/budgets),
   create a budget for this project with an amount of **$1**, and keep the email
   alerts at 50%, 90% and 100%. A budget alert only sends emails. It does not
   stop spending. If you get one, read [Limits and costs](#11-limits-and-costs).

## 4. Choose the data location (once, it cannot change)

Before you create the database, choose where it is kept. Choose a location
that your Logiscool centre allows for students' practice data. You cannot
change it later: you would need a new project.

1. In the console, open **Build > Firestore Database > Create database**.
2. Choose **Production mode** (everything refused until you publish the rules).
3. Choose the location, for example `eur3 (Europe)`, `europe-west1 (Belgium)`
   or `me-central1 (Doha)`.

Write down the location. It goes on the privacy page (`VITE_DATA_LOCATION`).

### Choose FUNCTIONS_REGION next to it

The quiz server must run next to the database. Its ranking updates are
database triggers, and those must run in the database's region. Use:

| Firestore location | FUNCTIONS_REGION |
|---|---|
| `eur3` (Europe) | `europe-west1` |
| `nam5` (United States) | `us-central1` |
| `me-central1` (Doha) | `me-central1` |
| a single region, such as `europe-west2` | the same region, `europe-west2` |

Use the same value in two places:

- `FUNCTIONS_REGION` in `functions/.env.your-project` (the quiz server, section 8);
- `VITE_FUNCTIONS_REGION` in the website settings (section 7).

For example, with the database in `me-central1 (Doha)`:
`FUNCTIONS_REGION=me-central1` and `VITE_FUNCTIONS_REGION=me-central1`.

Production builds stop if `VITE_FUNCTIONS_REGION` is missing. The quiz
server uses `europe-west1` if `FUNCTIONS_REGION` is missing, so set both.

## 5. Teacher sign-in (Google, and email and password)

1. Open **Build > Authentication > Get started > Sign-in method**.
2. Turn on **Google**. Choose a support email that is safe to show.
3. Open **Authentication > Settings > Authorized domains**. Allow only:
   - the site's two Hosting addresses (section 9): `mylogiboard.web.app`
     and `mylogiboard.firebaseapp.com`;
   - `your-project.firebaseapp.com` (the Google sign-in window uses it).

   Remove `localhost` and anything else.
4. Recommended: in [Google Cloud > APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials),
   open the **Browser key**, choose **Websites**, and allow only:
   - `https://mylogiboard.web.app/*`
   - `https://mylogiboard.firebaseapp.com/*`
   - `https://your-project.firebaseapp.com/*` (the Google sign-in window)

   The site sends only its address (`Referrer-Policy: strict-origin`, never the
   page or the quiz link), which is what this restriction checks. After the
   change, wait a few minutes, then check that a student quiz and teacher
   sign-in still work.

### Email and password sign-in (optional, with reCAPTCHA)

Teachers can also create an account with email and password. Each new account
must verify its email, then waits for your approval like a Google account. The
site owner must use Google.

1. In **Authentication > Sign-in method**, turn on **Email/Password**. Leave
   **Email link (passwordless sign-in)** off.
2. In **Authentication > Settings**, upgrade to **Firebase Authentication with
   Identity Platform** if asked. The free tier is enough for a few teachers.
3. In **Authentication > Settings > reCAPTCHA**, configure reCAPTCHA for
   **Email/Password** and set it to **Enforce**. If you are unsure, start with
   **Audit**, check that sign-in works, then switch to **Enforce**.
4. Optional: in **Authentication > Settings > Password policy**, require at
   least 10 characters. The site asks for 10 already.
5. In **Authentication > Templates**, edit the **Email address verification**
   and **Password reset** emails: set a sender name such as "MyLogiBoard" and
   plain wording. Do not change the action link.
6. Keep **Email enumeration protection** on (Authentication > Settings > User
   actions). It is on by default for new projects.
7. Check that your published site's domain is in **Authorized domains** (step 3
   above). The emails link back to the teacher page (`/teacher`) on it.

The student pages never load sign-in or reCAPTCHA. Only the teacher page does,
and only its Content-Security-Policy allows them (section 9).

## 6. The web app's public settings

1. Open **Project settings > General > Your apps > Add app > Web**. You do not
   need to set up Firebase Hosting in this form: the site is chosen in
   `firebase.json` (section 9).
2. Copy `apiKey`, `authDomain`, `projectId` and `appId`. For `authDomain`, do
   not use the `your-project.firebaseapp.com` shown there: use the site's own
   address instead (section 7).

These values are public by design. They are not passwords: sign-in, the
database rules and the quiz server protect the data. Never put a private key
or a service-account file in the website or in GitHub. GitHub needs no
Firebase values or keys at all: you build and deploy from your own computer.

## 7. Build values

The website needs these values when it is built:

| Value | What to put |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` from section 6 |
| `VITE_FIREBASE_AUTH_DOMAIN` | the site's own address, `mylogiboard.web.app` (not `your-project.firebaseapp.com`). Safari and Firefox block Google sign-in that goes across two different sites. See "Google sign-in on the site's own address" below. |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_APP_ID` | `appId` |
| `VITE_FUNCTIONS_REGION` | the region from section 4 |
| `VITE_PRIVACY_CONTACT` | a contact that is **safe to publish**, such as a centre email or a web page. Not your private email. |
| `VITE_DATA_LOCATION` | the Firestore location, in words, for example `Doha, Qatar (me-central1)` or `Belgium, Europe (europe-west1)` |
| `VITE_RETENTION_PERIOD` | how long results are kept: `30 days after each try. Then it is deleted automatically.` (see section 13) |

A production build **stops** if any of them is missing. Test builds show **Not ready for real students.** on
the privacy page instead.

They live **only** in `.env.production.local` on your own computer, next to
`package.json`. Git ignores this file, so it never reaches GitHub. Build and
deploy from that computer.

- Put them in `.env.production.local`.
  On Windows, Notepad adds `.txt` to the name. In **Save as**, choose
  **Save as type: All files**, and turn on **View > File name extensions** in
  File Explorer to check the name.

  ```
  VITE_FIREBASE_API_KEY=...
  VITE_FIREBASE_AUTH_DOMAIN=mylogiboard.web.app
  VITE_FIREBASE_PROJECT_ID=your-project
  VITE_FIREBASE_APP_ID=...
  VITE_FUNCTIONS_REGION=me-central1
  VITE_PRIVACY_CONTACT=...
  VITE_DATA_LOCATION=Doha, Qatar (me-central1)
  VITE_RETENTION_PERIOD=30 days after each try. Then it is deleted automatically.
  ```

### Google sign-in on the site's own address

The Google sign-in window must open on the same site as the teacher page.
Safari and Firefox block sign-in that goes across two different sites, so with
`your-project.firebaseapp.com` the full-page sign-in (used when the pop-up is
blocked) can fail. Firebase Hosting already serves the sign-in window on the
site's own address, so only two changes are needed, once:

1. Allow Google to send teachers back to the site. Open
   [Google Cloud > APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials),
   open the **OAuth 2.0 Client ID** named **Web client (auto created by Google
   Service)**, and under **Authorized redirect URIs** click **Add URI** and add
   `https://mylogiboard.web.app/__/auth/handler`. Click **Save**.
   It can take a few minutes to work.
2. Set `VITE_FIREBASE_AUTH_DOMAIN=mylogiboard.web.app` in two places:
   - `.env.production.local` in Cloud Shell;
   - the copy auto-publish uses (Secret Manager secret
     `CODE_ORBIT_ENV_PRODUCTION`, section 9.2): after editing the file, run the
     setup script again (`bash scripts/setup-github-deploy.sh`), which saves the
     file into the secret.

   Then publish again (push, or re-run the latest Tests run). Do step 1 first:
   without it, Google refuses the sign-in with "redirect_uri_mismatch".

`mylogiboard.web.app` is already in **Authorized domains**
(section 5). Keep `your-project.firebaseapp.com` there and in the Browser key
list: it does no harm.

## 8. Publish the database rules, indexes and quiz server (before the site)

Do this from **your own computer**, signed in to your own Google account.
GitHub never holds a key for this. (After the one-time setup in section 9.2,
a push to `main` also publishes everything, without a key.)

1. Create `functions/.env.your-project` (use your project ID in the name; Git
   ignores it) with the region from section 4:

   ```
   FUNCTIONS_REGION=me-central1
   ```

   (Use your own region from section 4. `me-central1` is for a database in Doha.)

   Only deploys to that project read this file. The local emulators do not, so
   the tests keep working. In Notepad, save it with **All files**, so it does
   not end in `.txt`.

2. Set the teacher code (section 8.1) once, before the first deploy that has
   it. Set it to `off` if you do not want codes. If it was never set, the
   deploy asks for it or stops.

3. Sign in and deploy:

   ```bash
   npx firebase login
   npx firebase deploy --only functions,firestore,storage --project your-project
   ```

   This is `firebase deploy --only functions,firestore`. It publishes the
   database rules (`firestore.rules`), the indexes (`firestore.indexes.json`)
   and the quiz server (startTry, resumeTry, checkAnswer, finishTry, rankOnTry,
   rankOnQuiz, the teacher code check redeemTeacherCode, addStarterCourses
   (adds any starter course that is new in the code), and the daily deletion
   job cleanupOldTries). The indexes file also holds the five automatic
   deletion (TTL) policies (section 13). The
   first deploy may ask to turn on some Google Cloud services, including
   **Cloud Scheduler** (it starts cleanupOldTries once a day). Say yes. It
   can take several minutes. If the deploy says Cloud Scheduler is not
   available in your region, see section 13.

4. Wait until **Firestore > Indexes** shows every index as **Enabled**.
5. Open **Firestore > Time-to-live (TTL)**. It should list five policies on the
   field `expireAt`: collection groups `attempts`, `private`,
   `attemptIdentities`, `codeTries` and `startLimits`, all **Serving**.
   Creating them can take some minutes. (`codeTries` holds wrong teacher code
   tries; it is deleted 24 hours after the last one. `startLimits` counts the
   tries started from each network in 10 minutes, under a scrambled id; it
   expires about 20 minutes later and Firestore deletes it, usually within a
   day. Its one `_key` document holds the random scrambling key and stays.)
6. Open [Google Cloud > Cloud Scheduler](https://console.cloud.google.com/cloudscheduler).
   It should list one job for `cleanupOldTries`, every day at `03:00`,
   time zone `Asia/Dubai`. After its first night, **Last run** should say
   **Success**.

### 8.1 The teacher code (optional)

A new teacher account is approved by you (Settings > Teachers), or at once
with a secret teacher code that you give to trusted teachers. The code is kept
only in Google Secret Manager. It is never in GitHub, in a file, or in the
website. Only the server function `redeemTeacherCode` can read it.

In Cloud Shell (or on your computer), in the project folder:

```bash
npx firebase functions:secrets:set TEACHER_INVITE_CODE --project your-project
```

It asks for the value with hidden typing. Use 12 or more characters, for
example four random words. The first time, it may offer to turn on Secret
Manager: say yes (it costs a few cents a month at most). Then deploy the
server again so it uses the new value:

```bash
npx firebase deploy --only functions --project your-project
```

- **Change the code:** run the same two commands with a new value.
- **Turn codes off:** set the value to `off` (anything shorter than 12
  characters turns codes off), then deploy. The form stays on the page; it says
  "Codes are not turned on."
- Never put the code in GitHub, in a file or in a chat.
- Removing a teacher (Settings > Teachers) stops that account from using the
  code again; only you can approve it again. If they know the code, change it
  too, or they could make a new account and use it.

Wrong tries are limited on the server: 5 per account and 5 per network, then a
1-hour lock that doubles each time (at most 24 hours), and at most 30 wrong
tries per hour for the whole site. Your own approval always works.

Always publish rules, indexes and the quiz server **before** a website that
needs them. Publish them again whenever `firestore.rules`,
`firestore.indexes.json` or `functions/` change.

## 9. Publish the website (Firebase Hosting)

The site is on Firebase Hosting, in the site **`mylogiboard`** of
your project:

- https://mylogiboard.web.app
- https://mylogiboard.firebaseapp.com (the same site)

`firebase.json` names the site, publishes the `dist/` folder and gives every
page its security headers (section 9.1). You can publish from your own computer
or Cloud Shell as below. After the one-time setup in section 9.2, GitHub
publishes too, after the tests pass. It never holds a deploy key.

1. Once: create the site in **Hosting** (Add another site:
   `mylogiboard`), and add both addresses to **Authorized domains**
   (section 5).
2. Check `.env.production.local` (section 7).
3. Publish the rules, indexes and quiz server first (section 8).
4. Deploy:

   ```bash
   npx firebase deploy --only hosting --project your-project
   ```

Before it uploads anything, the deploy runs these checks (the hosting
`predeploy` in `firebase.json`), and stops at the first failure:

1. `npm run typecheck`: the type checks;
2. `npm test`: the unit tests (about a minute, no emulators or Java);
3. `npm run build`: the production build, with your build values;
4. `npm run check:build`: no test code, emulator addresses or keys in the
   build, every setting and privacy detail present, no sign-in code on student
   pages;
5. `npm run check:hosting`: the build and the Content-Security-Policy agree
   (the student page may call the quiz server of your region and project, the
   teacher page may open your sign-in window).

The tests that need the emulators and Java (database rules, data, quiz server,
browser) run on GitHub for every upload (the **Tests** workflow). Check that
the latest run is green before you deploy. To run them all on your computer
too, use `npm run check`.

If the deploy stops, nothing changes: the old site stays. Read the message, fix
it, and run the command again.

### 9.1 Security headers

`firebase.json` sends these on every page:

- a **Content-Security-Policy** per page. The student page may load only its
  own files and contact only Firestore and the quiz server in `me-central1`.
  The privacy page contacts nothing. Only the teacher page may also use Google
  sign-in (`apis.google.com`, the sign-in window on the site's own address
  `mylogiboard.web.app` or on `your-project.firebaseapp.com`,
  `identitytoolkit` and `securetoken`) and reCAPTCHA (`www.google.com/recaptcha`,
  `www.gstatic.com/recaptcha`). No page allows inline scripts; only the teacher
  page allows inline styles, because Google's sign-in helper and the reCAPTCHA
  badge set them. No page can be shown inside another site's frame;
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin`, a
  `Permissions-Policy` that turns off camera, microphone, location and
  payments, and `Cross-Origin-Opener-Policy` (`same-origin-allow-popups` on
  the teacher page, so the Google sign-in window works);
- cache rules: built files in `assets/` (their names change with each build)
  are kept for a year; pages are checked again on every visit, so a deploy
  shows at once.

The pages are served without `.html` (`/teacher`, `/privacy`). Old links to
`teacher.html` move there.

If you move the quiz server to another region or use another project, change
the addresses in `firebase.json` too. `npm run check:hosting` stops the deploy
until they match.

### 9.2 Auto-publish from GitHub

After a one-time setup, every push to `main` publishes the site, the
database rules and indexes, and the quiz server, but only after every test in
the **Tests** workflow has passed. Pull requests, forks and other branches
never publish.

How it works (`.github/workflows/deploy.yml`):

- **No key.** GitHub gives the run a short-lived token. Google swaps it for a
  short-lived sign-in as the service account `github-deploy`, but only for this
  repository, the branch `main`, the workflow `deploy.yml` and a push
  or a manual run (Workload Identity Federation). There is no key file and no GitHub secret.
- **Your settings stay private.** The run reads `.env.production.local` from
  Secret Manager (secret `CODE_ORBIT_ENV_PRODUCTION`) and never prints it.
- **The teacher code stays where it is.** It is never stored in GitHub or in
  the code, and the workflow never reads or sets `TEACHER_INVITE_CODE`. Change
  it only in Cloud Shell (section 8.1).
- It publishes the commit the tests passed on, with
  `firebase deploy --only functions,firestore,storage,hosting --force`, after the
  same checks as above. `--force` means: functions, Firestore indexes and
  field settings that are no longer in the code are deleted. The code is the
  truth.
- Then it opens `/`, `/teacher` and `/privacy` on the live site and checks that
  they are the new release and show the notice.

**One-time setup.** First open Firebase > **Firestore** > **Indexes** (and
**Time-to-live (TTL)**) once: any index or field setting that is not in
`firestore.indexes.json` will be removed by the first automatic publish. Then,
in Cloud Shell, in the folder that has your `.env.production.local`:

```bash
cd ~/code-orbit- && git checkout main && git pull && bash scripts/setup-github-deploy.sh
```

It is safe to run again. It turns on the Google Cloud services, creates the
service account and its roles, the GitHub sign-in, and the secret with your
settings. Until it has run, the `deploy` job stops at **Sign in to Google
Cloud**, nothing is published, and the whole **Tests** run shows red even when
every test passed.

- **See a publish:** GitHub > **Actions** > **Tests** > the latest run on
  `main` > the job **deploy**. Green means the new version is live.
- **Publish by hand:** GitHub > **Actions** > **Deploy** > **Run workflow**,
  on the branch `main`. Or use **Re-run jobs** on the latest Tests run.
- **Change the privacy contact or another build value:** edit
  `.env.production.local` in Cloud Shell, run the setup script again, then
  push or re-run the latest Tests run.
- **Undo:** see section 14. A rollback lasts until the next push, so also
  revert the bad commit (`git revert <commit>`) and push.
- **Optional:** to approve each publish yourself, open GitHub > **Settings** >
  **Environments** > **production** and add yourself as a required reviewer.
  While a publish waits for you, later pushes wait behind it.

## 10. The first owner

1. Open https://mylogiboard.web.app/teacher and sign in with Google.
2. The page shows **Ask for access** and your **user ID**. Copy it.
3. In the Firebase console, open **Firestore > Data**. Start a collection
   called `owners`. Use your user ID as the **document ID**. Add one field:
   `createdAt`, type **timestamp**, set to now.
4. Reload the page. You now see **Settings**.
5. The starter courses (221, 212, 312) are added by themselves when you or
   any approved teacher opens the teacher pages, and by the daily job. A course
   or section added to the code later appears the same way. Your own changes to
   a course (name, section titles, hidden) are never undone. **Settings >
   Courses > Add starter courses** is only needed for courses saved before the
   sections followed the exam concepts: it renames their old section titles.

Other teachers sign in and press **Ask for access**. You approve them in
**Settings > Teachers**.

## 11. Limits and costs

Blaze keeps the free amounts. Check the current numbers on the
[Firebase pricing page](https://firebase.google.com/pricing). When this guide
was written they included, each day, 50,000 Firestore reads and 20,000 writes,
and each month, 2 million function calls.

- A try uses a few reads and writes, plus one function call per start, check
  and finish.
- The quiz server runs at most 10 copies at once (`maxInstances: 10`) and
  none when idle (`minInstances: 0`), so it has no fixed cost. The daily
  deletion job runs one copy (`maxInstances: 1`), once a day. It uses one
  Cloud Scheduler job; Blaze includes 3 free jobs per account each month. The first try
  after a quiet time can take a few seconds. The page says **Starting...**.
- If the quiz server is busy (a rate or quota limit), pages say so and ask
  students to try again in a few minutes. They never say a result is saved
  when it is not.
- **Anyone with an open link can start many tries.** This costs reads, writes
  and function calls, but shows no answers. The $1 budget alert is the
  backstop. If it fires, close the link (or all links) and delete fake tries.
  App Check is not used, because it would send data to a third party
  (reCAPTCHA).
- **Parallel tries can show the answers of fixed questions.** When a link has
  **Show answers after finishing** or **Practice mode** on, someone can start a second try at
  the same time, see the correct answers there, and use them in the first try.
  Changing-value questions usually get new values in each try, so this rarely
  works for them. Keep both settings off for links where this matters. Results are
  for practice, not official grades.

## 12. Pictures in questions

1. Put the picture in `public/images/`. Name it with lowercase letters,
   numbers and single hyphens, such as `loop-example.png`. Use PNG, JPEG or
   WebP, 2 MB or less. SVG is not allowed.
2. Run `npm run check:images`.
3. Commit and upload, then deploy the website (section 9).
4. In the question form, type the file name and a short description.

**Never change or delete a picture that a question uses.** Saved quiz links
show the picture by its name, so changing the file changes every old quiz. Use
a new name for a new version instead. Only upload pictures you may publish.

## 13. Deleting results

**Tries are deleted automatically 30 days after they start.** Deletion runs
once a day, so it can take up to one more day.

- When a try starts, the quiz server saves a field `expireAt` (the start plus
  30 days) on the try (`quizzes/{quiz}/attempts/{try}`) and on its built
  questions (`.../private/built`). Finishing a try does not change it.
- **The daily job is the main guarantee.** Every day at 03:00 (UAE time,
  `Asia/Dubai`), the quiz server's `cleanupOldTries` deletes every try whose
  `expireAt` has passed, with its built questions and its class name or
  student ID (`attemptIdentities`), in pages of 200. Until then
  a try still appears in the teacher's results. A failed run is retried, and
  anything left is deleted the next day. The tests make tries older than
  30 days and check that the job really deletes them.
- **Firestore TTL is a backstop.** The five time-to-live (TTL) policies on
  `expireAt` (section 8) also delete these documents. Google says TTL usually
  deletes within 24 hours after `expireAt`, but does not promise a time, so the
  privacy page relies on the daily job.
- When a try is deleted (by the daily job, by TTL or by a teacher), the quiz
  server works out that nickname's stars again, so the link's ranking
  (`private/ranking`) and public top 10 (`public/board`) drop it too. Quiz
  summaries hold no student data.
- The 30 days are `RETENTION_DAYS` in `src/quiz/retention.ts`. If you change
  it, change `VITE_RETENTION_PERIOD` too. A change applies only to tries
  started after it.
- **If Cloud Scheduler is not offered in your region.** The deletion job only
  talks to Firestore, so it can run in a nearby region while everything else
  stays in `FUNCTIONS_REGION`. Add a second line to
  `functions/.env.your-project`, for example:

  ```
  FUNCTIONS_REGION=me-central1
  SCHEDULE_REGION=europe-west1
  ```

  Then deploy again (section 8). Without `SCHEDULE_REGION`, the job uses
  `FUNCTIONS_REGION`. With GitHub auto-publish, this file is written by
  `.github/workflows/deploy.yml` on every publish, so add the line there
  instead, or the next publish moves the job back. The data itself stays in your Firestore location.
- Tries started before automatic deletion was added have no `expireAt` and
  are never deleted automatically. Your project was created after this
  change, so it has none. On an older project, delete such tries by hand.
- Teachers can still delete results sooner in **Quizzes > Student results**:
  one try, all tries of a nickname, or a whole quiz with its results.
- Closing a link or removing a teacher does **not** delete results.
- If someone asks for deletion through `VITE_PRIVACY_CONTACT`, ask the teacher
  of that quiz to delete the nickname's tries. As owner, you can also delete
  documents in the Firebase console: the try in
  `quizzes/{quiz}/attempts/{try}` and its `private/built` document.
- The device a student used keeps only the nickname, the try count and a short
  code for the last try (see the privacy page). **Not you?** removes it.
- Keep any list that links nicknames to real students outside the app and
  outside GitHub.

## 14. Fixing or undoing a failed update

**The website.** If `firebase deploy --only hosting` fails, nothing changes:
the old site stays. Read the message, fix it, and run it again.

To undo a published website, go back to the previous release. Either:

- in the Firebase console, open **Hosting**, choose the site
  `mylogiboard`, open **Release history**, and choose **Roll back**
  on the last good release; or
- copy the last good version back to the live site. Its version ID is in
  **Release history** (the part after `versions/`):

  ```bash
  npx firebase hosting:clone mylogiboard@<version-id> mylogiboard:live --project your-project
  ```

  (The Firebase CLI this project uses has no `hosting:rollback` command, so use
  the console or `hosting:clone`.)

Rolling back changes only the website, never the rules, indexes or quiz server.
Then fix the code, or revert the commit (`git revert <commit>`), and deploy again.

**Rules, indexes or the quiz server.** If `firebase deploy` fails, read the
message and run the same command again. A failure partway can leave some parts
updated, so always finish with one full successful deploy. To undo, check out
the last good commit and deploy from it:

```bash
git switch --detach <last-good-commit>
npx firebase deploy --only functions,firestore,storage --project your-project
git switch -
```

Rules that are too strict block pages but never leak data. Do not loosen the
rules to make an error go away. Fix the cause and test with `npm run check`.

## Before real students

Do not collect real student results until you have confirmed that:

1. your Logiscool centre allows this use, the data storage and the design;
2. you know whether parents need to agree, and any needed agreement is complete;
3. the Firebase data location is allowed;
4. the privacy page, the deletion plan and the contact are ready (no
   **Not ready for real students.** on the privacy page, `/privacy`);
5. a check with made-up data worked: sign-in, one quiz link, one try, its
   saved result, and deleting it.

This is a safety check, not legal advice.
