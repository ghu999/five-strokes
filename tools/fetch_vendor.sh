#!/bin/sh
# Download the open dictionaries that build_data.py reads.
set -e
cd "$(dirname "$0")/.." && mkdir -p vendor && cd vendor
curl -fsSL -o hsk-complete.json https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json
npm pack cedict-json@1.3.20251213 >/dev/null && tar xzf cedict-json-*.tgz && mv package/cedict.json . && rm -rf package cedict-json-*.tgz
