# Install Threadwall

Threadwall 1.1.0 is a finished frontend for **T3 Code desktop 0.1.18**. Check **About T3 Code** before you start. Threadwall is unofficial and is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

## Install everything

1. Open T3 Code once. Download the ZIP for [macOS](https://github.com/carlosrudriguez/threadwall/releases/download/v1.1.0/Threadwall-1.1.0-macOS.zip), [Windows](https://github.com/carlosrudriguez/threadwall/releases/download/v1.1.0/Threadwall-1.1.0-Windows.zip) or [Linux](https://github.com/carlosrudriguez/threadwall/releases/download/v1.1.0/Threadwall-1.1.0-Linux.zip). Skip GitHub’s **Source code** archives.
2. Extract the entire ZIP. On Windows choose **Extract All** first. Double-click **Install Threadwall** in the extracted folder. If Linux asks, choose **Run** or **Run in Terminal**.
3. When the installer says **Threadwall 1.1.0 is ready**, save any unsent work. In T3 Code choose **View → Use Custom Frontend…**. On Windows and Linux, press **Alt** if the menu is hidden.
4. Paste the full folder path shown by the installer or choose **Browse…** and select that folder. Choose **Trust and Use**. The window reloads. Look for **To do**, **Working**, **Review** and **Settled**. If you previously switched the board off, select **Threadwall** in the sidebar.
5. Optionally, open **Settings → Appearance** and pick **Threadwall Spaceship**, **Threadwall Terminal** or **Threadwall Earth**. Your existing theme stays selected until you choose another.

The installer only checks and copies files. A terminal window may appear, but you do not need to type commands. It works offline without developer tools or administrator access. Once the installed copy is active, you can delete the ZIP and its extracted folder.

> [!IMPORTANT]
> A custom frontend can read your conversations and run commands. Approve only a folder you control and trust. The installer leaves this [desktop approval](https://t3.codes/docs/custom-frontends) to you.

## Install only the board

Extract any of the three ZIPs. Copy the **Frontend** folder inside **Files** to a permanent location you control, such as a folder called **Threadwall** inside your home folder. In step 4 choose the copy containing **index.html**. Keep that folder in place.

## Install only the themes

In **Settings → Appearance → Add theme → Choose files**, select one or all of the JSON files in **Files → Themes**. Select a theme to use it. You can also download individual JSON files from [themes](https://github.com/carlosrudriguez/threadwall/tree/v1.1.0/themes) using GitHub’s **Download raw file** button.

## If the installer does not open

The launchers are unsigned. If the operating system blocks a launcher, Linux opens it as text or the file manager does not show a completion message, use the two manual options above. They use the same finished files. You can leave the computer’s security settings unchanged.

If you see **Incomplete download**, extract a fresh ZIP. If you already have a different frontend in the target folder, the installer leaves it in place. Use the board-only steps and choose another folder. Existing theme files are also kept.

## Installed locations

| System | Folder to choose in T3 Code |
| --- | --- |
| macOS | `~/Library/Application Support/Threadwall/1.1.0` |
| Windows | `%LOCALAPPDATA%\Threadwall\1.1.0` |
| Linux | `~/.local/share/Threadwall/1.1.0` or `$XDG_DATA_HOME/Threadwall/1.1.0` |

The installer prints your full path. On macOS, **⌘⇧G** in the folder picker opens **Go to Folder**. On Windows, paste the path in the address bar. On Linux, **Ctrl+H** shows hidden folders.

The three theme files go into `.t3/userdata/themes` in your home folder. If you set `T3CODE_HOME`, the installer uses its `userdata/themes` folder instead. For a remote server or a custom data location, use the built-in theme importer.

## Update

To upgrade from Threadwall 1.0.0 on the same desktop version, run the new installer and use **View → Use Custom Frontend…** to select the **1.1.0** folder. The installer keeps your previous version. To roll back, select its folder again.

Use a Threadwall release that matches your desktop version. Choose **View → Restore Bundled Frontend** before updating the host app. Run the new installer and approve its version folder. Remove an older folder only after switching away from it. To replace an existing theme, save a copy of any edits first.

## Remove

1. Save your work and choose **View → Restore Bundled Frontend**. The menu works even if the page is blank.
2. Once the original frontend loads, delete only the folder you chose for Threadwall.
3. Choose another theme. For a file installation, remove only `threadwall-spaceship.json`, `threadwall-terminal.json` and `threadwall-earth.json` from the themes folder. For manually imported themes, use **Remove** in **Settings → Appearance**.

Your threads, projects and other themes stay in T3 Code.
