#!/bin/bash
# Thin wrapper: runs the AURAi asset-search engine (library/brain) with its own private Python. Any brain.cli command:
#   asset_search.sh search "<line>" --style <id> [...]   |  suggest <project>  |  apply <project> --picks picks.json
#   asset_search.sh music <project>  |  index  |  stats  |  client <id> [...]
# the engine's environment (private HOME, STUDIO_HOME) is set the same way studio-env.sh sets it, if it isn't already.
B=@@CLYP_HOME@@/library/brain
[ -z "$STUDIO_HOME" ] && source @@CLYP_HOME@@/studio-env.sh
PYTHONPATH="$B" exec "$B/.venv/bin/python" -m brain.cli "$@"
