#!/bin/zsh
# AURAi Burmese layer: my.studio with the engine's environment set.   my.sh lang | prep <id> | words <id> | build <comp> --style <id> | gate <id> | styles [id]
source @@CLYP_HOME@@/studio-env.sh
B=@@CLYP_HOME@@/library/brain
exec env PYTHONPATH=$B $B/.venv/bin/python -m my.studio "$@"
