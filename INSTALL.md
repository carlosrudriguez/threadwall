# Install Threadwall

Threadwall 2.0.0 is an unofficial frontend for T3 Code desktop. It is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

Tested with **T3 Code desktop 0.1.18**. Threadwall does not require an exact version match. [How updates work](#update)

## Install everything

1. Open T3 Code once. Download the ZIP for [macOS](https://github.com/carlosrudriguez/threadwall/releases/download/v2.0.0/Threadwall-2.0.0-macOS.zip), [Windows](https://github.com/carlosrudriguez/threadwall/releases/download/v2.0.0/Threadwall-2.0.0-Windows.zip) or [Linux](https://github.com/carlosrudriguez/threadwall/releases/download/v2.0.0/Threadwall-2.0.0-Linux.zip). Skip GitHub’s **Source code** archives.
2. Extract the entire ZIP. On Windows choose **Extract All** first. Double-click **Install Threadwall** in the extracted folder. If Linux asks, choose **Run** or **Run in Terminal**. If you see a security warning or the file opens as text, [follow the steps for your system](#if-your-computer-blocks-the-installer).
3. When the installer says **Threadwall 2.0.0 is ready**, save any unsent work. In T3 Code choose **View → Use Custom Frontend…**. On Windows and Linux, press **Alt** if the menu is hidden.
4. Paste the full folder path shown by the installer or choose **Browse…** and select that folder. Choose **Trust and Use**. The window reloads. Look for **To do**, **Working**, **Review** and **Settled**. If you previously switched the board off, select **Threadwall** in the sidebar.
5. Optionally, open **Settings → Appearance** and pick **Threadwall Spaceship**, **Threadwall Terminal** or **Threadwall Earth**. Your existing theme stays selected until you choose another.

The installer only checks and copies files. A terminal window may appear, but you do not need to type commands. It works offline without developer tools or administrator access. Once the installed copy is active, you can delete the ZIP and its extracted folder.

> [!IMPORTANT]
> A custom frontend can read your conversations and run commands. Approve only a folder you control and trust. The installer leaves this [desktop approval](https://t3.codes/docs/custom-frontends) to you.

## If your computer blocks the installer

The Threadwall installers are not signed, so your computer cannot verify who made them. Continue only if you downloaded the ZIP from [this project’s releases](https://github.com/carlosrudriguez/threadwall/releases). You do not need to switch off any protection.

### macOS

macOS says that Apple could not verify **Install Threadwall.command**.

1. Close the warning. Do not move the file to the Trash.
2. Open **System Settings → Privacy & Security** and scroll down to **Security**.
3. Beside the message about **Install Threadwall.command**, choose **Open Anyway**. The button stays for about an hour after you try to open the installer. If it is missing, double-click the installer again.
4. Enter your login password if asked, then choose **Open** if the warning appears again.

These are [Apple’s steps](https://support.apple.com/en-us/102445) for software it cannot verify.

### Windows

- If you see **Windows protected your PC**, choose **More info**, then **Run anyway**.
- If Windows shows **Open File - Security Warning**, choose **Run**.
- If **Smart App Control** blocks the installer, there is [no way to allow a single file](https://support.microsoft.com/en-us/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003). Keep it on and use the manual steps below.
- On a work or school computer, your organisation may remove the option to continue. Ask your IT team before installing.

### Linux

Linux does not usually show a security warning, but your file manager may open the script as text or do nothing.

1. Right-click **Install Threadwall.sh** and choose **Run as a Program**, if offered.
2. Otherwise, open its **Properties**, allow it to run as a program (the label varies, for example **Executable as Program**) and try again.

## Install only the board

Extract any of the three ZIPs. Copy the **Frontend** folder inside **Files** to a permanent location you control, such as a folder called **Threadwall** inside your home folder. In step 4 choose the copy containing **index.html**. Keep that folder in place.

## Install only the themes

In **Settings → Appearance → Add theme → Choose files**, select one or all of the JSON files in **Files → Themes**. Select a theme to use it. You can also download individual JSON files from [themes](https://github.com/carlosrudriguez/threadwall/tree/v2.0.0/themes) using GitHub’s **Download raw file** button.

## If the installer does not open

If you would rather not run an unsigned installer, your computer offers no way to run it, or you do not see a completion message, use the two manual options above. They use the same finished files and do not run the installer.

If you see **Incomplete download**, extract a fresh ZIP. If you already have a different frontend in the target folder, the installer leaves it in place. Use the board-only steps and choose another folder. Existing theme files are also kept.

## Installed locations

| System | Folder to choose in T3 Code |
| --- | --- |
| macOS | `~/Library/Application Support/Threadwall/2.0.0` |
| Windows | `%LOCALAPPDATA%\Threadwall\2.0.0` |
| Linux | `~/.local/share/Threadwall/2.0.0` or `$XDG_DATA_HOME/Threadwall/2.0.0` |

The installer prints your full path. On macOS, **⌘⇧G** in the folder picker opens **Go to Folder**. On Windows, paste the path in the address bar. On Linux, **Ctrl+H** shows hidden folders.

The three theme files go into `.t3/userdata/themes` in your home folder. If you set `T3CODE_HOME`, the installer uses its `userdata/themes` folder instead. For a remote server or a custom data location, use the built-in theme importer.

## Update

**Updating T3 Code.** You can update the desktop app and keep using Threadwall. The app supplies the desktop bridge and local server. If either changes in a way that breaks Threadwall, choose **View → Restore Bundled Frontend** until a compatible release is available. The menu works even if the page is blank.

**Updating Threadwall.** Threadwall includes its own copy of the interface, so new T3 Code interface features arrive with Threadwall updates. Run the new installer, save any unsent work, then choose **View → Use Custom Frontend…** and select the **2.0.0** folder. Choose **Trust and Use**.

The installer keeps your previous version and existing themes. To roll back, select the previous folder again. Remove an older folder only after switching away from it. Before replacing a theme, save a copy of any edits.

## Remove

1. Save your work and choose **View → Restore Bundled Frontend**. The menu works even if the page is blank.
2. Once the original frontend loads, delete only the folder you chose for Threadwall.
3. Choose another theme. For a file installation, remove only `threadwall-spaceship.json`, `threadwall-terminal.json` and `threadwall-earth.json` from the themes folder. For manually imported themes, use **Remove** in **Settings → Appearance**.

Your threads, projects and other themes stay in T3 Code.
