"""Where everything lives. One place, so a hosted version only changes this file and store.py."""
import os

ROOT = os.environ.get("AURAI_ROOT") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))   # this editor folder (was hardcoded to @@CLYP_HOME@@, now gone)
BRAIN = f"{ROOT}/library/brain"
LIB = f"{ROOT}/library"
DATA = os.environ.get("BRAIN_DATA", BRAIN)          # tests point this at a temp folder; models and sources never move
GLOBAL_DB = f"{DATA}/global.db"
CLIENTS = f"{DATA}/clients"
MODELS = f"{BRAIN}/models"
TEMPLATES = f"{DATA}/templates.json"
LOGS = f"{DATA}/logs"
CATALOG = f"{ROOT}/.claude/skills/edit-studio/catalog/catalog.json"      # the engine's, read only
PROFILE_DIR = f"{ROOT}/.claude/creator-profile"                            # read only
BRAND_KITS = f"{PROFILE_DIR}/brand-kits"

# sources (all read only)
INDEX = f"{LIB}/index.json"
MUSIC_PROFILE = f"{LIB}/music/music-profile.json"
SFX_DIR = f"{LIB}/sfx"
SFX_ROLES = f"{LIB}/sfx/sfx-roles.json"
SFX_KIT = f"{LIB}/sfx/sfx-kit.json"
GFX_CATALOG = f"{LIB}/motion/graphics/catalog.json"
IMAGES = f"{LIB}/images"
JET_BROLL = "@@CLYP_HOME@@/.home/BrollLibrary"   # the owner's own footage, read only
LINKED_BROLL = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "broll-linked")   # Sort footage from a Drive link: remembered, fetched on use
SORTED_BROLL = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "broll-sorted")   # AURAi "Sort my footage" B-roll (library/broll-sorted)
# Sort footage's "In use" switch (aura-ui/sort-api.js): the sorted folders switched off, which the picture search leaves out.
SORTED_IN_USE = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".sorted-in-use.json")


def sorted_off():
    """The sorted B-roll folders switched off in Sort footage (real paths). Missing or unreadable file: none are off."""
    try:
        import json
        return [os.path.realpath(d) for d in json.load(open(SORTED_IN_USE)).get("off", []) if isinstance(d, str) and d]
    except Exception:
        return []

# Phase 8 bake-off on the golden set (tests/run_eval.py, AUDIT.md): paraphrase-multilingual-MiniLM-L12-v2 (Apache-2.0)
# found a fitting asset in the top 5 for 60% of real Burmese lines; multilingual-e5-small for 5%. English: 70% vs 65%.
# Meaning-first bake-off (2026-11-09, AUDIT.md "Meaning first"): with the meaning brief, bge-m3 (MIT, 1024) found a meaning
# asset in the top 5 for 30/30 trap lines with no literal trap in the top 5 (MiniLM 28/30, traps on 3); on the old golden
# set it is level (hit 0.72 vs 0.75, nDCG 0.32 vs 0.28). Costs ~0.7 s and 1.8 GB per cold search. BRAIN_MODEL overrides.
DEFAULT_MODEL = os.environ.get("BRAIN_MODEL", "bge-m3")


def client_db(client: str) -> str:
    safe = "".join(c for c in client if c.isalnum() or c in "-_").strip() or "default"
    return f"{CLIENTS}/{safe}/client.db"


def studio_env():
    """the engine's scripts expect the private home that studio-env.sh sets (HOME=.home, STUDIO_HOME=.studio-data).
    When search is run without sourcing it, set just those two, the same way, so the sound state resolves the folders
    exactly as the Studio does. An env that already has them is left alone."""
    if not os.environ.get("STUDIO_HOME"):
        os.environ["HOME"] = f"{ROOT}/.home"
        os.environ["STUDIO_HOME"] = f"{ROOT}/.studio-data"
