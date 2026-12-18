#!/bin/zsh
# Run a Pillow-drawn style's script (or pack shell script) UNCHANGED with Burmese shaping:   pil.sh [--soft-enc] <script> [args]
source @@CLYP_HOME@@/studio-env.sh
B=@@CLYP_HOME@@/library/brain
exec env PYTHONPATH=$B python3 -m my.run "$@"
