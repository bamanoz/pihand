# Artwork

The README uses the [standalone Pilcrow mark](pilcrow-icon.svg): an amber paragraph mark on transparency, with no text or frame. Its five terminal-cell rows are inspired by the [OMP startup mark](https://github.com/can1357/oh-my-pi/blob/v19.4.11/packages/coding-agent/src/ui/welcome/logo.ts), not the OMP repository SVG. Keep the stepped bowl and both stems on the same baseline.

The CLI startup mark is separate from the README artwork. Its glyph grid lives in [the terminal brand adapter](../src/startup/brand.ts), and its behavior is specified by [PH-02](../openspec/specs/cli-delivery/spec.md#requirement-ph-02--pi-tui-with-pihand-startup-mark). Prototype terminal styling with the actual block characters in a terminal; an SVG preview cannot show how cell colors and glyphs render in the CLI.

Previous pihand artwork: [banner](archive/pihand.svg) and [square icon](archive/pihand-icon.svg).
