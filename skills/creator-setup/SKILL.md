---
name: creator-setup
description: Creator Setup - run this FIRST. A one-time interview that learns the creator's brand (name, handle, colours, fonts, logo, transcription, language, folders, sound, references), checks and installs the tools the editing skills need (HyperFrames, Node, ffmpeg, yt-dlp, Xcode Command Line Tools, Clyp's own Python), fills in every other skill in the Creator Skill Pack from one shared profile, offers to answer every style's first-time questions in one pass, and ends by showing the creator their brand as a designed visual brand kit. Use when the creator has just installed or updated the pack, says "set me up", "run setup", "redo my setup", "change my colours", "I have a new font", "new logo", "switch transcriber", "add my ElevenLabs key", "my key isn't found", "change my language", "my videos are in Spanish", "answer every style's questions now", "set up all my styles", "clear my old skill backups", "show me my brand kit", "a brand kit for a client", or when any pack skill reports that setup has not been done.
---

# Creator Setup

The pack's editing skills never hold anyone's brand in their own text. They read ONE profile,
`~/.claude/creator-profile/profile.json`, that this skill builds. Answer the brand questions here once and every skill
in the pack is filled from the same answers.

## Shortcut: just the ElevenLabs key

"Set up my ElevenLabs key", "add my ElevenLabs key", "my key isn't found" (Clyp's Settings page tells them to say
"set up my ElevenLabs key with creator setup"): run **only section A5 (Transcription) of `setup/SHARED-SETUP.md`**.
No interview, no tools check, no Step 4: the transcription scripts read the key and the profile each time they run.

1. Run A5's key check (after Step 1's `xcode-select -p` check). "ElevenLabs key found (...)": tell them it is there
   (where from, never the key) and stop.
2. "No ElevenLabs key yet": walk them through A5's three steps. They create the key, open Terminal and paste the one
   line `bash ~/.claude/skills/creator-setup/scripts/add_elevenlabs_key.sh` themselves: it asks for the key with
   hidden typing and saves it. **Never ask for the key in the chat**, and never type it for them. Then run the check
   again.
3. If their profile says `transcriber` `local` and they now want ElevenLabs, ask, then
   `python3 ~/.claude/skills/creator-setup/setup/apply_profile.py --set transcriber=elevenlabs`. Clyp's own
   Transcription switch (its Settings page), once set, wins for Studio edits: if it says "On this computer", they
   switch it there too.

## Step 1: check what already exists

First, before any `python3` command (here and in the shortcut above):

```bash
xcode-select -p             # prints a folder when Apple's command line tools are installed
```

If it fails, `python3` can't run yet: on a Mac without these tools it only pops up an install window. Say in one line:
"Your Mac needs Apple's free command line tools first: the editing tools are built on them." Run
`xcode-select --install` and tell them a window pops up: click **Install** and wait, about 5-10 minutes. When they say
it has finished, run `xcode-select -p` again and carry on.

```bash
python3 ~/.claude/skills/creator-setup/setup/apply_profile.py --status
python3 ~/.claude/skills/creator-setup/scripts/apply_all.py --status
```

- **Just installed a new version**: the profile exists, `missing_answers` is empty, and the pack's installer just ran
  (it said "NEXT: you're ready", or they say they updated). Do not interview again:
  1. If the installer didn't fill their answers in (it printed "Couldn't fill your answers" or stopped for Apple's
     command line tools), run Step 4 first.
  2. Run Step 3's tool checks, including `studio_check.py --fix` when Clyp is installed (say what it does and
     ask first, as Step 3 says).
  3. No `language` in the profile (older setups never asked): confirm it in one line ("Your videos are in English,
     right?") and `--set language=...`.
  4. `transcriber` is `elevenlabs`: run A5's key check. No key yet: give them A5's one Terminal line (the key helper).
  5. Say what's new in a few plain lines: the skills in `~/.claude/skills` that are not in the newest
     `~/.claude/skills-backup/<date>/` folder are new. If any style is under NEED THEIR OWN ANSWERS, make the Step 5
     offer once. Mention that "clear my old skill backups" removes the old copies once they're happy.
  6. Their brand kit: no `brand_kit_shown` in the profile means they have never seen one, so run Step 6 now. Their default
     kit is already made from the profile, with nothing to answer first; ask only the kit's own questions they have never
     been asked, one per message, then show the page. Done.
- Profile exists and `missing_answers` is empty: tell them what you already have in three lines (name, accent colour,
  fonts) and ask which part they want to change. Ask only about that part, then go to Step 4.
- No profile: run the full interview below.
- **Just the ElevenLabs key**: the shortcut above, nothing else.
- **"Show me my brand kit"** or **"a brand kit for a client"**: Step 6 alone (a client: "A kit for a client" at the end of it).

## Step 2: the interview

Read `setup/SHARED-SETUP.md` in this folder and follow it exactly: one question per message, show do not describe,
never guess, save every answer the moment they give it with
`python3 ~/.claude/skills/creator-setup/setup/apply_profile.py --set key=value`.

Run these sections, in order: **A1** who you are, **A2** brand colours, **A3** fonts, **A4** your face on screen,
**A5** transcription, then **the language** (below), **A7** where files live, **A8** sound, **A9** your real material.
Skip A6 here (Step 3 does it). Then **References they love**: ask for two or three videos whose editing they want
theirs to feel like. Because there is no single skill at this point, save the notes to
`~/.claude/creator-profile/notes/all-styles.md` under `## Style overrides` and `## References`; every pack skill reads
that file as well as its own notes file.

**The language** (right after A5). Ask with `AskUserQuestion`: "Which language do you speak in your videos?" Options:
**English** (the default, first), the language their earlier answers suggest if it is not English, and **More than one
/ it varies**. Save `language` as a two-letter ISO 639-1 code (`en`, `es`, `fr`, `de`, `pt`, ...):
`--set language=es`. "More than one" saves `language=auto` (detected for each video: a little slower, and a short
clip can be mistaken for another language, so suggest one language if they mostly use one). Say in a line why you
ask: the transcript every cut is built on is more accurate when it knows the language. Every edit transcribes in this
language, from the chat and in Clyp. Clyp's Settings page has a language too: once one is picked there,
it wins for every edit, and `--set language=...` here changes it as well (the script prints a line saying so), so the
two never disagree.

Speak plainly. They are a creator, not a developer.

## Step 3: the tools

Check, do not ask:

```bash
node -v                     # 22 or newer
ffmpeg -version | head -1
yt-dlp --version
npx --yes hyperframes@0.8.140 doctor
xcode-select -p             # prints a folder when the Xcode Command Line Tools are installed
python3 --version           # 3.9 or newer
```

For anything missing, say in one line what it is for ("ffmpeg cuts and joins the video"), then ask before installing:

| Missing | Install (after they say yes) |
|---|---|
| Homebrew | tell them to install it from https://brew.sh themselves in Terminal (Cmd+Space, type Terminal): it asks for their Mac password. At the end it prints **Next steps** with two or three lines: they run those too, or `brew` won't be found |
| Node 22+ | `brew install node` |
| ffmpeg | `brew install ffmpeg` |
| yt-dlp (only the skills that take YouTube links) | `brew install yt-dlp` |
| HyperFrames | `npx --yes hyperframes@0.8.140 doctor` (fetches itself), then re-run the check |
| Xcode Command Line Tools (face tracking uses Apple's Vision framework and the Swift compiler; they also bring Python 3) | `xcode-select --install`: a macOS window opens, they click **Install** and wait a few minutes. Tell them, then re-check |

Re-run the check until it passes. `hyperframes doctor` says "Some checks failed" on most Macs because of Docker,
TTS (Kokoro) and BGM (MusicGen): optional extras this pack does not use. Ignore those three, never install them, and
treat the check as passed when Node, FFmpeg, FFprobe and Chrome all show a tick. On Windows, read
`~/.claude/skills/creator-setup/WINDOWS.md` first and follow it: the tools come from `winget`, not Homebrew or
`xcode-select`, and the Mac-only parts have Windows alternatives. Tell them plainly that the pack is built on Mac
and works on Windows with those alternatives. Never ask them to paste an API key
into the chat (A5 explains the safe way).

**Clyp's own Python.** When Clyp is installed (`~/.claude/skills/edit-studio` exists), it needs a few
Python packages (numpy, soundfile, Pillow). They go in a private folder, `~/edit-studio/.venv`, so nothing else on the
Mac changes. Say that in one line, ask, then run:

```bash
python3 ~/.claude/skills/edit-studio/scripts/studio_check.py --fix
```

It checks Python, the packages, ffmpeg, ffprobe, Node and the Swift compiler, makes the private folder and installs
the packages into it. Exit code 0 means everything the Studio needs is there. Anything else: read the plain report it
prints, fix what it names (usually one of the tools in the table above), and run it again until it exits 0. If the
script is not there (an older Studio), skip this: the Studio checks for itself when it starts.

## Step 4: fill every installed skill

```bash
python3 ~/.claude/skills/creator-setup/setup/apply_profile.py     # this skill itself: writes .configured
python3 ~/.claude/skills/creator-setup/scripts/apply_all.py       # every other pack skill
```

The report lists which skills are READY. Every editing template should be: their own questions all have defaults (how
they film is read off each video, they build first and show the result in Edit Review, the B-roll folder is A7's answer),
so none of them asks anything before its first edit, in the chat or in Clyp. Only a few tools that are not editing
templates (video-to-written-content, lesson-doc-builder, personal-broll-library, coaching-call-clips) can still list
answers of their own. The brand is never asked again.

Then anything under `TO FIX`. "Fonts not found": ask for that font file (they can drop it into the chat), copy it to
`~/.claude/creator-profile/assets/fonts/` and run Step 4 again. "Still blank: <key>": an answer is missing: ask exactly
that question, `--set` it, and run `apply_all.py` again.

## Step 5: every style's own questions, in one pass (offer it)

Only when a skill is under NEED THEIR OWN ANSWERS (one of the tools above, never an editing template), offer to do those
now, with `AskUserQuestion`: **"Answer them all now (a minute or two)"** or **"Later, when I first use that tool"**.
Editing templates are never in that list; if one is, a required answer is missing a default: fill it with the default and
tell the maintainer. Optional fine-tuning (crop windows, review rule, captions) can still be answered here if they ask.

If they say yes:

```bash
python3 ~/.claude/skills/creator-setup/scripts/apply_all.py --questions
```

It lists, style by style, every question still open (required ones first, with their defaults), and which questions
several styles share.

1. Ask the shared ones once. A question several styles ask (how you film, check before building or build first,
   how your videos end) is asked ONE time and the answer saved to each of those styles (when their defaults differ,
   say so and let them pick per style).
2. Then go style by style. Open that skill's `setup/SETUP.md` and run only its own part (the questions for that
   skill; skip the shared sections and the references, which are already done). One question per message, as
   always; offer the default as the first option so it goes quickly. Save each answer to that skill:
   `python3 ~/.claude/skills/<skill>/setup/apply_profile.py --set-skill key=value`.
3. Questions that need a sample clip (the crop windows of the reel styles): ask for ONE short raw clip once and use it
   for every style that needs it. No clip to hand: save the default and say each video's framing is checked anyway.
   Lines marked "(worked out ...)" or "(derived)" are worked out, not asked.
4. After each style, run its `python3 ~/.claude/skills/<skill>/setup/apply_profile.py`. It writes `.configured`, so
   that style is ready in the chat and in Clyp (its "First time: a few questions" badge goes away).
5. Finish with `python3 ~/.claude/skills/creator-setup/scripts/apply_all.py --status`: everything should be READY.

If they say later: nothing is lost. Each style asks only its own few questions the first time it is used, and
"answer every style's questions now" runs this step at any time.

## Step 6: your brand kit

Every creator ends setup by seeing their brand: one designed page with their logo on light and dark, their colours with
hex codes, each font set in real words, a sample hook, caption and lower third, and their profile picture. It needs
nothing but the profile, so it works with or without Clyp.

```bash
K=~/.claude/skills/creator-setup/scripts/brand_kit.py
```

The same interview rules as Step 2: one question per message, show do not describe, never guess, save each answer the
moment they give it. Skip any question already answered in the profile.

1. **Logo.** "Do you have a logo? Drop the file into the chat." Save it with `python3 $K asset default logo_dark <file>`
   (the one that reads on a dark background; these edits are mostly on dark). Then: "Do you have a version for light
   backgrounds?" Save with `python3 $K asset default logo_light <file>`. One logo is fine: it shows on both. No logo:
   say the kit uses their name in their main font, and move on.
2. **Website.** "What's your website, if you have one?" `python3 $K set default '{"website": "<their answer>"}'`
3. **Tagline.** "Do you have a short tagline?" `python3 $K set default '{"tagline": "<their answer>"}'`
4. **Watermark.** With `AskUserQuestion`: "A small watermark on your videos?" **No watermark** (first), **Bottom right**,
   **Top right**. On: `python3 $K set default '{"watermark": {"on": true, "position": "bottom-right"}}'`. Positions are
   `top-left`, `top-right`, `bottom-left`, `bottom-right`.

A kit field is saved in the profile too, so Step 4 still fills everything from one place. Then make the page and carry
the logo and watermark into every skill:

```bash
python3 ~/.claude/skills/creator-setup/scripts/apply_all.py     # also refreshes ~/.claude/creator-profile/brand-kit.html
```

**Show it, do not describe it.** The page is `~/.claude/creator-profile/brand-kit.html`, one self-contained file. Open it
in Claude's browser pane when you have one (`file://` plus the full path). Otherwise run `python3 $K --open`, which opens
it in their browser, and tell them where the file is. Never make them type a path. Then
`python3 ~/.claude/skills/creator-setup/setup/apply_profile.py --set brand_kit_shown=true`. Ask if anything looks wrong; a wrong
colour or a fallback font is what this page is for. A line saying a font "isn't on this computer" means Step 4's "Fonts
not found" applies: fix it now.

**A kit for a client** (only when they ask, or they say they edit for clients): `python3 $K new "<client name>"` copies
the default kit, then `set <id> '<json>'` and `asset <id> <slot> <file>` change what differs. This never touches the
profile or the skills: a client's kit reaches one video at a time, on Clyp's Style stage, and it is the Studio's
job to apply it. `python3 $K list` shows every kit; `python3 $K --kit <id> --open` shows one.

Fields for `set`: `brandName`, `creatorName`, `handle`, `platform`, `website`, `tagline`, `niche`, `voiceNote`, `accent`,
`accentName`, `bg`, `paper`, `grey`, `watermark`, `musicDir`, `sfxDir`. A kit with no music or sound-effects folder of its own has none: the creator's main folders are never used for it, and only a song they pick in the Studio plays. A font in a client kit is easiest to choose in the Studio's Settings;
fonts for the default kit stay Step 2's A3 answers.

## Step 7: finish

End with a short message that names both ways to edit:

- **From the chat**: drop a raw clip (or a whole folder) into the chat and say "make this a reel" or "edit these in
  <style name>"; the clip skills take a call or a YouTube link ("find the best clips in this call"). A 720p preview
  opens in **Edit Review** for their notes, and the final is rendered once they approve.
- **In Clyp** (when it is installed): say **"open Clyp"** to check every stage of one video (style,
  rough cut, look, B-roll, faces, preview) before anything renders. "Try the sample video" on its home screen shows
  every stage first.
- "Show me my editing styles" lists every style they have, with the line to say.
- "Show me my brand kit" opens the page again; in Clyp it is at the top of Settings, where every part can be changed.

## Clear my old skill backups

Each install moves the skills it replaces to `~/.claude/skills-backup/<date>/`; nothing is ever deleted on its own.
When they say "clear my old skill backups": look first (`ls ~/.claude/skills-backup`, `du -sh ~/.claude/skills-backup`),
tell them in one line how many backups there are, from which dates and how big, and ask with `AskUserQuestion` before
removing anything (it can't be undone). Yes: `rm -rf ~/.claude/skills-backup`. Their setup answers live in
`~/.claude/creator-profile` and are not touched.

## Later changes

"Change my colours", "new font", "new logo", "switch to local transcription": ask only the affected questions, `--set`
them (a logo: `brand_kit.py asset default logo_dark <file>`), then run Step 4 again. Every pack skill updates at once and
`brand-kit.html` is rebuilt: show it. Clyp's Settings changes the same answers, so the two never disagree. "My videos are in Spanish" / "change my language":
`--set language=es` (or `auto`) and run Step 4 again. Every edit uses it from the next transcript on, from the chat and
in Clyp. If a language was picked in the Studio's Settings, that one wins, so `--set language=` changes it there
too (it prints a line saying so); they can also change it themselves under Settings > Language in the Studio.

New rules they give you while working ("never do X") go into `~/.claude/creator-profile/notes/<skill name>.md` under
`## Style overrides`, or `all-styles.md` when the rule applies everywhere.
