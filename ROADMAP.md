# e-study roadmap

## Current milestone: a usable daily study flow

- [x] React + Vite + TypeScript with SQLite persistence and browser migration.
- [x] Broad learning goals with nested tasks, backlog statuses, priorities, and optional deadlines. No sprints.
- [x] Linked books/courses, study sessions, completion, chapter notes, reflections, and scheduled recall.
- [x] AI goal intake: starting level, desired outcome, and available hours.
- [x] Editable goal/task proposal with effort estimates, resource links to existing library entries, task selection, and explicit approval before saving.
- [x] Automated workflow, database, and CLI adapter verification.
- [ ] Verify live Codex generation in the user's normal terminal. The agent environment currently blocks required local CLI file access.
- [ ] Confirm the full workflow in a real browser with one real learning goal.

## Calendar planning from actual backlog (implemented)

- [x] Save available study days, time windows, session lengths, and weekly capacity.
- [x] Propose sessions using priorities, due dates, pending tasks, effort estimates, and due reviews.
- [x] Show overloaded deadlines and conflicting sessions before approval.
- [x] Allow editing and approval before adding anything to the calendar.
- [x] Replan unfinished work without duplicating tasks or silently moving existing commitments.

Scheduling uses explicit capacity and conflict rules, so it works without Codex. Optional AI feedback explains the preview; it does not edit or approve sessions. Missed reviews and standalone sessions can get recovery sessions while their originals stay in history.

## Next: newsletters and YouTube from chosen sources

### Source selection

- Add a Sources screen for newsletters/publishers and YouTube channels the user explicitly chooses.
- Store source identity, original URL, topics, language, enabled state, and optional subject links in SQLite.
- For YouTube, resolve and confirm the channel identity before importing videos. Only enabled chosen channels are eligible.
- For newsletters, start with pasted issues/links and RSS where the publisher supports it. Optional inbox integration comes later with an explicit account/provider choice and a scoped import rule.
- Adding a publisher/channel is separate from subscribing or sending any email.

### Relevance inbox

- Retrieve candidate content only from chosen enabled sources; deduplicate by canonical item identity.
- Compare the available content with active goals, tasks, current level, language, and interests.
- Explain why an item is relevant and show its source, publication date, original link, and reading/watch duration when available.
- Use titles/descriptions as limited evidence when full content or a transcript is unavailable, and label that limitation. Never invent transcript access or claim a video was watched.
- Put relevant suggestions in a small configurable inbox. Offer save for later, dismiss, and turn into a task.
- Do not silently add suggestions to the backlog or calendar. The user decides what to study.

### Study and retention

- Track newsletter issues and individual videos alongside books and courses.
- Link an issue/video to a goal and tasks; mark read/watched and optionally record notes and actual study time.
- Generate questions from supplied/available content or notes, and retain source attribution.
- Schedule review based on understanding and reuse the existing recall workflow.

### Acceptance criteria

- Videos from unchosen, disabled, or removed channels are excluded.
- Irrelevant content can be filtered out; ranking has a short explanation and references a real learning goal.
- Repeated refreshes do not duplicate suggestions or tasks.
- Refresh failures preserve existing saved content.
- Approving a suggestion creates one traceable task; dismissing does not create work.
- Source removal stops future imports without deleting existing study records unexpectedly.

## Deeper learning feedback

- Discuss chapter/video/newsletter answers, identify gaps, and ask follow-up questions.
- Distinguish confidence from demonstrated understanding; retain prior answers and feedback.
- Suggest targeted practice and review without automatically grading ambiguous answers as facts.

## Backup and recovery

- In-app export/import with preview and validation.
- Automatic SQLite backups and a tested restore flow.
- Recovery controls for pending browser changes and conflicts between tabs.
