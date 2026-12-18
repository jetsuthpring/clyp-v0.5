# Burmese shaping for Pillow, in every Python a Burmese style run starts (my/run.py puts this folder on PYTHONPATH and sets
# AURAI_MY_PIL=1). Without that variable this file does nothing, so English runs never load it.
import os, sys
if os.environ.get("AURAI_MY_PIL") == "1":
    sys.path.insert(0, os.environ.get("AURAI_MY_BRAIN", "@@CLYP_HOME@@/library/brain"))
    try:
        from my import pilshape
        pilshape.install()
    except Exception as e:          # never break the style's own script over this
        sys.stderr.write(f"[aurai-my] Pillow shaping not installed: {e}\n")
