#!/usr/bin/env python3
"""kit_sound.py: which music and sound-effects folders a video uses. One rule, shared by the brief's SOUND line, add_music.py and add_sfx.py.
  Their main brand (no kit, `default`, or a kit deleted since): Settings (config music_dir, sfx_dir), else creator setup's (profile).
  Any other kit: the kit's own folders and nothing else, over Settings and creator setup. A kit with none has none: the main folders are the creator's own,
  often licensed to them alone, so a client's video never takes from them unasked. A song the creator picks on The look is their choice and always plays.
  Neither set (a fresh install, Clip Finder's editor with its own private home): the package's own library/music and library/sfx,
  so every template has music by default (the owner 2026-11-20: "rn theres no music"). Not for a client's kit: it keeps only its own.
  Standard library only."""
import json, os

def library(kind):
    """The package's own library/<kind> folder ("" when there is none): CLYP_HOME first, then the root this script sits under
    (.claude/skills/edit-studio/scripts in ~/Clyp, engine/skills/edit-studio/scripts in an editor copy)."""
    here = os.path.dirname(os.path.abspath(__file__))
    for r in (os.environ.get("CLYP_HOME"), os.path.join(here, "..", "..", "..", ".."), os.path.expanduser("~/Clyp")):
        if r and os.path.isdir(os.path.join(r, "library", kind)) and any(not n.startswith(".") for n in os.listdir(os.path.join(r, "library", kind))):
            return os.path.normpath(os.path.join(r, "library", kind))
    return ""

def root():
    """The real creator profile, even inside a kit's private copy (CREATOR_PROFILE_DIR = <project>/work/brand-kit/.profile)."""
    d = os.environ.get("CREATOR_PROFILE_DIR")
    return os.path.expanduser("~/.claude/creator-profile") if not d or d.rstrip("/").endswith("/work/brand-kit/.profile") else os.path.expanduser(d)

def kit_of(C):
    """This video's brand kit as a dict, or None for their main brand."""
    kid = C.get("brandKit") if isinstance(C, dict) else None
    if not isinstance(kid, str) or not kid or kid == "default": return None
    try:
        k = json.load(open(f"{root()}/brand-kits/{kid}/kit.json", encoding="utf-8"))
        return k if isinstance(k, dict) else None
    except (OSError, ValueError): return None

def folders(C, cfg, prof):
    """{music, sfx, kit}: the two folders for this video ("" = none) and the kit's name when one decides them."""
    k = kit_of(C); cfg = cfg if isinstance(cfg, dict) else {}; prof = prof if isinstance(prof, dict) else {}
    if k: return {"music": str(k.get("musicDir") or ""), "sfx": str(k.get("sfxDir") or ""), "kit": k.get("name") or C.get("brandKit")}
    return {"music": str(cfg.get("music_dir") or prof.get("music_dir") or library("music")),
            "sfx": str(cfg.get("sfx_dir") or prof.get("sfx_dir") or library("sfx")), "kit": None}
