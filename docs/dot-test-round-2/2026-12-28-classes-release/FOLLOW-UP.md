# QA follow-up — 28 December 2026

This supplements REPORT.md; supersedes relevant partial statuses only. No new production records were created in this follow-up.

| Check | Status | Evidence |
|---|---|---|
| Legacy teacher results | PASS | 1 nickname, 2 finished tries; best 100%, latest 0%, 3 stars; Start aggregate 1/2 (50%). [Screenshot](screenshots/28-legacy-trainer-results.jpg). |
| Legacy tries CSV | PASS | Download verified: distinct finished rows, scores 1/100%/3 stars and 0/0%/0 stars. Student ID blank, as expected for standalone. |
| Legacy nicknames CSV | PASS | Download verified: 2 tries, both finished, best raw score 1, latest 0, needs practice Start, cumulative stars 3. |
| Python trainer results | PASS | PixelFoxQA (fictional ID dotqaastro), 1 finished try, 4/4, 100%, 3 stars; four concepts each 1/1. [Screenshot](screenshots/29-python-trainer-results.jpg). |
| Python class tries CSV | PASS | Downloaded file row confirms 4 total, 100%, 3 stars, finished, four correct concept values. |
| Blox normal trainer detail | NOT RUN | Attempted navigation; browser runtime timed out before results could be verified. |
| Other trainer export/print/PDF | PARTIAL | Two CSV types checked; print and class PDF not verified. |
| Sidebar return from class results | FAIL (P2) | Click My classes while viewing archived class Student results. Header changes to My classes but results region remains even after subsequent observations. Back to class then Back to My classes works. [Screenshot](screenshots/30-sidebar-results-stale.jpg). |

**Recommendation:** synchronize route and content state; test navigating from result detail to every teacher sidebar destination. The overall release verdict remains unchanged. Independent Reviewer authentication and ownership checks remain blocked; mobile, concurrency, homework regression and other outstanding tests remain explicitly open. All previous test classes remain archived and quiz links closed. No rankings reset.
