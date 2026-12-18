# Clyp

This folder is Clyp, a video editor that runs on this Mac. The creator talks to you; you do the edits with the skills in
`.claude/skills`, and the Clyp app (http://localhost:4192) shows each step so they can choose and change things.

- **Every command that runs a skill script starts with** `source ./studio-env.sh && ` (in the same command). It points
  the engine at this folder's private home, so the creator's brand answers and projects stay in this folder.
- **"Install Clyp" / "update Clyp"** with a zip or folder: unzip into a new empty folder, run its `bash install.sh`, show
  what it prints from "Installed Clyp" down.
- **"Run creator setup"**: use the `creator-setup` skill (with `studio-env.sh` sourced).
- **"Open Clyp"** / "open Clyp": run `bash start-clyp.sh --no-open` outside the sandbox (it starts servers that keep
  running, and stops any older copy of the editor on Clyp's ports; inside the sandbox it can't see one), then show http://localhost:4192 (in the
  app's browser pane if you have one, else tell the creator to open it). If it says the background worker is on, the
  worker does their button presses with the Claude model they pick in Settings > AI and model: don't also listen for presses. If it says
  the worker is off, keep watching for their button presses as the `edit-studio` skill describes.
- **Edits not moving**: read `.studio-data/worker.log`. If Claude isn't signed in there, ask the creator to type `claude` in
  Terminal once and sign in with their Claude account. Then run `bash start-clyp.sh --no-open` again.
- **"Check my Clyp setup"**: run `bash install.sh` from this folder again; it only adds what is missing.
- Never type passwords or payment details for the creator. Ask before installing anything that `install.sh` doesn't.
