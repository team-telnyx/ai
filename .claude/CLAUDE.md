# CLAUDE.md — team-telnyx/ai

The project instructions live in `AGENTS.md` at the repo root, imported
below. Edit that file, not this one.

@../AGENTS.md

## Claude Code only

- The Claude Code plugins ship from `providers/claude/plugins/<plugin>/`;
  their `skills/` directories are generated (see the hard rules above).
- CI validates the plugin and marketplace manifests with
  `claude plugin validate providers/claude/plugins/telnyx-developer-kit`
  and `claude plugin validate .`.
