#!/usr/bin/env python3
"""motion_check.py <hyperframes_project> <from-to[:frames]> [<from-to[:frames]> ...]
Before the FULL render: snapshot several frames across every moment that moves (a ring turning, a counter, a swap, a panel
flying in) and look at the contact sheet. Catches what a single still can't (text spinning upside down, a card arriving
behind something, a counter overshooting) in seconds instead of a full render.
  motion_check.py ~/videos/my-reel 24.6-26.7:6 0-3.3:4 31.1-35.5    (default 5 frames per moment)
Prints the contact sheet path: open it and read every tile."""
import os, subprocess, sys
D = os.path.abspath(sys.argv[1]); times = []
for spec in sys.argv[2:]:
    rng, _, n = spec.partition(":"); a, b = map(float, rng.split("-")); n = int(n or 5)
    times += [round(a + (b - a) * i / max(1, n - 1), 2) for i in range(n)]
times = sorted(set(times))
r = subprocess.run(["npx", "--yes", "hyperframes@0.8.140", "snapshot", ".", "--at", ",".join(map(str, times)), "--no-end", "--describe", "false"],
                   cwd=D, capture_output=True, text=True)
sheet = os.path.join(D, "snapshots", "contact-sheet.jpg")
print(sheet if os.path.exists(sheet) else (r.stderr or r.stdout)[-800:])
print(f"{len(times)} frames: {times}")
