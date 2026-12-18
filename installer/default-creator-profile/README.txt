Starting brand profile for a new Clyp install: Burmese, Clyp red, no watermark, no name yet.
tools/localize.sh copies it to .claude/creator-profile/ only when that folder has no profile.json, so an update never
overwrites a creator's own answers. Creator setup (the Brand step in onboarding) asks for the rest and replaces it.
