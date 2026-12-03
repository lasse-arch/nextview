#!/bin/sh
# Builds the window screen's app for Samsung's URL Launcher: public/skaerm/app/skaerm.wgt + sssp_config.xml (its size
# must match the .wgt to the byte). On the screen: URL Launcher -> https://nextview360.dk/skaerm/app
#
# Signing: the screen only runs signed packages. Pass a keys dir (never committed) holding author.key/author.pem
# (an author certificate issued by the Tizen Developers CA), devca.pem, and dist.key/dist.pem/distca.pem (the
# "Tizen Studio Public Signer" from Tizen's certificate-generator package): ./build.sh <keys dir>
set -e
cd "$(dirname "$0")"
here=$(pwd)
out=../../public/skaerm/app
stage=$(mktemp -d)
cp config.xml index.html icon.png "$stage"
if [ -n "$1" ]; then python3 -I "$here/sign.py" "$stage" "$1"; fi
rm -f "$out/skaerm.wgt"
(cd "$stage" && zip -q -X "$here/$out/skaerm.wgt" *)
rm -rf "$stage"
ver=$(sed -n "s/^<widget .* version=\"\([0-9.]*\)\".*/\1/p" config.xml)
size=$(wc -c < "$out/skaerm.wgt" | tr -d ' ')
printf '<?xml version="1.0" encoding="UTF-8"?>\n<widget>\n  <ver>%s</ver>\n  <size>%s</size>\n  <widgetname>skaerm</widgetname>\n  <webtype>tizen</webtype>\n</widget>\n' "$ver" "$size" > "$out/sssp_config.xml"
echo "skaerm.wgt $ver: $size bytes"
