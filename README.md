# Threadwall

**A wall of threads for your coding agents.** Threadwall turns the home screen of the T3 Code desktop app into a board, so you can see at a glance what is planned, what is running and what is waiting for you.

> [!IMPORTANT]
> Threadwall is an **unofficial**, independent project. It is not affiliated with, endorsed by or maintained by T3 Tools, Inc. “T3 Code” is their name, used here only to say what Threadwall works with.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/terminal-dark.png">
  <img alt="A thread moves from To do through Working to Review. The user drags it into Settled, then checks Claude’s remaining allowance." src="docs/images/threadwall.gif">
</picture>

This demo uses the optional Threadwall Terminal theme, fictional threads, and example limits. [Watch both captioned films](https://threadwall.carlosrodriguez.mx/#films).

## Install Threadwall 1.1.1

Tested with **T3 Code desktop 0.1.18**. You can update T3 Code and keep using Threadwall as long as the two remain compatible. [How updates work](INSTALL.md#update)

Download your ZIP for **[macOS](https://github.com/carlosrudriguez/threadwall/releases/download/v1.1.1/Threadwall-1.1.1-macOS.zip)** · **[Windows](https://github.com/carlosrudriguez/threadwall/releases/download/v1.1.1/Threadwall-1.1.1-Windows.zip)** · **[Linux](https://github.com/carlosrudriguez/threadwall/releases/download/v1.1.1/Threadwall-1.1.1-Linux.zip)**.

1. Extract the ZIP and double-click **Install Threadwall**. The installer is not signed, so your computer may block it the first time. [See how to open it](INSTALL.md#if-your-computer-blocks-the-installer).
2. In T3 Code, choose **View → Use Custom Frontend…**, select the folder shown and choose **Trust and Use**.
3. Optional themes appear in **Settings → Appearance**.

The ZIP includes the finished board and all three themes. Installation works offline. You need no build tools or administrator access. Only trust a frontend you control, since it runs with the desktop app’s permissions.

[Board only](INSTALL.md#install-only-the-board) · [Themes only](INSTALL.md#install-only-the-themes) · [Manual installation](INSTALL.md#if-the-installer-does-not-open) · [Remove](INSTALL.md#remove)

## What it does

- **Four live columns.** Threads move by themselves from **To do** to **Working** to **Review** as your agents run. **Settled** holds the ones you have finished with.
- **Requests first.** Approvals, questions and failures rise to the top of Review. Press **N** to go through them one by one.
- **Provider usage.** Check how much of each provider’s allowance is left without leaving the board.
- **A map of the whole plan.** Turn on **Orchestrator** in the prompt box of a thread that directs others. **Map** then shows what each of them waits for, what can start now and the critical route. [How it works](docs/guide.md#route-map)
- **Start work from the board.** To do offers a new thread in the project you last worked in, or in any other.
- **Drag, sort and group.** Put threads aside for later, reorder them, group them by project, or filter to what is unread. Dragging a card into Settled settles the thread in the app.
- **The real conversation, one click away.** A card opens the app’s own conversation, and **Esc** brings you back to the same place on the board.
- **Your theme.** The board follows your colours, fonts and custom CSS, in light and dark.
- **Easy to leave.** **⌥⌘K** on macOS, or **Ctrl+Alt+K** elsewhere, switches between Threadwall and the stock app.

The [guide](docs/guide.md) covers every control in detail, including how the board and columns scroll independently. The [feature list](docs/features.md) has everything in short, and says what is not in a release yet.

## Check provider limits

Each provider with a thread in **To do**, **Working**, or **Review** gets a ring beside **New thread**. The rings follow your project selection and stay visible between runs, even when a search or quick filter hides the cards.

| Codex · 82% left | Claude · 23% left |
| --- | --- |
| ![Codex has 82% of the session and 91% of the weekly allowance left](docs/images/codex.webp) | ![Claude has 23% of the session and 57% of the weekly allowance left](docs/images/claude.webp) |

Hover over a ring, focus it with **Tab**, or tap it to see the limits and reset times your provider reports. The ring shows the lowest remaining allowance. It turns amber at **25%** and red at **10%**. A dotted ring means a current reading is unavailable.

## Start a thread

| Start a thread from To do | Without a custom theme |
| --- | --- |
| <img alt="The empty To do column with a New thread button and its project menu" src="docs/images/new-thread.png" width="357"> | <img alt="The board in the app’s stock look" src="docs/images/stock-dark.png"> |

## Optional themes

Three themes give the board and the whole app the look of these screenshots. Threadwall works without them, and they work without Threadwall.

| | Dark | Light |
| --- | --- | --- |
| **Threadwall Spaceship** | <img alt="Threadwall Spaceship, dark" src="docs/images/spaceship-dark.png"> | <img alt="Threadwall Spaceship, light" src="docs/images/spaceship-light.png"> |
| **Threadwall Terminal** | <img alt="Threadwall Terminal, dark" src="docs/images/terminal-dark.png"> | <img alt="Threadwall Terminal, light" src="docs/images/terminal-light.png"> |
| **Threadwall Earth** | <img alt="Threadwall Earth, dark" src="docs/images/earth-dark.png"> | <img alt="Threadwall Earth, light" src="docs/images/earth-light.png"> |

## Privacy

Threadwall uses the app’s existing connection. It adds no server, account, analytics or outside service. Three preferences, `threadwall.enabled.v1`, `threadwall.view.v1` and `threadwall.orchestrators.v1`, stay on your device. They hold whether the board is on, your display choices, thread and project identifiers with their positions, and which threads have **Orchestrator** on or have started several others. They never contain message text, titles or searches.

Moving a card only changes your board, with one exception: moving it into or out of **Settled** settles or un-settles the thread in the app. The board never sends a prompt, grants a permission or stops a run. With **Orchestrator** on, your own next message carries a visible note that asks the agent to keep a plan file in its working folder.

The board’s own controls are in English.

## For contributors

The [source](src), [theme palettes](themes/source) and [development guide](CONTRIBUTING.md) are for people making changes. The [release downloads](https://github.com/carlosrudriguez/threadwall/releases/latest) contain the finished files.

## Licence

Threadwall is available under the [MIT License](LICENSE). It builds on the source code of [T3 Code](https://github.com/pingdotgg/t3code), also under the MIT License. See the [third-party notice](THIRD-PARTY-NOTICE.txt). Neither licence covers T3 Tools’ names, logos or other branding, which their [trademark policy](https://github.com/pingdotgg/t3code/blob/v0.1.18/TRADEMARK.md) governs. If you share a finished build, that policy applies to you.
