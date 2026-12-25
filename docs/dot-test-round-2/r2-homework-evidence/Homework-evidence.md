# MyLogiBoard · Round 2 homework evidence
Production UI, 25 December 2026. User-specified QA names; no pre-existing records opened, no real student records, no permanent deletion. Chrome cloud, desktop. Do not represent this as physical mobile testing.

## Actual files and inspections
- **Mix-3-tasks.pdf**: 3 A4 pages, two diagrams, author visible only in library. Full page-one logo/header and slim continuation rule; sequential footer, underline plus real https://www.logiscool.com/ annotation.
- **Mix-4-tasks-draft.pdf**: 3 A4 pages; link, pause task, extra challenge, expected result on page 3. Downloaded while draft; 4-task changes subsequently saved. The earlier and later inputs are near-identical except added task. Round 1 assets are different, so do not infer a one-page saving against Round 1.
- **Blox-Catch-the-Apple.pdf**: 2 A4 pages. A younger student gets three short labeled tasks and a clear apple/basket diagram on page 1. Hint, challenge and expected result occupy only the top third of page 2; not blank but an inefficient extra print page. Captions legible, small and italic.
- **Python-Number-Guessing.pdf**: 2 A4 pages. Visible code in a distinct monospace panel, including indentation and blank line. Copy reliability is reader-dependent; see HW-PDF-01. No page splits mid-code in these samples. Longer examples still need stress/reflow checks.
- **Multilingual-Draft.pdf**: 2 A4 pages from an unsaved edit; no new database record. French, Arabic, mixed English/Arabic, comparisons and two emoji display. MuPDF inserts breaks/duplicate letters into some Latin words; Poppler supplies Arabic in visual order with bidirectional control marks. Logical Unicode copy is not portable.
- All pages were rendered and inspected using MuPDF. Documents contain full-page 1240×1754 JPEGs, about 150 dpi, plus invisible text (render mode 3). None have a tagged structure or a metadata author. These are searchable, **not visible vector text**. In both Mix files, searches for 'spaceship' and 'Moving planets' succeed. Native URL annotations were inspected; the external website was not opened as part of this test.

## Confirmed interactions
- Correct initial state, empty course, course/lesson switch, scoped search, clear search and empty guidance. 'Lesson 2', 'Lesson 02', 'lesson 02', 'LESSON 2', partial title, full title and whitespace-padded 'DOT R2' all found the new record; nonexistent search did not. Immediate desktop refresh kept DOT R2/L02/312. Distinct duplicate course numbers still have course names.
- Mix editor: three tasks plus introduction, diagrams, hint, note, pseudocode **labeled as such**, URL, challenge and result. Added fourth task normally before both closing blocks. Inserted after named blocks: text, picture, code, link, hint and note. Populated Text removal produced Undo removal; restored exact text, then removed deliberately. Additional Expected result permitted; removed the redundant block before saving. Creating the zero-content placeholder alone did not imply data loss.
- First PNG upload; an empty second picture block accepted clipboard PNG and filled the right slot (2 slots, 2 images). Replaced second picture with JPEG. Arrow, rectangle and highlight marks applied through pointer drag. Moving picture down/up kept the modified image and history; undo from editor after opening/leaving preview succeeded and enabled redo, redo succeeded. Computed history availability plus the visible marks in actual downloaded PDF were inspected. No pen, circle, thickness picker or general color selector visible in that editor; mark unavailable controls N/A.
- Save disabled inputs during processing, returned 'Homework saved.', showed 'By Dot Author' and exactly one Mix card under retained filters. Brief transient 'No matching homework' while Working was immediately replaced by the saved card. Actual edit mode labels the save button 'Save changes'. Clinical limitation: the button does not say who can see new work.
- Preview has 'Zoom in' and 'Fit page'. Export is a generated snapshot. Desktop preview images 1 through 3 match actual PDFs. Mobile clipping not proven by desktop results.
- Python fixture save, preview from card, reopening for edit, then Cancel triggered a native confirmation; discarding multilingual draft left stored Python record intact.
- Blox and Python fixtures went to the author's recycle bin (not permanent deletion). Python bin displayed a date, 'Deleted homework stays here for 30 days.' and Restore. No evidence of actual expiry and no date manipulation.

## Developer issues and acceptance tests
**HW-PDF-01 · P1 · Python from a downloaded document cannot be copied reliably across readers.**
1. Open the supplied Python PDF (actual production export); the first code block visibly contains a complete input prompt, parentheses and quotes.
2. Extract or select code in a MuPDF-based reader. First input line stops after 'Enter a ', losing characters required for valid Python. Full-line search returns no hit; a loop header in the second example is split from its colon. Compare exact same bytes via Poppler: the whole line is present.
3. Expected: student can copy a selected block accurately, including indent, quotes, comparison signs, blank lines and Unicode. Actual: copy-compatible in one engine but broken in another. The first page briefly displays the intended answer even when copied syntax is invalid.
4. Suggested fix: genuine Unicode text/embedded fonts with positions measured from the same text runs used for drawing, tagged logical structure, and an accessible text/code alternative. Acceptance: compare both independent readers against canonical sample code, parse both copied examples, test French/Arabic/emoji and full-line searches; preserve original student layout/links. **Python-copy-evidence.png** shows actual export crop + actual extraction.
**HW-PDF-02 · P2 · Zoomed/printed pages are still raster, not accessible vector text.** Inspect every page: one full-page ~150 dpi JPEG plus invisible text; no tags. Scalable/accessible output is still missing despite greatly improved labels, search, first-page hierarchy and links. Acceptance: selectable visible vectors, tagged reading order including code and figures; multi-size visual inspection of actual files, not only browser preview.
**HW-LIB-01 · P2 · A new author's save action conceals cross-trainer sharing.** In the default editor, look at the primary action. It says 'Save homework' and the nearby helper discusses pictures only. Suggested copy: 'Save to shared trainer library', or a short nearby disclosure; no need to invent private drafts. Acceptance: before first save a trainer can accurately tell who may view, download and duplicate it.
**HW-LIB-02 · P3 · Success temporarily sits alongside contradictory empty-state copy.** After saving while filtering for DOT R2, 'Homework saved.', 'Working…' and 'No matching homework' appeared together, followed quickly by the correct card. Suppress empty state during reload; present a skeleton/loading row, then immediately highlight saved card.
**HW-PRINT-01 · P3 · Offer optional space-efficient print layout.** Blox sample has three compact practice tasks yet page 2 uses only the first third, mostly to finish closing blocks. Not a broken page or universal pagination defect. Provide adjustable picture placement or compact print scale with A4 margins and caption grouping; retain standard attractive design.

## Scores (only this workstream)
Library 8/10 (clear filters/count; sharing and feedback gap), editor 8/10 (ordered insert, restoration and working default), picture tools 7/10 (paste, three annotations, persistence; filename and tools could be clearer, no all-device verification), PDF 6/10 (good readable print and classroom hierarchy; unreliable copy and no true vector text), desktop author usability 8/10. No standalone mobile or full-system score from this workstream. Collaboration verdict depends on subsequent reviewer verification.

**Grayscale check:** Rendered actual Mix 4-task page 3 at 300 dpi in grayscale. Link remains underlined; ‘Link’, ‘Task 4’, ‘Extra challenge’ plus star, and ‘Expected result’ are legible without color. See Mix-grayscale-page3.png. This is a digital proof, not a physical paper print or OS print-dialog test.

## Regression ledger (test state at author checkpoint)
‘Round 1’ below means the separately located **emulator** audit, not the owner-supplied summary from another production run.
|ID|Round 2 status|Evidence / scope|
|---|---|---|
|H01/H02|Unable to verify|Actual user reached production Homework. CI target and Storage-rule deployment are not certifiable by normal visible controls; no backend or source inspection performed.|
|H03|Partially fixed|Searchable invisible text exists; raster-only visual pages, no tags, incomplete copy in MuPDF.|
|M01|Fixed on desktop|Empty caption-targeted Picture was filled by clipboard PNG, not an extra broken slot; saved with two images.|
|M02|Fixed on desktop|All specified case/padding/spacing variations tested and found the DOT R2 record.|
|M03|Unable to verify|Normal headings unaffected; 84-character compression needs separate proof.|
|M04|Partially fixed|Zoom in/Fit page toggle works on desktop; 320/360 CSS px and 1024px clipping not certified.|
|M05|Unable to verify|Resolution-vs-PDF placement comparison not yet reproduced.|
|M06|Fixed on desktop|After Arrow/Rectangle/Highlight → Preview → Back, Undo and Redo worked.|
|M07|Fixed on desktop|Remove a populated text block, then Undo removal restores the exact text.|
|M08|Unable to verify|No full boundary matrix at author checkpoint.|
|M09|Not fixed (wording)|New editor says Save homework; no immediate sharing cue next to action. Peer verification pending.|
|M10|Unable to verify|No concurrent saves.|
|M11|Unable to verify|No truly independent simultaneous trainer profiles in this run.|
|Q01|Unable to verify|Desktop thumbnail went from Loading to preview image; not proof of mobile lazy-image fix.|
|L01|Unable to verify|Selecting Lesson 02 in the library carried through; this does not settle default behavior from All lessons.|
|L02|Unable to verify|No load testing or backend inspection; not a runtime performance failure.|

## Cross-trainer verification
A fresh reviewer account (sequential switched login on one shared browser) initially saw course 110/All lessons/empty query rather than Author's saved 312/L02/DOT R2. After choosing the test course, original card by Dot Author offered Preview, Download PDF and Duplicate, no Edit/Delete. Downloaded complete saved four-task original; rendered pixel-for-pixel equal to the earlier four-task draft on each of three pages, with identical text. Signed-in reviewer duplicate screen heading 'Duplicate homework', prefill 'Copy of DOT R2 – Space Adventure', explicit explanation 'You’re working on a copy. Saving creates a separate assignment.' Duplicate renamed DOT R2 – Space Adventure Advanced, moved to L03; first two tasks changed, first picture replaced with 1,600×733 JPEG, new shield challenge added. The two cards showed different owner labels and lessons. The reviewer’s recycle bin for course 431 did not contain Author’s known recycled Python record. Recycled L03 reviewer copy, saw deletion date 12/25/2026 and 30-day retention notice, restored it and reopened in edit mode: both changed tasks, two images, new challenge present. Confirmed under Chrome at actual desktop viewport 1363×936; no claim of simultaneous isolated profiles.

## Final author retest and corrections to provisional ledger
- Author saw or could edit original **four** tasks (two were deliberately changed only in the reviewer's copy, which had no Edit/Delete for Author). Original teacher's two original descriptions and challenge were unchanged; source file had no shield challenge. Original recycled/dated → restored/downloaded; all three rendered pages were pixel-identical to the pre-recycle four-task PDF, including original diagrams and annotations. Then recycled again using Author.
- **M03 · NOT FIXED · P2:** From original edit an 84-character title (maximum UI 85) plus a long task heading. Preview/export. Actual title and task heading squashed into a single narrow-glyph line instead of wrapping. Screenshot from the actual PDF: long-compare-long.png. Body and margins were otherwise intact. Fix headings with controlled multiline wrapping; accept if 84–85-character titles retain normal aspect ratio, produce no clipping/overlap, and footer still reads sensibly. Edge draft discarded; saved original unaffected.
- **M05 · PARTIALLY FIXED:** First 960×440 picture → Resize native prompt, input 480 → PDF export. Measured dark figure extents ~629px to ~575px in same-scale renders. It no longer remains exactly the same, but setting pixel width is not a reliable way to request half-page vs full-page placement. Prefer separate percentage/width selector plus explicit pixel resolution label. Reader comparison files long-compare-normal.png and long-compare-long.png.
- **M08 · NOT FIXED in tested case:** Whitespace-only title triggered alert; invalid URL 'not a URL' emitted 'Add a title and content. Check pictures, task instructions and links beginning with https://.' and Refresh, not an inline Link-specific error. Recommend focus on invalid field, illustrated URL example; test each field independently. Full 60-block boundary intentionally not stress-tested.
- **M09 · NOT FIXED (wording)** is now verified in production across both trainers as well: saving immediately made original visible/downloadable/duplicable for the peer; no pre-save disclosure next to primary button.
- Isolated sessions for all roles were unavailable; switching logins sequentially verified ownership UI, but not competing edits/simultaneous peer auto-updates. Actual original screenshot captured through live browser (1363×936); PDF page renders included.
- All old QA records were left alone, as were all unrelated records. No permanently deleted content.

## Verified cleanup inventory
|Homework|Author|Course|Lesson|Final status|
|---|---|---|---|---|
|DOT R2 – Space Adventure|Dot Author|312 – Mix Advanced|02|Recycled (restored, PDF compared, then recycled again).|
|DOT R2 – Catch the Apple|Dot Author|221 – Blox Advanced fast|02|Recycled through owner's controls.|
|DOT R2 – Number Guessing Game|Dot Author|431 – Python Basic|02|Recycled; owner saw deletion date and Restore.|
|DOT R2 – Space Adventure Advanced|Dot Reviewer|312 – Mix Advanced|03|Recycled, restored/reopened, and finally recycled again. Date and Restore verified.|
Signed out the final Reviewer; Teacher sign-in gate observed, library no longer visible. No further known homework cleanup; automatic 30-day expiry unverified. No source/production configuration changes; no permanent deletions. Trainer collaboration (sequential account verification) 8.5/10: explicit copy UX, owner controls and reversible deletion. Live simultaneous updates not verified.
