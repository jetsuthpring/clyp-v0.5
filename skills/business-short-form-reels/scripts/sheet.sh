#!/bin/zsh
# Contact sheet of a rendered reel at given times (use ±0.04s around EVERY mode cut + a few mid-scene).
#   sheet.sh "<reel.mp4>" <out.jpg> t1 t2 ...
set -e; R=$1; O=$2; shift 2; T=$(dirname "$O")/.sheet_tmp; mkdir -p "$T"; rm -f "$T"/q_*.jpg(N); i=0
SC=216:384; [ "$(ffprobe -v error -select_streams v:0 -show_entries stream=width -of csv=p=0 "$R")" = 1920 ] && SC=384:216      # a 16:9 reel (horizontal footage)
for t in "$@"; do i=$((i+1)); ffmpeg -v error -y -ss $t -i "$R" -frames:v 1 -vf scale=$SC "$T/q_$(printf %03d $i).jpg"; done
ffmpeg -v error -y -pattern_type glob -i "$T/q_*.jpg" -vf "tile=10x$(( (i+9)/10 )):padding=4:color=gray" "$O" && echo "$O"
