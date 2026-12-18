#!/bin/zsh
# The graphics alone, for the editable exports.   graphics_layer.sh <project_dir> "<out.mov>"   (ProRes 4444 with transparency; about 1 minute per 10 s of reel)
# Same composition with the camera left out (GRAPHICS_LAYER=1, reel_engine.py): captions, the hook, overlays, split and full-screen animations. No zoom on the face windows,
# because the camera underneath it on the timeline has none, and the creator's cut-out stays so that graphics behind the head still sit behind it.
set -e; P=$1; O=$2; cd "$P"
GRAPHICS_LAYER=1 python3 build.py
npx --yes hyperframes@0.8.140 render -o "$O" --format mov --workers 1 --fps 24000/1001 --quality looks --skill general-video 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "rendered in|MB ·|GB ·|rror" | tail -3
python3 build.py >/dev/null      # back to the normal page
echo "graphics layer: $O"
