#!/bin/sh
# Renders assets/brand/icon.svg (the one source) into the app icon and the light and dark splash images.
# Uses QuickLook (WebKit) to rasterize, so it runs on any Mac with no extra tools; ImageMagick flattens the alpha,
# which the App Store refuses in an icon.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
render() { # <svg> <out.png> <background>
  qlmanage -t -s 1024 -o "$tmp" "$1" >/dev/null
  magick "$tmp/$(basename "$1").png" -background "$3" -alpha remove -alpha off "$2"
}
render assets/brand/icon.svg assets/images/icon.png "#1B29E0"
# The splash keeps the app's paper and night backgrounds, so there the glyph carries the blue.
sed -e 's/#1B29E0/#FBF8F1/' -e 's/#FCFBF7/#1B29E0/' assets/brand/icon.svg > "$tmp/splash-icon.svg"
render "$tmp/splash-icon.svg" assets/images/splash-icon.png "#FBF8F1"
sed -e 's/#1B29E0/#000000/' -e 's/#FCFBF7/#C4CEFF/' assets/brand/icon.svg > "$tmp/splash-icon-dark.svg"
render "$tmp/splash-icon-dark.svg" assets/images/splash-icon-dark.png "#000000"
# Android adaptive icon. Launchers show only the middle 72 of its 108 dp and mask that, so the glyph drops to the
# scale that matches the iOS icon and sits well inside the safe circle. It's drawn black on white, then that becomes
# the alpha of an off-white foreground and a white monochrome layer (themed icons); the background is plain blue.
sed -e 's/fill="#1B29E0"/fill="#FFFFFF"/' -e 's/fill="#FCFBF7"/fill="#000000"/' -e 's/scale(1.12)/scale(0.75)/' assets/brand/icon.svg > "$tmp/android-glyph.svg"
qlmanage -t -s 1024 -o "$tmp" "$tmp/android-glyph.svg" >/dev/null
glyph() { magick "$tmp/android-glyph.svg.png" -colorspace gray -negate -alpha copy -fill "$1" -colorize 100 "$2"; }
glyph "#FCFBF7" assets/images/android-icon-foreground.png
glyph "#FFFFFF" assets/images/android-icon-monochrome.png
magick -size 1024x1024 xc:"#1B29E0" assets/images/android-icon-background.png
echo "rendered icon.png, splash-icon.png, splash-icon-dark.png, android-icon-{foreground,monochrome,background}.png"
