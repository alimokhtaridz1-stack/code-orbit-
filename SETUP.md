# Setting up Code Orbit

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

- a **GitHub** account (it holds the code and the website);
- a **Google** account for Firebase (it holds the saved data and the quiz server).

Create them and accept their terms yourself. Turn on two-step sign-in for both.

## 3. Firebase project and the Blaze plan

1. Open the [Firebase console](https://console.firebase.google.com/) and
   create a project. Turn **off** Google Analytics. Code Orbit does not use it.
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
   - your GitHub Pages address, for example `your-name.github.io`;
   - `your-project.firebaseapp.com` (the Google sign-in window uses it).

   Remove `localhost` and anything else.
4. Recommended: in [Google Cloud > APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials),
   open the **Browser key**, choose **Websites**, and allow only
   `https://your-name.github.io/*` and `https://your-project.firebaseapp.com/*`.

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
   and **Password reset** emails: set a sender name such as "Code Orbit" and
   plain wording. Do not change the action link.
6. Keep **Email enumeration protection** on (Authentication > Settings > User
   actions). It is on by default for new projects.
7. Check that your published site's domain is in **Authorized domains** (step 3
   above). The emails link back to `teacher.html` on it.

The student pages never load sign-in or reCAPTCHA. Only `teacher.html` does.

## 6. The web app's public settings

1. Open **Project settings > General > Your apps > Add app > Web**. Do not
   turn on Firebase Hosting.
2. Copy `apiKey`, `authDomain`, `projectId` and `appId`.

These values are public by design. They are not passwords: sign-in, the
database rules and the quiz server protect the data. Never put a private key
or a service-account file in the website or in GitHub.

## 7. Build values

The website needs these values when it is built:

| Value | What to put |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` from section 6 |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_APP_ID` | `appId` |
| `VITE_FUNCTIONS_REGION` | the region from section 4 |
| `VITE_PRIVACY_CONTACT` | a contact that is **safe to publish**, such as a centre email or a web page. Not your private email. |
| `VITE_DATA_LOCATION` | the Firestore location, in words, for example `Doha, Qatar (me-central1)` or `Belgium, Europe (europe-west1)` |
| `VITE_RETENTION_PERIOD` | how long results are kept: `90 days after each try. Then it is deleted automatically.` (see section 13) |

A production build **stops** if any of them is missing. Test builds show **Not ready for real students.** on
the privacy page instead.

- **On your computer:** put them in `.env.production.local` (Git ignores it).
  On Windows, Notepad adds `.txt` to the name. In **Save as**, choose
  **Save as type: All files**, and turn on **View > File name extensions** in
  File Explorer to check the name.

  ```
  VITE_FIREBASE_API_KEY=...
  VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
  VITE_FIREBASE_PROJECT_ID=your-project
  VITE_FIREBASE_APP_ID=...
  VITE_FUNCTIONS_REGION=me-central1
  VITE_PRIVACY_CONTACT=...
  VITE_DATA_LOCATION=Doha, Qatar (me-central1)
  VITE_RETENTION_PERIOD=90 days after each try. Then it is deleted automatically.
  ```

- **For the publish workflow:** in GitHub, open **Settings > Secrets and
  variables > Actions > Variables** and add each one as a repository
  **variable** (not a secret, because they are public).

## 8. Publish the database rules, indexes and quiz server (before the site)

Do this from **your own computer**, signed in to your own Google account.
GitHub never holds a key for this.

1. Create `functions/.env.your-project` (use your project ID in the name; Git
   ignores it) with the region from section 4:

   ```
   FUNCTIONS_REGION=me-central1
   ```

   (Use your own region from section 4. `me-central1` is for a database in Doha.)

   Only deploys to that project read this file. The local emulators do not, so
   the tests keep working. In Notepad, save it with **All files**, so it does
   not end in `.txt`.

2. Sign in and deploy:

   ```bash
   npx firebase login
   npx firebase deploy --only functions,firestore --project your-project
   ```

   This is `firebase deploy --only functions,firestore`. It publishes the
   database rules (`firestore.rules`), the indexes (`firestore.indexes.json`)
   and the quiz server (startTry, resumeTry, checkAnswer, finishTry, rankOnTry,
   rankOnQuiz). The indexes file also holds the two automatic deletion (TTL)
   policies (section 13). The first deploy may ask to turn on some Google Cloud services.
   Say yes. It can take several minutes.

3. Wait until **Firestore > Indexes** shows every index as **Enabled**.
4. Open **Firestore > Time-to-live (TTL)**. It should list two policies on the
   field `expireAt`: collection group `attempts` and collection group `private`,
   both **Serving**. Creating them can take some minutes.

Always publish rules, indexes and the quiz server **before** a website that
needs them. Publish them again whenever `firestore.rules`,
`firestore.indexes.json` or `functions/` change.

## 9. Publish the website (GitHub Pages)

1. In GitHub, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Open **Actions > Publish site > Run workflow**.

The workflow runs only when you start it. Uploading code never publishes the
site. It runs every check (`npm run check`), then publishes `dist/` to GitHub
Pages. It publishes only the website. It cannot change Firebase.

A free GitHub account needs a **public** repository for Pages. Anyone can then
read the code and its history. Never upload student information, private
lesson plans or keys.

## 10. The first owner

1. Open the published site's `teacher.html` and sign in with Google.
2. The page shows **Ask for access** and your **user ID**. Copy it.
3. In the Firebase console, open **Firestore > Data**. Start a collection
   called `owners`. Use your user ID as the **document ID**. Add one field:
   `createdAt`, type **timestamp**, set to now.
4. Reload the page. You now see **Settings**.
5. Open **Settings > Courses** and press **Add starter courses**.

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
  none when idle (`minInstances: 0`), so it has no fixed cost. The first try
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
3. Commit, upload, and run the publish workflow.
4. In the question form, type the file name and a short description.

**Never change or delete a picture that a question uses.** Saved quiz links
show the picture by its name, so changing the file changes every old quiz. Use
a new name for a new version instead. Only upload pictures you may publish.

## 13. Deleting results

**Tries are deleted automatically 90 days after they start.**

- When a try starts, the quiz server saves a field `expireAt` (the start plus
  90 days) on the try (`quizzes/{quiz}/attempts/{try}`) and on its built
  questions (`.../private/built`). Firestore's time-to-live (TTL) policies
  delete both documents after that time. Google usually deletes them within
  24 hours after that day, not at the exact minute. Until then they still
  appear in the teacher's results.
- When a try is deleted (by TTL or by a teacher), the quiz server works out
  that nickname's stars again, so the link's ranking (`private/ranking`) and
  public top 10 (`public/board`) drop it too. Quiz summaries hold no student
  data.
- The 90 days are `RETENTION_DAYS` in `src/quiz/retention.ts`. If you change
  it, change `VITE_RETENTION_PERIOD` too. A change applies only to tries
  started after it.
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

**The website.** If the publish workflow fails, nothing changes: the old site
stays. Read the failed step in **Actions**, fix it, and run the workflow again.
To undo a published change, revert the commit (`git revert <commit>`), upload
it, and run the workflow again.

**Rules, indexes or the quiz server.** If `firebase deploy` fails, read the
message and run the same command again. A failure partway can leave some parts
updated, so always finish with one full successful deploy. To undo, check out
the last good commit and deploy from it:

```bash
git switch --detach <last-good-commit>
npx firebase deploy --only functions,firestore --project your-project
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
   **Not ready for real students.** on `privacy.html`);
5. a check with made-up data worked: sign-in, one quiz link, one try, its
   saved result, and deleting it.

This is a safety check, not legal advice.
