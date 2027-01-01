# Threadwall features

Every feature, control and behaviour that people can notice, in one list. The [guide](guide.md) explains how to use them.

Threadwall is an unofficial board for T3 Code desktop. It brings work into one view and opens T3’s own conversations, menus and approval flows. Tested with T3 Code desktop 0.1.18.

## How to read the list

| Status | Entries | Meaning |
| --- | ---: | --- |
| 1.1.1 | 102 | In the 1.1.1 release |
| Unreleased | 54 | On `main`, and not in any release yet |

There are 156 entries in 13 areas. Related entries can describe parts of one feature. The status belongs to the original feature, and **On `main`** marks an unreleased addition to a released one. Keyboard pairs show macOS first, then Windows and Linux. What you can do with a thread also depends on T3’s connection and permissions.

References never change or get reused. New entries take the next number in their area.

## 1. Open Threadwall and return to work

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 1.1 | **Board as home** | The board fills the window by default. First-run setup and direct links still open normally. On `main`, it can reopen in Map when an orchestrator is available. | 1.1.1 |
| 1.2 | **Threadwall in the sidebar** | The four-card icon opens the board and enables it if needed. The entry stays highlighted while Threadwall is on. | 1.1.1 |
| 1.3 | **Collapsed sidebar** | At 768 px and above, the icon sits beside the sidebar toggle where available. An open conversation has its own Back button. | 1.1.1 |
| 1.4 | **Exit Threadwall** | The button restores the usual T3 Code home. Switching off during a conversation leaves the conversation open. | 1.1.1 |
| 1.5 | **⌥⌘K / Ctrl+Alt+K** | Turns Threadwall on or off from the board or a conversation. The shortcut rests in Settings, setup, terminals, previews, menus, and dialogs. | 1.1.1 |
| 1.6 | **Command palette** | Open Threadwall and Exit Threadwall control the same setting. Searching for “kanban” finds the board. | 1.1.1 |
| 1.7 | **Open a thread or draft** | Selecting a card opens the full T3 conversation or composer. The sidebar returns at its saved width and open or collapsed state. | 1.1.1 |
| 1.8 | **Back to Threadwall** | Back, the sidebar entry, or Esc restores the board with search, filters, order, scroll, and loaded history intact. On `main`, returning to Map keeps its selection and scroll position. | 1.1.1 |
| 1.9 | **Context-sensitive Esc** | T3 gets the first chance to stop a run or close Find, menus, and other overlays. Terminals, side chats, and other fields keep their own keys. | 1.1.1 |
| 1.10 | **Settings and other pages** | Settings opens over the board. Other T3 pages use the usual full window. Thread shortcuts remain available on the board, where the sidebar toggle is hidden. | 1.1.1 |

Source: [Integration.tsx](../src/Integration.tsx) · [Home.tsx](../src/Home.tsx) · [integrate.mjs](../scripts/integrate.mjs) · [panel.mjs](../tests/panel.mjs) · [Board.tsx](../src/Board.tsx) · [map.mjs](../tests/map.mjs)

## 2. Follow work across four columns

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 2.1 | **Live columns and counts** | Cards move as T3 reports changes. Each heading counts matching cards, including those beyond the first page. | 1.1.1 |
| 2.2 | **To do** | Shows drafts with content, threads that have never run, and work moved here for later. | 1.1.1 |
| 2.3 | **Working** | Shows connecting, reconnecting, setup, active runs, and waits that are still part of a run. | 1.1.1 |
| 2.4 | **Review** | Keeps decisions and outcomes available, including stopped and failed runs. Reading a result alone does not settle it. | 1.1.1 |
| 2.5 | **Priority in Review** | With the default order, urgent cards lead, followed by unread results and expired reminders, then seen outcomes. | 1.1.1 |
| 2.6 | **Decisions and exceptions** | Highlights approvals, questions, guest requests, actionable plans, unseen failures, usage limits, and offline work. | 1.1.1 |
| 2.7 | **Settled** | Contains threads settled in T3. In the default order, the most recent settlements come first. | 1.1.1 |
| 2.8 | **Unseen outcomes** | When T3 automatically settles at the time of an unseen result or failure, Review keeps the card until seen. A later explicit settlement puts it away. | 1.1.1 |
| 2.9 | **Visible work across machines** | Follows the environments visible in T3’s sidebar. Archived conversations stay in T3’s own views. Grouped subagents stay with their parent. | 1.1.1 |
| 2.10 | **Long columns** | Show … more reveals up to 50 additional cards at a time. Counts cover the loaded list. | 1.1.1 |
| 2.11 | **Earlier settlements** | Load older threads requests more history from connected environments. Retry loading appears if the request fails. | 1.1.1 |
| 2.12 | **Empty states** | Each column distinguishes an empty list from loading, no matches, or a permitted drop. Add project and Open Environments lead to setup when needed. | 1.1.1 |

Source: [Board.tsx](../src/Board.tsx) · [useThreadwall.ts](../src/useThreadwall.ts) · [model.ts](../src/model.ts) · [offline.mjs](../tests/offline.mjs)

## 3. Start work and read a card

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 3.1 | **New thread** | The header opens T3’s composer in the selected or sole project. With several projects and none selected, it offers a project menu. | 1.1.1 |
| 3.2 | **New thread in …** | In an empty or populated To do column, suggests the selected project or where work most recently began. Its arrow offers other eligible projects. | 1.1.1 |
| 3.3 | **Draft cards** | An unfinished draft with content appears in To do. Opening it resumes the draft. An empty composer leaves no card. | 1.1.1 |
| 3.4 | **Draft edits** | During the session, editing a draft updates its recency and supersedes an old placement. Merely reopening it leaves its order alone. | 1.1.1 |
| 3.5 | **Unsent reply** | A cue flags an unfinished reply on an existing thread. The reply stays in T3’s composer. | 1.1.1 |
| 3.6 | **Woke** | An expired reminder remains visible until visited. Work that is still running stays in Working. | 1.1.1 |
| 3.7 | **Sidebar thread rows** | Cards follow Settings → Appearance → Sidebar thread rows, including project icon, name, title, machine, branch, provider, status, and time. Long titles wrap. | 1.1.1 |
| 3.8 | **Badges and links** | T3 supplies pins, terminals, subagents, pull requests, issues, and other available badges. Links work independently of the button that opens the card. | 1.1.1 |
| 3.9 | **Status explanations** | Adds cues such as Not started, Plan Ready, Stopped, and Moved from Review when the sidebar status needs context. | 1.1.1 |
| 3.10 | **Latest message** | Shows a short excerpt when it adds information beyond the title and there is no current progress update. | 1.1.1 |
| 3.11 | **Live progress** | Shows Waiting for another thread, a reported Background task, or the Latest update from the current run. | 1.1.1 |
| 3.12 | **Working and Elapsed** | Shows T3’s running clock or a fallback based on the current run’s start, adjusted to the environment’s clock. | 1.1.1 |
| 3.13 | **Awaiting you** | Counts how long a dated approval or input request has been waiting. | 1.1.1 |
| 3.14 | **Ran** | Shows the latest run’s duration, including waits, when both times exist. Stopped, failed, and settled threads can retain it. | 1.1.1 |
| 3.15 | **Thread details** | Hover or use Tab to see T3’s own detail panel. Drafts and windows narrower than 768 px omit it. | 1.1.1 |

Source: [Toolbar.tsx](../src/Toolbar.tsx) · [ThreadCard.tsx](../src/ThreadCard.tsx) · [useThreadwall.ts](../src/useThreadwall.ts) · [browser.mjs](../tests/browser.mjs)

## 4. Find, narrow, and arrange work

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 4.1 | **Search threads** | Press `/` to search titles, projects, machines, branches, providers, statuses, excerpts, or progress. On `main`, Map hides search and ignores `/`. | 1.1.1 |
| 4.2 | **Clear search** | Esc in a populated search field or the clear button removes the query and keeps the other filters. | 1.1.1 |
| 4.3 | **Older title search** | T3 looks up older settled titles on connected machines. A notice explains delays or local-only results. Search excludes full transcripts. | 1.1.1 |
| 4.4 | **Project menu** | Choose All projects or one project. Machine names, paths, or identifiers distinguish projects with identical names. | 1.1.1 |
| 4.5 | **Project boundaries** | All projects includes visible work in archived projects. Only current projects accept new threads. A missing selection falls back to All projects for search and history. | 1.1.1 |
| 4.6 | **Project handoffs** | Filtering by the source project can retain a link to a conversation that moved elsewhere. | 1.1.1 |
| 4.7 | **Quick filter counts** | Each count uses the selected project, search, and displayed columns before applying a quick filter. Categories can overlap. Select one at a time, then select it again to clear. | 1.1.1 |
| 4.8 | **Approvals** | Shows threads waiting for permission. | 1.1.1 |
| 4.9 | **Questions** | Shows requests for input or action, including guest requests. | 1.1.1 |
| 4.10 | **Failures** | Shows threads whose status or latest run indicates a failure. | 1.1.1 |
| 4.11 | **Unread** | Shows results that T3 considers unread. | 1.1.1 |
| 4.12 | **Unsent replies** | Shows existing threads with pending replies, including drafts that have become threads. | 1.1.1 |
| 4.13 | **Clear filters** | When nothing matches, clears the search, project selection, and quick filter together. | 1.1.1 |
| 4.14 | **Recent first** | The default sort uses recency within priority groups and gives pinned cards precedence among comparable items. | 1.1.1 |
| 4.15 | **Oldest first and Title** | Sort chronologically from oldest to newest or alphabetically by thread title within the applicable groups. | 1.1.1 |
| 4.16 | **Manual** | Uses the positions chosen on the board, keeping new requests visible and older history behind newer manually placed settlements. | 1.1.1 |
| 4.17 | **Group by project** | Groups cards alphabetically by project within each column or Review section, retaining the selected order inside each group. | 1.1.1 |
| 4.18 | **Working and review only** | Hides To do and Settled. Select the × beside the view name to restore all four columns. Moving work to To do can also reveal it. | 1.1.1 |
| 4.19 | **Compact cards** | Hides progress and message excerpts while retaining core status and timing. Activity text remains searchable. | 1.1.1 |
| 4.20 | **Collapse To do or Settled** | Each chevron independently folds its column to a narrow strip with the count. The strip still accepts permitted drops. | 1.1.1 |

Source: [Toolbar.tsx](../src/Toolbar.tsx) · [model.ts](../src/model.ts) · [useHistory.ts](../src/useHistory.ts) · [Board.tsx](../src/Board.tsx) · [model.test.mjs](../tests/model.test.mjs) · [guide.md](guide.md)

## 5. Work through Review

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 5.1 | **Next thread or N** | Takes urgent Review items before unread results and expired reminders. On `main`, Next thread and N work in Map too, using the same filtered queue. | 1.1.1 |
| 5.2 | **One visit per cycle** | Visits each eligible thread before wrapping. Changing the search, project, or quick filter starts a new cycle. A target beyond the first page is revealed on return. | 1.1.1 |
| 5.3 | **Next in a conversation** | Continues the board’s cycle without returning to the board. Opening a thread by another route also counts as a visit. | Unreleased |
| 5.4 | **⌥⌘J / Ctrl+Alt+J** | Opens the next waiting thread from a conversation, including from the main composer. Typed text stays as a draft. Other fields and overlays retain their keys. | Unreleased |
| 5.5 | **Waiting count** | Next excludes the open thread, shows 99+ for long queues, and stays in place but inactive at zero. It never approves, replies, or settles. | Unreleased |
| 5.6 | **Active filters in the conversation** | The conversation header names the filters narrowing Next. Select the notice to clear them and focus Next. Narrow windows keep the names in a tooltip. Map has its own control (13.21). | Unreleased |
| 5.7 | **Review sections** | Splits Review into counted sections before grouping by project. Empty headings disappear. Switching sections off restores one list. | Unreleased |
| 5.8 | **Needs you** | Keeps urgent decisions and exceptions together at the top of Review. This section cannot be folded. | Unreleased |
| 5.9 | **New** | Collects unread outcomes and reminders that have woken, below urgent work. This section stays open. | Unreleased |
| 5.10 | **Seen** | Groups reviewed outcomes. Folding hides all of them and shows the hidden count. A search or quick filter opens the section temporarily. | Unreleased |

Source: [Toolbar.tsx](../src/Toolbar.tsx) · [Home.tsx](../src/Home.tsx) · [Integration.tsx](../src/Integration.tsx) · [model.ts](../src/model.ts) · [panel.mjs](../tests/panel.mjs) · [map.mjs](../tests/map.mjs)

## 6. Manage snoozed work

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 6.1 | **Snoozed under To do** | Slim rows list snoozed threads by next wake time, even while work continues. Indefinite snoozes come last. Show … more expands long lists. | Unreleased |
| 6.2 | **Wake details** | Shows time remaining, the project, status, and a local wake time or “until you wake it”. A limited thread can show whether it resumes or returns to Review. | Unreleased |
| 6.3 | **Fold Snoozed** | The folded heading shows the hidden count and next timed wake. Collapsing To do retains a separate snoozed count. | Unreleased |
| 6.4 | **Search snoozed work** | A text search, including the word “snoozed”, can reveal sleeping rows. Quick filters and Working and review only hide them. | Unreleased |
| 6.5 | **Separate counts** | Snoozed rows stay out of the normal To do total, quick filters, provider rings, and the Next queue. | Unreleased |
| 6.6 | **Open or wake** | Open a row to visit the conversation, or choose Wake from its T3 menu to end the snooze. Rows have no drag or move menu. T3 handles timed and early wakes. | Unreleased |

Source: [Sections.tsx](../src/Sections.tsx) · [Board.tsx](../src/Board.tsx) · [useThreadwall.ts](../src/useThreadwall.ts) · [offline.mjs](../tests/offline.mjs)

## 7. Move cards and act on threads

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 7.1 | **Drag and drop** | Drag a card to change its column or order. A marker or highlight shows the destination, and unavailable columns dim. | 1.1.1 |
| 7.2 | **Organise (…)** | Offers valid moves, restoration to the automatic column, and Move to top or Move to bottom within the current group. | 1.1.1 |
| 7.3 | **Local placement** | Move quiet work between To do and Review without changing T3. A move cannot start a run or hide a pending decision. Some local placements switch the sort to Manual. | 1.1.1 |
| 7.4 | **Reordering** | Choosing a new position switches to Manual. Reordering respects priority, section, and project grouping. Filtered-out cards keep their relative order. | 1.1.1 |
| 7.5 | **New activity** | A new run, open request, or reminder can override a saved position. Reading, renaming, or translating an unchanged result preserves it. | 1.1.1 |
| 7.6 | **Restore automatic placement** | Clears custom positions and order, then returns to Recent first. The command leaves settlement unchanged. | 1.1.1 |
| 7.7 | **Settle thread** | Moving an eligible unsettled card to Settled asks T3 to settle that thread alone. The drag target and menu indicate when the action changes T3. | 1.1.1 |
| 7.8 | **Un-settle and move to …** | Moving out of Settled asks T3 to reopen the thread and place it in the chosen eligible column. Restoring a card already settled in T3 can be local. | 1.1.1 |
| 7.9 | **Settlement restrictions** | Running work, approvals, open questions, guest requests, offline threads, drafts, and read-only connections block settlement moves. Plans, failures, and limited runs may still qualify. | 1.1.1 |
| 7.10 | **Immediate feedback** | The card moves immediately. If T3 refuses, the board removes the attempted move. A newer run or request can bring the card back. | 1.1.1 |
| 7.11 | **Undo** | T3’s Undo notice appears at the top of the board for supported actions. Undoing settlement can restore the earlier placement. | 1.1.1 |
| 7.12 | **Thread and draft menus** | Right-click, Shift+F10, or the menu key opens T3’s own actions and confirmations. Options include Snooze on eligible threads and Discard draft on drafts. | 1.1.1 |
| 7.13 | **Rename… or F2** | Edits the title on the card while cards hold still. Enter or clicking away saves through T3. Esc cancels. | 1.1.1 |
| 7.14 | **Mark unread** | After T3 accepts, the card returns to Review. A settled thread keeps its Settled label and can return to Settled when read. | 1.1.1 |
| 7.15 | **Pin controls** | Cards reflect T3’s pin status and expose its unpin action. The default order accounts for pinned work within a priority group. | 1.1.1 |

Source: [Board.tsx](../src/Board.tsx) · [model.ts](../src/model.ts) · [ThreadCard.tsx](../src/ThreadCard.tsx) · [browser.mjs](../tests/browser.mjs) · [offline.mjs](../tests/offline.mjs)

## 8. Monitor provider allowances and limits

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 8.1 | **Provider rings** | One ring appears per provider instance and environment represented in To do, Working, or Review. Drafts with a selected provider count. | 1.1.1 |
| 8.2 | **Project scope** | Rings follow the selected project regardless of search, quick filters, folds, or pagination. Settled and sleeping cards are excluded. On `main`, Map retains these rings and their project scope. | 1.1.1 |
| 8.3 | **Remaining allowance** | Shows the lowest applicable percentage across relevant models. Session and weekly windows take priority. Other reported plan limits are used if neither exists. | 1.1.1 |
| 8.4 | **Low and missing readings** | Amber at 25% or less, red at 10% or less, dashed red at zero, and dotted when a reading is missing or expired. | 1.1.1 |
| 8.5 | **Usage details** | Hover, focus with Tab, or tap for individual balances, bars, and reset countdowns. Esc closes the details. T3 supplies fresh readings after reset. | 1.1.1 |
| 8.6 | **Resets in …** | Shows the reset T3 recorded for the limit that stopped a run, including in Compact cards. Settled cards and stops without a valid time omit it. | Unreleased |
| 8.7 | **Resumes in …** | Shows when T3 plans to resume this run automatically, taking a longer snooze into account. Threadwall does not initiate the restart. | Unreleased |
| 8.8 | **Reset time passed** | When the recorded time elapses, the card reports that fact without assuming the provider has lifted the limit. | Unreleased |

Source: [ProviderUsage.tsx](../src/ProviderUsage.tsx) · [useThreadwall.ts](../src/useThreadwall.ts) · [ThreadCard.tsx](../src/ThreadCard.tsx) · [production.mjs](../tests/production.mjs) · [Board.tsx](../src/Board.tsx)

## 9. Choose settings and keep preferences

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 9.1 | **Threadwall switch** | Sets the board as home on this device and defaults to on. Changing it leaves Settings open. In 1.1.1 the switch sits under General → Sidebar. | 1.1.1 |
| 9.2 | **Settings → Threadwall** | The page follows Appearance and includes the unofficial-project notice. Settings search recognises “kanban” and individual controls, including Route map. | Unreleased |
| 9.3 | **Board switches** | Review sections, Snoozed threads, Provider usage, and Route map default to on. Each switch applies immediately and offers a reset once changed. | Unreleased |
| 9.4 | **Saved view** | Remembers project, sorting, grouping, display options, folds, and manual positions. Search and quick filters last for the session. On `main`, it also remembers Columns or Map and the last orchestrator. | 1.1.1 |
| 9.5 | **Storage feedback** | A failed switch change shows an error and keeps the old value. Unsaved board changes carry a warning that they will last only until reload. | 1.1.1 |
| 9.6 | **Data boundaries** | Preferences exclude message text, titles, and searches. Threadwall uses T3’s connection without adding a server, account, or analytics. On `main`, it also reads plans written by agents, and remembers map choices and which threads are orchestrators. | 1.1.1 |
| 9.7 | **Control of conversations** | T3 handles replies, approvals, and code review. Board moves never send prompts, grant permission, interrupt runs, or archive threads. On `main`, Orchestrator attaches instructions to a message you send. | 1.1.1 |

Source: [Settings.tsx](../src/Settings.tsx) · [Integration.tsx](../src/Integration.tsx) · [model.ts](../src/model.ts) · [integrate.mjs](../scripts/integrate.mjs) · [offline.mjs](../tests/offline.mjs) · [orchestrators.ts](../src/orchestrators.ts) · [useRoutes.ts](../src/useRoutes.ts)

## 10. Use the keyboard and different window sizes

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 10.1 | **Arrow keys and Enter** | Arrows move through visible cards, skipping empty or folded columns. Enter opens a card. On `main`, arrows navigate Map and Enter first selects a card (13.17). | 1.1.1 |
| 10.2 | **Keyboard focus** | Returning follows the last conversation. After a move or removal, focus follows the card, a neighbour, or the board. Programmatic focus avoids opening hover details. | 1.1.1 |
| 10.3 | **Accessible labels and announcements** | Card labels include status cues. Accepted moves announce the destination and filtered position to screen readers. Live countdowns avoid repeated announcements. | 1.1.1 |
| 10.4 | **Responsive controls** | Below 1,248 px quick filters take another row. Narrow windows shorten labels and allow sideways scrolling. On `main`, Map has a dedicated toolbar and scrolls within its own region. | 1.1.1 |
| 10.5 | **Independent scrolling** | Each column scrolls vertically on its own. Scrollbars stay visible during use and fade after 500 ms of inactivity. Reduced motion removes the fade. | 1.1.1 |
| 10.6 | **Language** | The board’s own controls use English. Reused T3 content follows the host language where available. | 1.1.1 |

Source: [ThreadCard.tsx](../src/ThreadCard.tsx) · [Toolbar.tsx](../src/Toolbar.tsx) · [board.css](../src/board.css) · [panel.mjs](../tests/panel.mjs) · [production.mjs](../tests/production.mjs) · [RouteMap.tsx](../src/RouteMap.tsx) · [map.css](../src/map.css)

## 11. Themes and appearance

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 11.1 | **Existing theme support** | Uses the host’s light and dark modes, colours, typography, corner radii, and custom CSS. The built-in T3 Code theme works with the board enabled. | 1.1.1 |
| 11.2 | **Threadwall Spaceship** | Optional light and dark palettes with cool greys and blue accents. | 1.1.1 |
| 11.3 | **Threadwall Terminal** | Optional light and dark monochrome palettes with high-contrast text. | 1.1.1 |
| 11.4 | **Threadwall Earth** | Optional light and dark palettes with warm sand, deep green tones, and amber accents. | 1.1.1 |
| 11.5 | **Independent themes** | Settings → Appearance applies a theme across the app. The three optional themes work independently of the board and share fine lines, corner brackets, and subtle card scanlines. | 1.1.1 |
| 11.6 | **Theme hooks** | Documented selectors target the board, columns, cards, and To do creation control. On `main`, additional selectors cover Map (11.8). | 1.1.1 |
| 11.7 | **Section and snooze styling** | Dedicated selectors distinguish section headings and slim snoozed rows from ordinary cards. | Unreleased |
| 11.8 | **Map styling** | Themes can target `.kb-map`, `.kb-map-card`, `.kb-map-line`, and `.kb-area`. Attributes give a card’s state, whether it has a thread, and whether it is on the critical route. | Unreleased |

Source: [core.css](../themes/source/core.css) · [spaceship.json](../themes/source/spaceship.json) · [terminal.json](../themes/source/terminal.json) · [earth.json](../themes/source/earth.json) · [guide.md](guide.md) · [themes.test.mjs](../tests/themes.test.mjs) · [map.css](../src/map.css) · [map.mjs](../tests/map.mjs)

## 12. Install, update, and restore

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 12.1 | **Offline installation** | Separate macOS, Windows, and Linux ZIPs contain a finished frontend, the three themes, and a launcher. Installation requires no build tools or administrator access. | 1.1.1 |
| 12.2 | **File checks and preservation** | Launchers check the payload and keep existing theme files and earlier versions. A different frontend in the same version folder is protected. | 1.1.1 |
| 12.3 | **Manual and selective installation** | The board folder can be selected directly. Individual themes can be imported separately. The launchers are unsigned. | 1.1.1 |
| 12.4 | **Desktop trust** | View → Use Custom Frontend… and Trust and Use activate the chosen folder in T3. The installer leaves that decision to the user. | 1.1.1 |
| 12.5 | **Updates and rollback** | Select a newer or previous version folder in T3. View → Restore Bundled Frontend restores the built-in interface. Threads and projects remain with T3. | 1.1.1 |
| 12.6 | **Independent identity** | The frontend has its own name and four-card icon. It suppresses the upstream GitHub star prompt and keeps the host’s identity for its services. | 1.1.1 |

Source: [INSTALL.md](../INSTALL.md) · [install.sh](../scripts/install.sh) · [install.cmd](../scripts/install.cmd) · [brand.mjs](../scripts/brand.mjs) · [installers.test.mjs](../tests/installers.test.mjs)

## 13. Orchestrator and Route map

### Set up an orchestrator

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 13.1 | **Route map setting** | On by default. Turning it off hides Map, the composer option, and badges. It stops new plan attachments, file reads, and map lookups while preserving saved choices. | Unreleased |
| 13.2 | **Orchestrator** | Off initially. Mark a draft or thread in the prompt box. The control is hidden when Threadwall is off. With multiple models, it says “Choose one model to use Orchestrator”. | Unreleased |
| 13.3 | **Route plan chip** | The next eligible message asks the agent to list all its work, including work on hold, before it starts the first thread, and to keep that list up to date. A tooltip explains the sent chip. | Unreleased |
| 13.4 | **One accepted message** | Slash commands, messages without text, multi-model sends, and approval feedback go without the chip. It waits until T3 accepts an eligible message. Turn the option off and on to ask again. | Unreleased |
| 13.5 | **Orchestrator badge** | Marked drafts and threads show a badge except in slim snoozed rows. A draft’s mark follows its first accepted message, including a slash command. | Unreleased |
| 13.6 | **Local marks and map preferences** | The device keeps up to 200 records of marks, map views, and detected orchestrators. Choosing a view alone adds no mark. When space runs out, detected orchestrators that nobody marked go first. Save errors appear on screen. | Unreleased |

### Read the route

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 13.7 | **Map / Columns** | The button beside Next thread switches views. Returning to Columns restores the search, filters, and scroll position. The board shows Columns if no orchestrator qualifies. | Unreleased |
| 13.8 | **When Map appears** | Marked threads and those that started at least two others qualify. This device remembers them after their helpers go idle, without adding a badge. Provider helpers, archived orchestrators, and hidden environments are excluded. | Unreleased |
| 13.9 | **Orchestrator menu** | Switches between plans, listing unfinished orchestrators first and newest first within each group. Each entry shows its project and whether it is settled. | Unreleased |
| 13.10 | **Progress and Open orchestrator** | Counts the plan’s threads and steps, and shows a bar of settled, working, review, to do, not found, and unchecked items. When one thread has several items, the line says so. Open orchestrator opens the coordinating conversation. | Unreleased |
| 13.11 | **Where to start** | Says how many items need you and names the first: requests, then whatever holds up the most work. Select the name to find its card. It also counts the threads, steps, or items that can start now. Snoozed work is left out. | Unreleased |
| 13.12 | **Now, Next, 3, 4…** | Columns run from left to right, and their headings stay in view. Now has no unfinished prerequisites. Dashed arrows show dependencies. Long links stay faint until highlighted. | Unreleased |
| 13.13 | **Critical route** | The first row shows the longest unfinished chain and its remaining item count. A tooltip explains the term. Full time estimates can break ties. The map says when other chains are equally long. A dependency loop prevents a critical route. | Unreleased |
| 13.14 | **Live card states** | Shows T3’s live status, including threads on linked computers. Flags snoozed work, unfinished prerequisites, and early starts. | Unreleased |

### Select, open, and track items

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 13.15 | **Select a card** | Highlights what the selection needs and what it holds up, and describes it in words. Esc, Show all, or a second click clears it. | Unreleased |
| 13.16 | **Open thread** | Opens the linked conversation. A stack with multiple threads offers a menu. Double-click opens a single linked thread. Items without a thread have no Open button. | Unreleased |
| 13.17 | **Map keyboard controls** | Arrows move within a step or to the nearest card in an adjacent step. Enter selects, then opens a single linked thread on the second press. | Unreleased |
| 13.18 | **Stacked cards** | Three or more similar items can share a card with a “+ … more” count. Critical-route cards stay separate. Threads and steps never share a stack, nor do items with different states, so no request is hidden. | Unreleased |
| 13.19 | **Not linked to unfinished work** | Lists unfinished items with no remaining dependencies or dependants. They can still be ready. | Unreleased |
| 13.20 | **Settled items** | Select the settled count beside or below the map to see finished items. Those with a message icon open their thread. | Unreleased |
| 13.21 | **Filters on the map** | The toolbar names the search, project, and quick filter still narrowing Next. Select the notice to clear them all. The plan itself spans the orchestrator’s projects. | Unreleased |
| 13.22 | **Decisions and shared threads** | A dedicated thread determines its item’s status. The agent can mark decisions, other steps without a thread, and shared-thread items done in the plan. Completed T3 helpers count as settled. | Unreleased |

### Explore areas and keep the plan current

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 13.23 | **By area / Whole plan** | With at least two areas, plans over 60 unfinished items open By area. Each orchestrator remembers your choice. Counts can change without switching views. | Unreleased |
| 13.24 | **Area rows** | Shows each area’s settled and total counts, with a dot for each unfinished item at its step. Items in review have square dots. A tooltip counts every state. The “Other” row collects items without an area. | Unreleased |
| 13.25 | **One area in detail** | Select an area to see its work, direct prerequisites, and the full critical route. Similar items from another area can share a card that names the area and counts its threads or steps. | Unreleased |
| 13.26 | **Plan updates** | While Map is visible, updates to its orchestrator trigger a reread at most every five seconds. If a read fails or the file is malformed or gone, the last valid plan stays until the app reloads. | Unreleased |
| 13.27 | **Plan and connection notices** | Explains missing, invalid, or unreadable plans, skipped entries, and loops. “Thread not found” means that no connected computer has the thread. “Could not be checked” means that a computer gave no clear answer. Failed checks are repeated on reconnection. | Unreleased |
| 13.28 | **Ask for a plan or an update** | Ask for a plan when there is none. Ask for an update when the plan is invalid, gone, out of date, circular, or lacks two or more unfinished threads. Turn on Orchestrator can appear instead if the option is off. Your next eligible message carries the request. Offers wait while the orchestrator works. | Unreleased |

### Threads, steps, and moves

| Ref | Feature or control | What it does | Status |
| --- | --- | --- |
| 13.29 | **Threads and steps** | A solid card with a message icon has a thread you can open. A hollow, dashed card has none. Planned steps say “no thread”. | Unreleased |
| 13.30 | **Plan date** | Shows when the agent last updated the plan. Warns that it may be out of date if the orchestrator finished a turn more than 30 minutes later, or if the plan has no date. | Unreleased |
| 13.31 | **Cancel a request** | Takes back a waiting Route plan chip and keeps the map. A badge added only by that request goes too. Cancel is hidden while an agent without a plan still needs its first instructions. | Unreleased |
| 13.32 | **Moves from the board** | Moving a card between To do and Review also changes it on the map, which says “Moved to To do” or “Moved to Review”. Work that depends on it still waits until the thread settles. | Unreleased |
| 13.33 | **Moves between computers** | When T3 moves a thread to another computer, its Orchestrator choice and map follow. The next eligible message asks the agent for a plan again, because the old file stays behind. | Unreleased |

Source: [OrchestratorToggle.tsx](../src/OrchestratorToggle.tsx) · [orchestrators.ts](../src/orchestrators.ts) · [plan.ts](../src/plan.ts) · [Settings.tsx](../src/Settings.tsx) · [ThreadCard.tsx](../src/ThreadCard.tsx) · [integrate.mjs](../scripts/integrate.mjs) · [Board.tsx](../src/Board.tsx) · [Toolbar.tsx](../src/Toolbar.tsx) · [RouteMap.tsx](../src/RouteMap.tsx) · [useRoutes.ts](../src/useRoutes.ts) · [routeGraph.ts](../src/routeGraph.ts) · [mapLayout.ts](../src/mapLayout.ts) · [AreaOverview.tsx](../src/AreaOverview.tsx) · [map.css](../src/map.css) · [map.mjs](../tests/map.mjs) · [plan.test.mjs](../tests/plan.test.mjs) · [route.test.mjs](../tests/route.test.mjs) · [guide.md](guide.md)

## Limits

- **Plan size.** Threadwall reads up to 1,000 items from a plan.
- **The agent’s part.** The agent writes the plan to `.threadwall/<thread id>.json` in its working folder. Threadwall only reads it, and never starts a thread or sends a message by itself.
- **After a reload.** If the plan file is gone, the map has nothing to show until the agent writes a new one.
- **Detected orchestrators.** Without the Orchestrator option, this device must have seen the thread start two others.
- **Cancelled messages.** Cancelling a queued message loses its Route plan chip. Turn Orchestrator off and on to ask again.
- **Linked computers.** A computer that is not connected cannot say whether it has a thread.
