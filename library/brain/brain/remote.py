"""Linked B-roll (AURAi "Sort footage" from a Google Drive link, after old AURAi's drive_sync / broll_library fetch):
a clip from a shared Drive folder is indexed from a few frames read straight off Drive and REMEMBERED in the library
(meta drive_id) without being downloaded (the owner 2026-11-09: "link dont download them all ... how we make it remember and
sort it"). It comes to this Mac only when an edit uses it: ensure_local() runs when a Visuals option is built from it."""
import json
import os
import subprocess

DL = "https://drive.usercontent.google.com/download?id={}&export=download&confirm=t"


def _meta(asset):
    m = asset.get("meta")
    return m if isinstance(m, dict) else json.loads(m or "{}")


def ensure_local(asset):
    """the clip's file on this Mac: a linked clip is downloaded the first time (into the path it is remembered at)"""
    p = asset.get("path") or ""
    if p and os.path.isfile(p) and os.path.getsize(p) > 0:
        return p
    did = _meta(asset).get("drive_id")
    if not did:
        return p
    os.makedirs(os.path.dirname(p), exist_ok=True)
    r = subprocess.run(["curl", "-sSL", "--retry", "3", "--max-time", "1800", "-A", "Mozilla/5.0 (Macintosh) AURAi-drive",
                        "-o", p + ".part", "-w", "%{content_type}", DL.format(did)], capture_output=True, text=True)
    if r.returncode or "text/html" in r.stdout:
        if os.path.exists(p + ".part"):
            os.remove(p + ".part")
        raise ValueError(f"{asset.get('id')}: could not get it from Drive (is the folder still shared \"anyone with the link\"?)")
    os.replace(p + ".part", p)
    return p
