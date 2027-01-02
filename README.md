# Threadwall

**A wall of threads for your coding agents.** See what’s planned, what’s running, and what needs you in T3 Code. When one thread coordinates several others, switch to the Route map to see what can start now and what’s holding up the rest.

> [!IMPORTANT]
> Threadwall is an **unofficial**, independent project. It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.

![A busy Threadwall board for Orchard Web, API, and CLI. Its four columns show 39 to do, 15 working, 21 in review, and 23 settled.](docs/images/tw2-terminal-dark.png)

This fictional Orchard v2.4 release has **101 threads** across three projects. Three of them are snoozed. [Open the full-size board](docs/images/tw2-terminal-dark.png).

[Project website](https://threadwall.carlosrodriguez.mx/) · [Watch both captioned films](https://threadwall.carlosrodriguez.mx/#films).

<details>
<summary>Watch the board demo</summary>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/tw2-terminal-dark.png">
  <img src="docs/images/tw2-orchard-reveal.gif" alt="Orchard’s four-column coding board. In the demo, a highlighted web build moves from To do through Working and Review into Settled.">
</picture>

</details>

## Install Threadwall 2.0.0

Tested with **T3 Code desktop 0.1.18**. T3 Code can update independently. If its desktop bridge or server becomes incompatible, choose **View → Restore Bundled Frontend**. New T3 interface features arrive with Threadwall updates that include them.

Download the 2.0.0 ZIP for **[macOS](https://github.com/carlosrudriguez/threadwall/releases/download/v2.0.0/Threadwall-2.0.0-macOS.zip)** · **[Windows](https://github.com/carlosrudriguez/threadwall/releases/download/v2.0.0/Threadwall-2.0.0-Windows.zip)** · **[Linux](https://github.com/carlosrudriguez/threadwall/releases/download/v2.0.0/Threadwall-2.0.0-Linux.zip)**.

1. Open T3 Code once. Extract the entire ZIP and open **Install Threadwall**. The launcher is unsigned. [Help opening a blocked installer](INSTALL.md#if-your-computer-blocks-the-installer)
2. Save any unsent work. In T3 Code, choose **View → Use Custom Frontend…**, select the **2.0.0** folder shown by the installer, and choose **Trust and Use**.
3. Find the board on the home screen or choose **Threadwall** in the sidebar. Optional themes are available in **Settings → Appearance**.

The installer checks and copies the finished frontend and three themes offline, keeping earlier versions and existing themes. You need no build tools or administrator access. Approve only a folder you control and trust, since it runs with the desktop app’s permissions.

[Full installation guide](INSTALL.md) · [Board only](INSTALL.md#install-only-the-board) · [Themes only](INSTALL.md#install-only-the-themes) · [Manual installation](INSTALL.md#if-the-installer-does-not-open) · [Update or roll back](INSTALL.md#update) · [Remove](INSTALL.md#remove)

## What it does

- **Follow work across four live columns.** **To do** holds drafts and work planned for later, **Working** covers setup, active runs, and waits, **Review** keeps decisions and outcomes, and **Settled** reflects T3’s own settlements. See counts across the machines visible in T3, show more cards, and load older settlements.
- **See what needs you.** Review groups urgent requests and exceptions under **Needs you**, then unread outcomes and woken reminders under **New**. Fold **Seen** to hide reviewed outcomes and see how many are tucked away. Search and quick filters temporarily open it.
- **Keep going from a conversation.** **Next thread** or **N** cycles through the board’s filtered review queue, urgent first. **Next** and **⌥⌘J / Ctrl+Alt+J** continue the same cycle in a conversation. Next counts the other waiting threads, stays in place at zero, and lets you keep any text you’ve typed as a draft. Clear filters narrowing the count from the conversation header.
- **Find snoozed threads.** Slim rows under To do show when work wakes and how long is left. Fold the list to see its count and next wake, find rows by searching for “snoozed”, or open a row to visit the thread. Choose **Wake** in T3’s menu to bring it back now. Snoozed work has its own count and stays out of quick filters, provider rings, and Next.
- **Start a thread and read its card.** Open T3’s composer from **New thread**, or start from To do in the selected project or where a run last began. Resume drafts and spot unsent replies or woken reminders. Cards follow T3’s sidebar row settings, including badges and links, and add excerpts, reported progress, and run or wait times. Hover or tab to see T3’s thread details where space allows.
- **Find and arrange work.** Search visible card details and older settled titles, narrow by project, or use counted filters for approvals, questions, failures, unread results, and unsent replies. Sort by recency or title, order manually, group by project, fold the outer columns, or show just Working and Review. **Compact cards** keep statuses and times visible.
- **Move cards and use T3’s menus.** Drag or use **…** to move or reorder a card. Where permitted, moving into or out of Settled settles or un-settles that thread in T3, with **Undo** where available. Other moves change board placement on this device. Right-click for T3’s own actions, including rename, snooze, and mark unread. **F2** edits a title directly on the card.
- **Check provider allowances and limits.** Rings show the lowest applicable allowance for each provider instance and machine in the chosen project. Hover, focus, or tap for reported balances and reset times. Limited cards show **Resets in**, **Resumes in**, or **Reset time passed** when T3 supplies the timing.
- **Open the full conversation and return to your place.** Use **Back to Threadwall**, the sidebar entry, or **Esc** when T3 isn’t using it. Search, filters, scroll position, and loaded history stay in place. **/** focuses search and arrow keys move through cards. Columns scroll independently and respect reduced motion.
- **Choose your board and theme.** **Settings → Threadwall** has the main switch and four parts you can turn off individually. They are Review sections, Snoozed threads, Provider usage, and Route map. **⌥⌘K / Ctrl+Alt+K**, the command palette, and **Exit Threadwall** also let you switch back to T3. The board and map follow T3’s light and dark themes, including your fonts and custom CSS. Theme hooks cover review headings, snoozed rows, map cards, dependencies, and areas.

## Route map

![Orchard v2.4 Route map with 64 linked threads and two standalone steps. The highlighted route runs through keyboard focus, dialog tests, the dashboard build, and the release tag.](docs/images/tw2-route-map.png)

The release plan connects **64 threads and two steps** across seven workstreams. It shows what can start, what is waiting, and six unfinished items on the critical route. [Open the full-size map](docs/images/tw2-route-map.png).

- **Set up an orchestrator.** Choose one model and turn on **Orchestrator** in a draft or conversation. A badge follows the marked thread, and the next eligible message you send carries a visible **Route plan** chip asking the agent to keep a plan file. Slash commands, attachment-only messages, multi-model sends, and approval feedback leave the chip for a later message. Threadwall reads the plan through T3.
- **Switch views and plans.** **Map** appears for a marked thread or one Threadwall has seen start at least two others. Switch orchestrators from the menu, see progress across threads and steps, or open the coordinating conversation. The device remembers your map choices. **Columns** brings back your board and scroll position. **Next thread** still follows the board’s filters, which you can see and clear from the Map toolbar.
- **Find where to start.** The map flags requests, early starts, and unfinished prerequisites. It names what needs you first, then what holds up the most work. **Now**, **Next**, and later columns show the order of work. The **critical route** highlights the longest unfinished chain and indicates ties.
- **Explore dependencies.** Select a card to highlight what it needs and what it holds up. Use arrows to move between cards. **Enter** selects, then opens a single linked thread. Double-click or **Open thread** also opens it. **Esc** or **Show all** clears the selection. Similar items can stack, and separate lists keep settled work and items without remaining dependencies easy to find.
- **Read threads, decisions, and steps together.** Solid cards link to live threads, including ones on connected machines. Hollow cards show steps with no thread. The agent’s plan can record completed decisions and progress on work that shares a thread. Moves between Review and To do carry over from the board. Dependent work still waits for the thread to settle.
- **See the whole plan or one area.** **By area** shows each area’s progress and work by step, with square dots for items in review. Select an area for its work, direct prerequisites, and the critical route. Plans with more than 60 unfinished items and at least two areas open here by default. **Whole plan** shows everything together.
- **Keep the plan current.** While visible, Map rereads the file as the orchestrator changes. Notices explain undated or potentially stale plans, missing or unreadable files, unchecked threads, and dependency loops. The last valid plan stays visible if a later read fails. Where available, **Ask for a plan** or **Ask for an update** queues a chip for your next message, and **Cancel** takes back an optional request. When T3 moves an orchestrator to another computer, the mark follows and the agent is asked to write a plan there.

The [guide](docs/guide.md) is the full control reference, with shortcuts and [theme hooks](docs/guide.md#hooks-for-theme-authors). The [feature list](docs/features.md) is the exhaustive inventory with release status for each entry.

## Check provider limits

<details>
<summary>See the two usage popovers</summary>

| Codex · 82% left | Claude · 23% left |
| --- | --- |
| ![Codex has 82% of the session and 91% of the weekly allowance left.](docs/images/tw2-codex.png) | ![Claude has 23% of the session and 57% of the weekly allowance left.](docs/images/tw2-claude.png) |

Rings stay visible between runs and follow the project selection, even when a search or quick filter hides the cards. They turn amber at 25% and red at 10%. Dashed red means 0%, and dotted means a current reading is unavailable.

</details>

## Optional themes

Use the built-in **T3 Code** theme, or choose from three optional themes that work throughout the app, with or without the board.

<details>
<summary>See the built-in look and six theme previews</summary>

![Threadwall in the built-in T3 Code theme, dark mode.](docs/images/tw2-stock-dark.png)

| Theme | Dark | Light |
| --- | --- | --- |
| **Threadwall Spaceship** | ![Threadwall Spaceship in dark mode.](docs/images/tw2-spaceship-dark.png) | ![Threadwall Spaceship in light mode.](docs/images/tw2-spaceship-light.png) |
| **Threadwall Terminal** | ![Threadwall Terminal in dark mode.](docs/images/tw2-terminal-dark.png) | ![Threadwall Terminal in light mode.](docs/images/tw2-terminal-light.png) |
| **Threadwall Earth** | ![Threadwall Earth in dark mode.](docs/images/tw2-earth-dark.png) | ![Threadwall Earth in light mode.](docs/images/tw2-earth-light.png) |

</details>

## Privacy

Threadwall uses T3’s existing connection. It adds no server, account, analytics, or outside service. Device preferences hold display choices, thread and project identifiers, card positions, and orchestrator marks. They exclude message text, titles, and searches.

T3 handles replies, approvals, and runs. Threadwall reads the agent’s plan file and can attach instructions to a message you send. It never sends a message by itself. The board’s own controls are in English.

## For contributors

See the [source](https://github.com/carlosrudriguez/threadwall/tree/main/src), [theme palettes](https://github.com/carlosrudriguez/threadwall/tree/main/themes/source), and [development guide](https://github.com/carlosrudriguez/threadwall/blob/main/CONTRIBUTING.md).

## Licence

Threadwall is available under the [MIT License](https://github.com/carlosrudriguez/threadwall/blob/main/LICENSE). It builds on the source code of [T3 Code](https://github.com/pingdotgg/t3code), also under the MIT License. See the [third-party notice](https://github.com/carlosrudriguez/threadwall/blob/main/THIRD-PARTY-NOTICE.txt). T3 Tools’ names, logos, and other branding are governed by its [trademark policy](https://github.com/pingdotgg/t3code/blob/v0.1.18/TRADEMARK.md).
