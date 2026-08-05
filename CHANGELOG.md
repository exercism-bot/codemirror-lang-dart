## 0.1.1 (2026-08-06)

The repository link, which npm renders as a link and a browser cannot follow
with `git+` in front of it.

## 0.1.0 (2026-08-02)

### First release

Dart language support: a Lezer grammar covering Dart 3, plus highlighting,
folding, indentation and completion.

CodeMirror has never shipped Dart, and what stands in for it is the C-family
stream mode ported from CodeMirror 5, which colours a keyword list and builds
no tree. No Lezer grammar for Dart existed on npm before this one.

The grammar was developed against 4 465 files from the Flutter framework and
its tools, the Dart SDK's own libraries and front end, Riverpod, bloc, Dio and
`dart-lang/core`, of which 98.66% parse with no error node.
