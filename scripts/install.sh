#!/bin/sh
# /**
#  * Copies the ready frontend and optional themes for one macOS or Linux user.
#  * Uses the system shell and file utilities. T3 Code handles trust and theme selection.
#  */
set -eu
umask 077
PATH=/usr/bin:/bin:/usr/sbin:/sbin
export PATH
version='@VERSION@'
platform='@PLATFORM@'
data=${T3CODE_HOME:-"$HOME/.t3"}/userdata
if [ "$platform" = macOS ]; then
    base="$HOME/Library/Application Support/Threadwall"
else
    base="${XDG_DATA_HOME:-"$HOME/.local/share"}/Threadwall"
fi
target="$base/$version"
themes="$data/themes"

# A file manager on Linux may run the installer without a terminal.
show_result() {
    printf '%s\n' "$1"
    if [ "$platform" = Linux ] && [ ! -t 1 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
        if command -v zenity >/dev/null; then
            zenity --info --no-markup --title=Threadwall --text="$1" || :
        elif command -v kdialog >/dev/null; then
            kdialog --title Threadwall --msgbox "$1" || :
        elif command -v notify-send >/dev/null; then
            notify-send Threadwall "$1" || :
        fi
    fi
}

fail() { show_result "$1" >&2; exit 1; }
stage=
temporary=
cleanup() {
    if [ -n "$temporary" ]; then rm -f "$temporary"; fi
    if [ -n "$stage" ]; then rm -rf "$stage"; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

cd -P "$(dirname "$0")/Files" || fail "Extract the whole ZIP first."
[ -d "$data" ] || fail "Open T3 Code once, then run Install Threadwall again."
[ -f Frontend/index.html ] && [ -f SHA256SUMS ] || fail "Extract the whole ZIP first."
[ ! -L "$base" ] && [ ! -L "$target" ] && [ ! -L "$themes" ] || fail "A destination is a symbolic link. Use the manual instructions."
[ -z "$(find Frontend Themes ! -type d ! -type f -print -quit)" ] || fail "Unexpected link in the download. Extract the ZIP again."
count=$(find Frontend Themes -type f ! -name .DS_Store -print | wc -l)
[ "$count" -eq "$(wc -l < SHA256SUMS)" ] || fail "Incomplete download. Extract a fresh ZIP."
if [ "$platform" = macOS ]; then
    shasum -a 256 --status -c SHA256SUMS || fail "Incomplete download. Extract a fresh ZIP."
else
    sha256sum --status -c SHA256SUMS || fail "Incomplete download. Extract a fresh ZIP."
fi

# A trusted folder is never overwritten. Publish a new one only once the copy is complete.
if [ -e "$target" ]; then
    diff -qr -x .DS_Store Frontend "$target" >/dev/null ||
        fail "A different frontend is already in $target. See the update instructions."
else
    mkdir -p "$base" || fail "Cannot create $base."
    stage=$(mktemp -d "$base/.install.XXXXXXXX") || fail "Cannot prepare $base."
    cp -R Frontend "$stage/$version" || fail "Could not copy the frontend. Check free space."
    mv -n "$stage/$version" "$base/" || fail "Could not finish the frontend copy."
    [ ! -d "$stage/$version" ] || fail "Another installer is already using $target."
fi

mkdir -p "$themes" || fail "The frontend is in $target. Import the themes manually."
kept=
for name in threadwall-spaceship.json threadwall-terminal.json threadwall-earth.json; do
    file="$themes/$name"
    if [ -e "$file" ] || [ -L "$file" ]; then
        if [ -L "$file" ] || [ ! -f "$file" ] || ! cmp -s "Themes/$name" "$file"; then
            kept="Existing theme files were kept."
        fi
        continue
    fi
    temporary=$(mktemp "$themes/.threadwall.XXXXXXXX") || fail "Could not prepare $name."
    cp "Themes/$name" "$temporary" && mv -n "$temporary" "$file" || fail "Could not install $name."
    if [ -f "$temporary" ]; then rm -f "$temporary"; fi
    temporary=
done

show_result "Threadwall $version is ready.

In T3 Code, choose View > Use Custom Frontend…
$target
Choose Trust and Use.

Optional themes are in Settings > Appearance.${kept:+ $kept}"
