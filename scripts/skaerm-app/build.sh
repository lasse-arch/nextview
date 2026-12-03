#!/bin/sh
# Builds the window screen's app for Samsung's URL Launcher: public/skaerm/app/skaerm.wgt + sssp_config.xml (its size
# must match the .wgt to the byte). On the screen: URL Launcher -> https://nextview360.dk/skaerm/app
set -e
cd "$(dirname "$0")"
out=../../public/skaerm/app
rm -f "$out/skaerm.wgt"
zip -q -X "$out/skaerm.wgt" config.xml index.html icon.png
size=$(wc -c < "$out/skaerm.wgt" | tr -d ' ')
printf '<?xml version="1.0" encoding="UTF-8"?>\n<widget>\n  <ver>1.0.2</ver>\n  <size>%s</size>\n  <widgetname>skaerm</widgetname>\n  <webtype>tizen</webtype>\n</widget>\n' "$size" > "$out/sssp_config.xml"
echo "skaerm.wgt: $size bytes"
