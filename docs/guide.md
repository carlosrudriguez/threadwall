# Using Threadwall

Everything the board does, in detail. For installation see the [README](../README.md). For a short list of every feature, and which ones are released, see [Threadwall features](features.md).

## Turn Threadwall on or off

| From | On | Off |
| --- | --- | --- |
| Board | | **Exit Threadwall** at the top right |
| T3’s left sidebar | **Threadwall** at the bottom, which also opens the board | |
| Keyboard | **⌥⌘K** on macOS, **Ctrl+Alt+K** elsewhere | The same keys, also inside a conversation |
| Command palette | **Open Threadwall** | **Exit Threadwall** |
| Settings → Threadwall | **Threadwall** switch | The same switch |

All of them change one setting, saved on this device. Turning Threadwall on opens the board. From Settings, the board becomes home and you stay in Settings. Turning it off shows stock T3 at once and keeps an open conversation open. From the board, T3 shows its own home, which usually starts a new draft. If the change cannot be saved, Threadwall shows a warning and stays as it was.

The keys leave terminals, previews, dialogs, open menus such as the model picker, and Settings alone.

## Settings

**Settings → Threadwall** holds that switch and four parts of the board. All are on at first. Turn off what you don’t want:

| Switch | Off |
| --- | --- |
| **Review sections** | Review is one list again, in the same order |
| **Snoozed threads** | Snoozed threads appear only in T3’s own sidebar |
| **Provider usage** | The rings beside **New thread** are hidden |
| **Route map** | The map, the **Orchestrator** option in the prompt box and the badge on its card are hidden |

Changes apply at once and are saved on this device. If one cannot be saved, the page says so and the switch stays as it was.

## Conversations

- Select a card, or choose **New thread**, to open T3’s own conversation. The board is hidden and T3’s left sidebar returns, just as wide or as collapsed as you left it. Use the sidebar to switch conversations as usual.
- Choose **Back to Threadwall** at the top left of the conversation, **Threadwall** in the sidebar, or press **Esc** to return. Threadwall stays on. The board keeps its search, filters, order and scroll position, and focus returns to the card of the conversation you left. Text you typed stays as a draft.
- **Next** beside it opens the next thread that waits in Review, without a stop at the board. Its number counts the others that wait: requests and other urgent cards, unread results and expired reminders. Press **⌥⌘J** on macOS or **Ctrl+Alt+J** elsewhere for the same, also while you type a message, which stays as a draft. It only opens threads.
- **Next** continues the cycle of **N** on the board, with the same search, project and quick filter. It never offers the open thread. With nothing else waiting it stays in place, dimmed and without a number.
- While a quick filter, a project or a search narrows that count, a notice at the top right, before T3’s panel buttons, names them. Choose it to clear them all without leaving the conversation. In windows under 1,024 px wide it shows its icons alone, and its tooltip has the names.
- In windows under 1,024 px wide, the two controls shorten to **← Threadwall** and the number with an arrow. Under 480 px, the way back is its arrow alone.
- **Esc** first closes any open menu, dialog, search or picker, and stops a run where T3 uses it for that. It is left alone in terminals, file and preview panels, side chats and other text fields. The keys for **Next** rest in the same places, and while a menu or dialog is open.
- **Threadwall** in the sidebar is highlighted while Threadwall is on. When the sidebar is collapsed, its icon moves beside the sidebar toggle in windows at least 768 px wide. In narrower windows, open the sidebar to find it. Conversations show **Back to Threadwall** there instead.
- On the board, T3’s sidebar and its shortcut are unavailable. Reach Settings, Usage and other pages from the command palette. **Back** in the sidebar leaves Pull requests and similar pages.

## Using the board

### Provider limits

A provider’s ring stays beside **New thread** while it has a thread in **To do**, **Working** or **Review**, even when no agent is running. A draft counts once it has a provider selected. Threads in **Settled** don’t count. Threads using the same instance on the same machine share a ring. The project menu sets the scope. Searching or using a quick filter leaves the rings in place. Snoozed threads don’t count. Hide the rings in **Settings → Threadwall**.

The ring shows the lowest remaining percentage across the session and weekly limits that apply to those threads’ models. A weekly-only plan shows its weekly allowance. If neither window exists, Threadwall uses the other plan limits T3 reports. The ring turns amber at 25% and red at 10%. A dotted grey ring means no current reading is available. A dashed red ring means 0% remains.

Hover over a ring, focus it with **Tab**, or tap it to see the individual allowances and any reported reset times. **Escape** closes the details. Threadwall reads T3’s provider updates and waits for a new reading after a reset.

### Columns and controls

| Column | What appears here |
| --- | --- |
| To do | Unsent drafts with content, threads that have never run, and work moved here for later. Snoozed threads follow below. |
| Working | Work in progress, including setup and background waits. |
| Review | Everything that has run and is not settled. Approvals, questions, plans, unseen failures and offline work come first, then unread results and expired reminders, then outcomes you have seen, including stopped and failed runs. Headings mark these three groups. |
| Settled | Threads that are settled in T3, whether by you, by an agent or by T3 itself after inactivity or a merged pull request. If T3 settles a thread by itself before you have seen its result, the card waits in Review until you have. |

- Review has three sections. **Needs you** holds requests, unseen failures and other urgent cards, **New** holds unread results and expired reminders, and **Seen** the rest. An empty section has no heading. Select **Seen** to fold it, which is remembered. Folding hides all its cards, the heading says how many, and a thread you read meanwhile joins them when you return. A search or quick filter opens it until you clear that.
- **Snoozed** lists snoozed threads in slim rows at the foot of To do, the next to return first. Each shows the time left, when it ends and its project. One without an end comes last. Open a row, or right-click it and choose **Wake** to bring the thread back now. Rows cannot be dragged. Running threads you snoozed stay here, marked **Working**. T3 itself ends a snooze early for a request or a new failure, and the card then returns to its usual column.
- Snoozed threads count in none of the columns, quick filters or rings, and **Next** skips them. Search finds them, also by the word “snoozed”. The list can be folded, and the heading then says how many are hidden and when the next one returns. Collapsing To do keeps both counts.
- Choose **New thread** to open T3’s composer in the selected project. With several projects and no filter, pick a project from the menu. Your usual model and permission controls stay in the composer. Same-named projects include their workspace path or a unique identifier.
- **To do** has its own **New thread in …** button, in the empty column or in a slim row above its cards. It names the selected project, or with **All projects** the one where a run last began. Its arrow lists the others and starts the thread in the one you pick. Leave the conversation without sending to keep what you typed in To do as a draft. An empty draft leaves no card.
- **All projects** keeps visible threads from archived projects. Archived projects are excluded from the new-thread picker. If the selected project becomes unavailable, history and search use All projects too. Filtering to the source of a moved thread keeps a link to the conversation.
- Cards show what T3’s sidebar row shows: project icon and name, status or time, title, machine, terminals, subagents, pull request, linked issues, pin and provider logo. They follow **Settings → Appearance → Sidebar thread rows**, so a change there updates both. Long titles always wrap onto a second line. Cards add the latest message, which **Compact cards** hides, and a short note only where T3’s status does not explain the column, such as **Not started**, **Plan Ready**, **Stopped** or **Moved from Review**. A settled card shows when it was settled, as its row does. Where there is no room, the machine name gives way to its icon.
- Rest the pointer on a card, or reach it with **Tab**, for T3’s own thread details. Drafts have none, as in the sidebar, and windows under 768 px wide show none, as they would cover the next card.
- Right-click a card, or press **Shift+F10** or the menu key, for T3’s own thread or draft menu, with the same actions and confirmations as in the sidebar. The board follows the result: a settled thread goes to Settled, an un-settled one leaves it, and one marked unread returns to Review wherever it was. A settled thread marked unread on this device stays there, labelled **Settled**, until you read it. After an action T3 can undo, its Undo notice appears at the top of the board.
- **Rename…** in that menu, or **F2**, edits the title on the card. **Enter** or clicking elsewhere saves, **Esc** cancels. Cards stay still until you finish.
- **Unsent reply** identifies a pending reply on an existing thread. **Woke** marks an expired snooze until you visit the thread. Active runs stay in Working.
- Reply, inspect changes and handle approval requests in the conversation itself. The board never does this for you.
- Search titles, projects, machines, visible excerpts, branches, providers and statuses. T3 can also look up older settled titles on connected machines. Search does not index entire transcripts. The project menu follows the machines visible in your sidebar.
- Press **/** to search. On a focused card, **↑** and **↓** move through the displayed cards, **←** and **→** move between columns, **Enter** opens the thread, and **Esc** returns from the conversation.
- Choose **Next thread** or press **N** to cycle through outstanding requests and other urgent cards in Review, then unread results and expired reminders. Each eligible thread opens once per cycle, even as results become read. **Next** in a conversation goes on with the same cycle. Changing the search, project or quick filter starts a new cycle. Opening a card leaves approvals and settlement to you.
- Click **Approvals**, **Questions** (including requests for action and guest messages), **Failures**, **Unread**, or **Unsent replies** to filter the board. Click the same button to clear it. Each count uses the current project, search and displayed columns across loaded threads. A thread may count in more than one category. The filter lasts for this session. In windows at least 1,248 px wide, the filters share one row with the search and the other controls. Narrower windows give them a second row. Move announcements use the filtered position.
- Use the chevrons to collapse **To do** and **Settled** individually. Their counts stay visible. **View → Group by project** groups each column alphabetically and keeps your sort within each project. Manual ordering is limited to peers of the same section, priority and project while grouped. Review keeps its sections, with the projects inside them. These choices are remembered on this device.
- Cards use T3’s working timer and show **Awaiting you** for dated requests. **Ran** keeps the elapsed duration of the latest finished, stopped or failed run, including in Settled. Timings require the corresponding T3 timestamps. Durations measure elapsed time including waits. They do not accumulate across runs.
- A thread stopped by a usage limit counts down with **Resets in …** beside T3’s **Limited** status, in compact cards too. The time is the one T3 recorded when that limit stopped the run. Once it is over, the card says **Reset time passed** until the thread moves on. If T3 recorded no time, or only one from before the stop, the card shows none. If T3 is set to resume the run by itself, the line says **Resumes in …** instead, and counts to that moment. The board only reports it. Turn that on or off in T3. Cards in Settled leave the line out.
- **Background** describes a reported task. **Latest update** is the most recent visible assistant message from this run. If neither is available, the usual status and message preview remain. Compact cards hide both activity and message previews. Search matches activity text without the added labels.
- **View** offers compact cards and a focused view of running work and review requests. On narrow windows scroll horizontally between columns. Each column scrolls separately. Scrollbars appear as you scroll or point at the thumb and fade away after scrolling stops.
- Drag a card to move or reorder it, or use its **…** menu. The menu and drag target say **Settle thread** or **Un-settle and move to…** when the move changes T3’s state. A move into **Settled** settles the thread in T3, and a move out of it un-settles the thread and leaves the card where you put it. Both act on that card alone and work exactly as **Settle** and **Un-settle** in T3’s own menu, with the same permissions, notices and **Undo**. The card shows its new place at once and returns if T3 refuses. **Undo** puts it back in the column it came from.
- Every other move, and any new order within a column, only changes positions on this device and sends nothing to T3. No move ever sends a prompt, grants permission, interrupts a run or archives a conversation.
- Running work, approvals, questions, guest requests, offline threads and drafts cannot be settled from the board, nor can threads on a connection that may only look. Active runs and urgent requests stay in their live columns, although a plan, a failed run or a limited thread can go straight to Settled.
- Settled lists the most recently settled first. In **Manual** order a drop there takes the position you choose, and newly settled threads still arrive at the top. Older history loads below the cards you arranged.
- New activity supersedes manual placement. Reading an outcome, settling and un-settling, renaming or changing language keeps your placement. T3 supplies creation time for drafts, so the board tracks subsequent draft edits in the current session without storing their contents. Use **View → Restore automatic placement** to clear custom order and placements. It settles and un-settles nothing. Manual order keeps urgent requests ahead of ordinary review items. New requests appear ahead of already ordered peers. The menu moves cards within their priority group and returns keyboard focus to the card. Reordering a filtered list preserves the order of hidden cards.
- Use **Show more** to expand a long list, Snoozed included, then **Load older threads** in Settled for additional settled history where available. Archived conversations stay in T3’s own views. Subagents grouped under a parent stay with their parent.

## Route map

When one thread starts and directs others, the map shows what each of them waits for. The longest chain of unfinished work, the critical route, is the straight first row.

### Turn on Orchestrator

Choose **Orchestrator** in the prompt box of the thread that will direct the work, before you send a message. Its next message then carries a small **Route plan** chip, about 300 tokens long. The chip asks the agent to keep a list of its work in `.threadwall/` inside its working folder, with what each piece waits for and when it last went over the list. The chip goes with one message only, never with a command that starts with `/` or a message without text, such as an attachment alone. Threadwall sends nothing by itself and only reads that file.

The card of that thread then shows an **Orchestrator** badge. To ask the agent again, turn the option off and on. Turning it off also takes away the badge, so to cancel only the request, choose **Cancel** on the map. If you cancel a queued message that carried the chip, turn the option off and on again, because Threadwall counts the chip as given once the message is queued. The choice is saved on this device. When you move the thread to another computer, the option goes with it and the agent is asked again with your next message.

### Read the map

- **Map** appears beside **Next thread** once there is an orchestrator: a thread with the option on, or one that has started at least two others, which Threadwall remembers on this device. **Columns** brings the board back with its search, filters and scroll position. Your choice is remembered.
- The menu at the top left switches between orchestrators. Unfinished ones come first.
- The line above the map says how many items need you and where to start. Requests come first, then whatever holds up the most work. Choose the name to find its card. Work you have put aside is named last, if something else waits for it.
- Columns go from **Now**, which waits for nothing unfinished, through **Next** to the last step, and their headings stay in view as you scroll. Hover over **Critical route** for what it means. Settled work folds into the count at the left, which opens the list at the foot. Dashed lines are still waiting. Lines past other columns stay faint until you select a card at either end.
- Select a card to light up everything it waits for and holds up. **Esc**, **Show all** or a second click lets go. Double-click a card, press **Enter** on a selected one, or choose **Open thread** for its conversation. The arrow keys move between cards.
- A solid card with a speech bubble is a thread you can open. A hollow, dashed card that says **no thread** is a step of the plan: work that has not started, or a decision. It becomes a solid card once the agent gives it a thread. The line under the orchestrator’s name counts both. When one thread has several pieces of work, it counts items, for example **41 items (30 in 8 threads, 11 steps)**. A card for several from another area uses the same words, for example **Decisions: 2 steps**. The states and **By area** always count items.
- States come from the threads themselves: settled, working, in review or to do. If you move a card between **Review** and **To do** on the board, the map follows and says **Moved to To do** or **Moved to Review**. What depends on that thread still waits until you settle it. Work without a thread of its own, such as a decision of yours, counts as finished once the agent marks it done. Threads share one card only when they are in the same place with the same state, so a request for you never hides behind another state.
- **Started early** marks work that began before something it waits for was finished. **Thread not found** means the plan names a thread that no connected computer has. **Could not be checked** means the computer did not answer, and Threadwall asks again when it reconnects.
- With more than 60 unfinished items and at least two areas in the plan, the map opens **By area**: a row of dots for each area, and the selected one below. Work in review has square dots. Choose **Whole plan** for everything at once. Each orchestrator keeps your choice.

### When the plan is out of date

Threads are always live, but what waits for what comes from the agent’s list. When one thread does several pieces of work, only the list can say that one of them is finished. The map shows when the agent last updated the plan. For a readable plan with unfinished work, it compares that date with the orchestrator’s last known completed turn. A warning appears if that turn ended more than 30 minutes after the update or the plan has no date. Steps shown as waiting, such as your decisions, may then be ready. Choose **Ask for an update** once the orchestrator rests.

### When something is missing

The map says so if the agent has written no plan yet, if its file has gone, as when T3 removes an idle worktree, if the file cannot be read or understood, if parts of it were left out, or if items wait for each other in a circle. Without a plan, it offers **Ask for a plan**. If the plan cannot be understood, items wait in a circle, or two or more unfinished threads are missing from the plan, it offers **Ask for an update**. If the option is off and the plan is missing, gone or cannot be understood, it offers **Turn on Orchestrator** instead, even while the last good plan is shown. Requests for a plan or an update wait until the orchestrator rests. An automatically detected orchestrator with no plan can still offer **Turn on Orchestrator** while it works. Each option adds the **Route plan** chip to your next eligible message. Threadwall never sends it for you. Until you send that message, **Cancel** beside **Open thread** takes the chip back. The badge, the map and the plan stay. A badge that came only with that request goes again. An agent that has no plan and was never asked for one needs the chip, so there you turn **Orchestrator** off instead.

The map needs a connection to the computer that holds the plan. A project filter narrows the columns, not the map. In a window too small for all of it, the page scrolls to the map. In T3 Code without Threadwall, the sent chip reads **Route plan** and looks unavailable, but the agent still receives it.

## Themes

In **Settings → Appearance**, choose **T3 Code** to return to the built-in default theme. This keeps the board enabled.

The board takes your T3 theme as the rest of the app does, in light and dark: colours, fonts, text sizes, corner radius and custom CSS. Each part of the board carries the hooks of the T3 part it stands for, so a rule written for that part also styles the board.

| Board | Styled as T3’s |
| --- | --- |
| Columns and their headings | Settings groups and section headings |
| Cards, with hover, focus and status colours | Sidebar rows |
| Search and rename fields, buttons, menus, hover cards and scrollbars | The same controls elsewhere in T3 |
| Top bar and page background | Conversation header and conversation background |

Three optional themes made for the board are in [themes](../themes), and [INSTALL.md](../INSTALL.md#install-only-the-themes) explains how to add them.

Themes often give columns and cards one surface, so cards mix in a little of the theme’s border colour. T3’s stock look keeps its own light card shadow.

### Hooks for theme authors

| Hook | Matches |
| --- | --- |
| `[data-threadwall-board]` | The app shell while the board fills the window |
| `.kb-root`, `.kb-board` | The whole board page, and the row of columns |
| `.kb-lane`, with `data-lane="todo"`, `running`, `review` or `done` | A column. `done` is Settled |
| `.kb-card`, `.kb-face` | A card, and its painted surface |
| `.kb-card[data-snoozed="true"]` | A slim row under Snoozed |
| `.kb-section` | A heading inside a column: Needs you, New, Seen or Snoozed |
| `.kb-plan` | The New thread button in To do |
| `.kb-map` | The route map, below the top bar and its controls |
| `.kb-map-card`, with `data-state="working"`, `review`, `todo`, `missing` or `unknown` | A card on the map. `data-thread` is `"true"` for a thread and `"false"` for a step without one. `data-critical="true"` is on the critical route |
| `.kb-map-line` | A line on the map. `data-critical` is set on the critical route |
| `.kb-area` | A row of the overview by area |
