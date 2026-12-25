# Homework library

Open **Homework** in the trainer sidebar. Choose a course to see its assignments.
Filter by lesson or search by title. **Add homework** uses the selected lesson,
or the first lesson if the filter is set to All lessons. Check the course and
lesson before saving.

**Preview PDF** shows the pages that the browser will export. **Download PDF**
does not publish. **Save homework** immediately shares the assignment with
approved trainers. The trainer name appears on the card and stays out of the
PDF. Unsaved changes are not stored. The editor warns before leaving.

Use **Duplicate** to adapt a colleague's assignment. You can switch courses and
lessons before saving an independent copy. Only an author or the owner can
edit, delete or restore the original. The recycle bin is filtered by course.
Restore is available for 30 days. The scheduled cleanup removes expired items
and files that are no longer used.

## Implementation

- The initial catalog in `src/homework/model.ts` contains 45 courses and 745
  lesson numbers. IDs distinguish repeated course codes. Owner changes are
  kept in `homeworkSettings/library`, separate from the quiz courses. Move
  assignments before removing or renumbering a lesson. Deleted items also
  block removal until restored and moved or purged.
- The `homework` callable checks verified trainer access. Firestore holds
  metadata, editable blocks and small JPEG thumbnails. PDFs are generated locally. Each illustrated revision has a private JSON array
  containing only optimized JPEGs in the default Storage bucket under
  `homework/`. The browser requests these through the callable. No public
  download URLs or student sharing links are created.
- The editor accepts PNG, JPEG and WebP up to 15 MB per source file. A document
  can contain 60 blocks and up to 5.5 MB of encoded content. The PDF uses
  A4 pages with selectable text with clickable link annotations and a 40-page limit.
- The gray logo comes from [Logiscool](https://www.logiscool.com/_nuxt/img/logiscool_logo_gray.9090c68.svg).

## Local checks

Run `npm run test:e2e -- homework --workers=1 --trace off` with emulator ports
free. The demo project uses Auth, Firestore, Functions and Storage (9199).
The scheduler does not fire during this browser test. Run
`npm test -- tests/unit/homework.test.ts` for catalog and validation checks.

Before an owner-managed release, confirm the default bucket exists, reconcile
any existing bucket rules with the private homework path, check the Functions
service account's bucket permissions and verify the daily `purgeHomework`
schedule. The new page requires both the frontend and backend changes.
