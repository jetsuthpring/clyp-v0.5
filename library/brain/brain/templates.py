"""Derive each style's (template's) asset rules from the engine's catalog.json (read only) -> library/brain/templates.json.

The template decides HOW a video is edited; this file only says WHICH asset types search may offer inside it:
  allowed      types search may return (broll, image, graphic, layout, motion, text, music, sfx)
  blocked      {type: why}, shown to Claude so it can say NO_MATCH honestly instead of breaking the style
  music / sfx  the style's sound default ("on" / "off" / "key" / "ask"): search still ranks sounds, the creator decides
Hand corrections go in templates.overrides.json (same shape, merged on top) and survive regeneration.
"""
import json, os, sys

from . import paths

STUDIO_SCRIPTS = f"{paths.ROOT}/.claude/skills/edit-studio/scripts"   # the engine's, imported read only, never edited

VISUAL = ("broll", "image")
GFX = ("graphic", "layout", "motion")


def derive(s: dict) -> dict:
    """Copies the engine's own slot rule (edit-studio/app/server.js:673) exactly: no slots for caption templates or styles whose
    media can't be swapped; otherwise `pace` decides (broll -> b-roll + images, graphics -> graphics). stillsOnly and noMedia
    narrow it. `lends` is NOT used for this (it is about borrowing parts into a mix)."""
    pace = set(s.get("pace") or [])
    snd = s.get("soundDefaults") or {}
    allowed, blocked = set(), {}
    no_slots = s["kind"] == "caption" or "slot-media" in (s.get("cantEdit") or {})
    if no_slots:
        why = ("caption template: captions only, the footage is untouched" if s["kind"] == "caption"
               else (s.get("cantEdit") or {}).get("slot-media") or "no swappable visuals in this style")
        for t in VISUAL + GFX + ("text",):
            blocked[t] = why
    else:
        if "broll" in pace:
            allowed |= set(VISUAL)
        else:
            for t in VISUAL: blocked[t] = "this style has no B-roll or picture slots (catalog pace)"
        if s.get("stillsOnly"):
            allowed.discard("broll"); blocked["broll"] = "this style shows still pictures only"
        if s.get("noMedia"):
            for t in VISUAL: allowed.discard(t); blocked[t] = "no pictures or clips to swap in this style"
        if "graphics" in pace:
            allowed |= set(GFX) | {"text"}
        else:
            for t in GFX + ("text",): blocked[t] = "this style has no graphic slots (catalog pace)"
    # sound: caption templates never; otherwise the style's starting state (the creator can switch it on in The look,
    # so search takes the project's real choices.sound when it has one)
    if s["kind"] == "caption":
        music = sfx = "never"
    else:
        music = "off" if snd.get("music") is False else "on"
        sfx = snd.get("sfx", "key")
    return {
        "name": s["name"], "kind": s["kind"], "allowed": sorted(allowed), "blocked": blocked, "no_slots": no_slots,
        "stills_only": bool(s.get("stillsOnly")), "no_media": bool(s.get("noMedia")), "matte": bool(s.get("matte")),
        "layouts": s.get("layouts") or [], "aspect": s.get("aspect") or ("16:9" if s["kind"] == "long" else "9:16"),
        "music_default": music, "sfx_default": sfx, "sound_defaults": snd, "own_music_step": not s.get("addMusic"),
        "headroom": s.get("headroom"), "cant_edit": sorted((s.get("cantEdit") or {}).keys()),
        "lends": sorted((s.get("lends") or {}).keys()),
    }


def _kit_sound():
    """the engine's kit_sound.py: the one rule the brief, add_music.py and add_sfx.py share for which folders a video uses."""
    sys.dont_write_bytecode = True   # importing must not leave a __pycache__ in the pack's folder
    if STUDIO_SCRIPTS not in sys.path:
        sys.path.append(STUDIO_SCRIPTS)
    import kit_sound
    return kit_sound


def _obj(p):
    try:
        d = json.load(open(os.path.expanduser(p), encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def sound_state(tpl: dict, choices: dict | None, cfg: dict | None = None, prof: dict | None = None) -> dict:
    """The project's REAL sound state, decided exactly like the brief's SOUND line (edit-studio/scripts/studio_state.py
    622-637): the creator's choices.sound first, then the style's soundDefaults, then whether a music / sfx folder exists.
    Paths resolve the way the engine's do (STUDIO_HOME, ~ = the private home that studio-env.sh sets).

    Returns music (on/off), sfx ("off"/"key"/...), track ("auto" or the creator's song), the folders, and the two answers
    search obeys as hard rules:
      search_music  only when music is on, the track is "auto" (Claude picks) and the music folder exists.
                    A song the creator picked is theirs: search never offers another one.
      search_sfx    only when sound effects are on and there is a sound-effects source.
    """
    C = choices if isinstance(choices, dict) else {}
    if tpl.get("kind") == "caption" or tpl.get("music_default") == "never":
        return {"music": False, "sfx": "off", "track": None, "music_dir": "", "sfx_dir": "", "kit": None,
                "search_music": False, "search_sfx": False, "why": "caption template: captions only, no music or sound effects"}
    home = os.path.expanduser(os.environ.get("STUDIO_HOME", "~/edit-studio"))
    cfg = _obj(f"{home}/config.json") if cfg is None else cfg
    prof_path = "~/.claude/creator-profile/profile.json"
    prof = _obj(prof_path) if prof is None else prof
    sd = C.get("sound") if isinstance(C.get("sound"), dict) else {}
    trk = sd.get("track", "auto")
    fd = _kit_sound().folders(C, cfg, prof); mdir, sdir, kn = fd["music"], fd["sfx"], fd["kit"]
    mok = bool(mdir) and os.path.isdir(os.path.expanduser(mdir))
    sok = (bool(sdir) and os.path.isdir(os.path.expanduser(sdir))) or \
          (not kn and os.path.exists(os.path.join(os.path.dirname(os.path.expanduser(prof_path)), "assets", "sfx_map.json")))
    dflt = tpl.get("sound_defaults") if isinstance(tpl.get("sound_defaults"), dict) else {}
    music = sd.get("music", True if trk != "auto" and kn else dflt.get("music", mok))
    sfx = sd.get("sfx", dflt.get("sfx", "key" if sok else "off"))
    search_music = bool(music) and trk == "auto" and mok
    search_sfx = sfx != "off" and sok
    why = ("music off" if not music else f"the creator picked the song ({trk})" if trk != "auto"
           else "Claude picks the song" if mok else "music on but no music folder")
    why += f"; sound effects {sfx}" + ("" if sfx == "off" or sok else " but no sound-effects source")
    return {"music": bool(music), "sfx": sfx, "track": trk, "music_dir": mdir, "sfx_dir": sdir, "kit": kn,
            "search_music": search_music, "search_sfx": search_sfx, "why": why}


def build():
    cat = json.load(open(paths.CATALOG))["styles"]
    out = {s["id"]: derive(s) for s in cat}
    ov = f"{paths.BRAIN}/templates.overrides.json"
    if os.path.exists(ov):
        for k, v in json.load(open(ov)).items():
            out.setdefault(k, {}).update(v)
    json.dump(out, open(paths.TEMPLATES, "w"), indent=1, ensure_ascii=False)
    return out


def load():
    if not os.path.exists(paths.TEMPLATES) or os.path.getmtime(paths.TEMPLATES) < os.path.getmtime(paths.CATALOG):
        return build()
    return json.load(open(paths.TEMPLATES))
