import {ExternalTokenizer, InputStream, Stack} from "@lezer/lr"
import {
  LineComment,
  BlockComment,
  DocComment,
  RawString,
  TypeQuest,
  Quest as QuestToken,
  SqStart,
  SqContent,
  SqEnd,
  DqStart,
  DqContent,
  DqEnd,
  SqqStart,
  SqqContent,
  SqqEnd,
  DqqStart,
  DqqContent,
  DqqEnd,
  Escape,
  TemplateVar,
  InterpolationOpen
} from "./parser.terms.js"

const enum Ch {
  EOF = -1,
  Tab = 9,
  Newline = 10,
  Return = 13,
  Bang = 33,
  Space = 32,
  DoubleQuote = 34,
  Dollar = 36,
  ParenL = 40,
  ParenR = 41,
  Comma = 44,
  Dot = 46,
  Digit0 = 48,
  Digit9 = 57,
  Colon = 58,
  Semicolon = 59,
  Lt = 60,
  Eq = 61,
  Gt = 62,
  Quest = 63,
  BracketL = 91,
  BracketR = 93,
  UpperA = 65,
  UpperZ = 90,
  Backslash = 92,
  Underscore = 95,
  SingleQuote = 39,
  LowerA = 97,
  LowerR = 114,
  LowerU = 117,
  LowerX = 120,
  LowerZ = 122,
  Slash = 47,
  Star = 42,
  BraceL = 123,
  BraceR = 125,
  NonAscii = 161
}

function isIdentifierChar(ch: number) {
  return (
    (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
    (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
    (ch >= Ch.Digit0 && ch <= Ch.Digit9) ||
    ch == Ch.Underscore ||
    ch == Ch.Dollar ||
    ch >= Ch.NonAscii
  )
}

function isIdentifierStart(ch: number) {
  return (
    (ch >= Ch.LowerA && ch <= Ch.LowerZ) ||
    (ch >= Ch.UpperA && ch <= Ch.UpperZ) ||
    ch == Ch.Underscore ||
    ch >= Ch.NonAscii
  )
}

function isHex(ch: number) {
  return (
    (ch >= Ch.Digit0 && ch <= Ch.Digit9) ||
    (ch >= 97 && ch <= 102) ||
    (ch >= 65 && ch <= 70)
  )
}

// ── Comments ──────────────────────────────────────────────────────────────────

// `/* /* */ */` is one comment in Dart, which is a thing a regular token cannot
// say: it has to count. A second star opens documentation, and `/**/` is an
// empty comment rather than the start of an unterminated doc one.
//
// The line comments are read here too, because a third slash marks
// documentation and a fourth is somebody drawing a rule across the file, and
// the two counts belong beside each other.
export const comments = new ExternalTokenizer((input: InputStream) => {
  if (input.next != Ch.Slash) return

  if (input.peek(1) == Ch.Slash) {
    const doc = input.peek(2) == Ch.Slash && input.peek(3) != Ch.Slash
    input.advance(2)
    while (input.peek(0) != Ch.EOF && input.peek(0) != Ch.Newline) input.advance()
    return input.acceptToken(doc ? DocComment : LineComment)
  }

  if (input.peek(1) != Ch.Star) return
  input.advance(2)
  const doc = input.peek(0) == Ch.Star && input.peek(1) != Ch.Slash
  for (let depth = 1; depth > 0; ) {
    const ch = input.peek(0)
    if (ch == Ch.EOF) break
    if (ch == Ch.Slash && input.peek(1) == Ch.Star) {
      input.advance(2)
      depth++
    } else if (ch == Ch.Star && input.peek(1) == Ch.Slash) {
      input.advance(2)
      depth--
    } else {
      input.advance()
    }
  }
  input.acceptToken(doc ? DocComment : BlockComment)
})

// ── Raw strings ───────────────────────────────────────────────────────────────

// `r'a'` opens with a letter, so it has to be claimed before the grammar's own
// tokenizer reads the `r` as an identifier and stops the search. Nothing inside
// one is an escape and nothing inside one is a hole, which is why the whole
// literal is one token: what people put in a raw string is a regular expression
// or a Windows path, and neither is Dart.
export const rawStrings = new ExternalTokenizer((input: InputStream) => {
  if (input.next != Ch.LowerR) return
  const quote = input.peek(1)
  if (quote != Ch.SingleQuote && quote != Ch.DoubleQuote) return

  const triple = input.peek(2) == quote && input.peek(3) == quote
  input.advance(triple ? 4 : 2)
  for (;;) {
    const ch = input.peek(0)
    if (ch == Ch.EOF) break
    if (!triple && (ch == Ch.Newline || ch == Ch.Return)) break
    if (ch == quote) {
      if (!triple) {
        input.advance()
        break
      }
      if (input.peek(1) == quote && input.peek(2) == quote) {
        input.advance(3)
        break
      }
    }
    input.advance()
  }
  input.acceptToken(RawString)
})

// ── Nullable types ────────────────────────────────────────────────────────────

// `e as String?` and `e is String ? a : b` disagree about one character, and
// the disagreement cannot be settled where it stands: the type reading and the
// conditional reading both continue, and only the colon that arrives further
// along the line, or does not, says which was written.
//
// Lezer settles a shift against a reduce by precedence and not by trying both,
// because the two readings do not cover the same span and so are not the kind
// of ambiguity a conflict marker can hold open. Whichever way the precedence
// went, the other half of the language broke. So the question is answered here
// instead, in the one place that can look further than the parser does.
//
// The scan runs only where both readings are open at once. Where the parser
// could not shift an ordinary question mark there is no conditional to weigh
// against and the mark is the type's, which is most of the declarations in a
// class body. Where it could, the scan stops at the first thing that settles
// the question: a colon means a conditional, and a semicolon, a comma, an
// assignment or a bracket nobody opened means a type.
export const nullableQuest = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (input.next != Ch.Quest || !stack.canShift(TypeQuest)) return
  const after = input.peek(1)
  // `??`, `?.` and `?[` are longer tokens that mean something else, and the
  // grammar's own tokenizer is the one that reads them.
  if (after == Ch.Quest || after == Ch.Dot || after == Ch.BracketL) return

  if (stack.canShift(QuestToken) && opensConditional(input)) return
  input.advance()
  input.acceptToken(TypeQuest)
}, {contextual: true})

/// Whether the question mark at the cursor opens a conditional, which is to say
/// whether a colon belonging to it stands further along the line.
function opensConditional(input: InputStream) {
  let depth = 0
  for (let pos = 1; pos < 400; pos++) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false
    if (ch == Ch.SingleQuote || ch == Ch.DoubleQuote) {
      pos = skipString(input, pos)
      if (pos < 0) return false
      continue
    }
    if (ch == Ch.Slash && (input.peek(pos + 1) == Ch.Slash || input.peek(pos + 1) == Ch.Star)) {
      pos = skipComment(input, pos)
      if (pos < 0) return false
      continue
    }
    if (ch == Ch.ParenL || ch == Ch.BracketL || ch == Ch.BraceL) {
      depth++
    } else if (ch == Ch.ParenR || ch == Ch.BracketR || ch == Ch.BraceR) {
      if (depth == 0) return false
      depth--
    } else if (ch == Ch.Gt && depth == 0) {
      // `c ? JS<Ref?>(a) : d` holds both readings at once: the inner question
      // mark belongs to the type and the colon further along belongs to the
      // conditional around it. An angle bracket nobody closed, standing behind
      // the cursor, is what says the mark is inside a list of type arguments,
      // and it is the only thing that lets this closing angle be read as
      // closing rather than comparing. Asked here rather than in front of the
      // loop, because most question marks never reach an angle bracket and the
      // question costs a scan of its own.
      if (insideTypeArguments(input)) return false
    } else if (depth == 0) {
      // Only a colon settles it. A second question mark says nothing: it is as
      // often the one in `List<Color?>?` as the one in a nested conditional,
      // and the conditional's own colon is still to come either way.
      if (ch == Ch.Colon) return true
      if (ch == Ch.Semicolon || ch == Ch.Comma) return false
      // `=` and `=>` both end a type and neither ends the first half of a
      // conditional. `==`, `<=`, `>=` and `!=` are comparisons and stand inside
      // one, so the character on either side of the equals is what says which
      // of the two was written.
      if (ch == Ch.Eq && input.peek(pos + 1) != Ch.Eq && !comparisonHalf(input.peek(pos - 1))) {
        return false
      }
    }
  }
  return false
}

/// Whether the character in front of an equals sign makes the two a comparison.
function comparisonHalf(ch: number) {
  return ch == Ch.Lt || ch == Ch.Gt || ch == Ch.Bang || ch == Ch.Eq
}

/// Whether an angle bracket that nothing closed stands behind the cursor, which
/// is what puts it inside a list of type arguments.
function insideTypeArguments(input: InputStream) {
  let depth = 0
  for (let pos = -1; pos > -200; pos--) {
    const ch = input.peek(pos)
    if (ch == Ch.EOF) return false
    if (ch == Ch.Gt) depth++
    else if (ch == Ch.Lt) {
      if (depth == 0) return true
      depth--
    } else if (ch == Ch.Semicolon || ch == Ch.BraceL || ch == Ch.BraceR) {
      return false
    }
  }
  return false
}

/// The offset just past the string beginning at `pos`, or -1 at the end of the
/// input. Raw strings are not told apart, because a backslash in one only ever
/// makes this skip one character too few.
function skipString(input: InputStream, pos: number) {
  const quote = input.peek(pos)
  const triple = input.peek(pos + 1) == quote && input.peek(pos + 2) == quote
  let at = pos + (triple ? 3 : 1)
  for (;;) {
    const ch = input.peek(at)
    if (ch == Ch.EOF) return -1
    if (ch == Ch.Backslash) {
      at += 2
      continue
    }
    if (!triple && (ch == Ch.Newline || ch == Ch.Return)) return at
    if (ch == quote) {
      if (!triple) return at
      if (input.peek(at + 1) == quote && input.peek(at + 2) == quote) return at + 2
    }
    at++
  }
}

/// The offset of the last character of the comment beginning at `pos`.
function skipComment(input: InputStream, pos: number) {
  if (input.peek(pos + 1) == Ch.Slash) {
    let at = pos + 2
    while (input.peek(at) != Ch.EOF && input.peek(at) != Ch.Newline) at++
    return input.peek(at) == Ch.EOF ? -1 : at
  }
  let at = pos + 2
  for (;;) {
    const ch = input.peek(at)
    if (ch == Ch.EOF) return -1
    if (ch == Ch.Star && input.peek(at + 1) == Ch.Slash) return at + 1
    at++
  }
}

// ── Strings ───────────────────────────────────────────────────────────────────

// Dart writes a string eight ways, and the four that are not raw all hold code.
//
// | Written | Ends on | Escapes | Holes |
// | --- | --- | --- | --- |
// | `'a'` | a single quote, or the line | yes | `$name` and `${expr}` |
// | `"a"` | a double quote, or the line | yes | the same |
// | `'''a'''` | three single quotes | yes | the same |
// | `"""a"""` | three double quotes | yes | the same |
//
// Which quote opened a string decides what closes it, and the other quote is
// ordinary text until then, so the flavour cannot be read off the character at
// the cursor. It is not remembered here either, because the parser may fork and
// anything this file remembered would be remembered for both halves. It is
// asked of the parser instead: each flavour's content token can only be shifted
// inside its own kind of string, so `canShift` says where the tokenizer stands.
//
// That is also what makes `'a ${b("c")} d'` work. Inside the hole no content
// token can be shifted at all, so the quote there opens a string of its own.
//
// Declared as a fallback tokenizer, which is what lets it run: Lezer tries the
// grammar's own tokenizer first and stops there if it read something the parser
// can use, and inside a string, where a run of letters looks like an identifier
// to everything that does not know better, it always does.
export const strings = new ExternalTokenizer((input: InputStream, stack: Stack) => {
  if (stack.canShift(SqContent)) return readString(input, Ch.SingleQuote, false, SqContent, SqEnd)
  if (stack.canShift(DqContent)) return readString(input, Ch.DoubleQuote, false, DqContent, DqEnd)
  if (stack.canShift(SqqContent)) return readString(input, Ch.SingleQuote, true, SqqContent, SqqEnd)
  if (stack.canShift(DqqContent)) return readString(input, Ch.DoubleQuote, true, DqqContent, DqqEnd)

  const quote = input.next
  if (quote != Ch.SingleQuote && quote != Ch.DoubleQuote) return
  const single = quote == Ch.SingleQuote
  if (input.peek(1) == quote && input.peek(2) == quote) {
    input.advance(3)
    return input.acceptToken(single ? SqqStart : DqqStart)
  }
  input.advance()
  input.acceptToken(single ? SqStart : DqStart)
}, {fallback: true})

/// One step through a string: the delimiter that closes it, an escape, a hole,
/// or the run of ordinary characters up to whichever of those comes first.
function readString(
  input: InputStream,
  quote: number,
  triple: boolean,
  content: number,
  end: number
) {
  if (input.next == quote) {
    if (!triple) {
      input.advance()
      return input.acceptToken(end)
    }
    if (input.peek(1) == quote && input.peek(2) == quote) {
      input.advance(3)
      return input.acceptToken(end)
    }
  }
  if (input.next == Ch.Backslash) return readEscape(input)
  if (readHole(input)) return
  // A string on one line cannot hold a line break, and ending it at one keeps
  // an unterminated string from colouring the rest of the file.
  if (input.next == Ch.EOF || (!triple && (input.next == Ch.Newline || input.next == Ch.Return))) {
    return input.acceptToken(end)
  }

  let read = 0
  for (;;) {
    const ch = input.next
    if (ch == Ch.EOF || ch == Ch.Backslash) break
    if (!triple && (ch == Ch.Newline || ch == Ch.Return)) break
    if (ch == quote && (!triple || (input.peek(1) == quote && input.peek(2) == quote))) break
    if (ch == Ch.Dollar && startsHole(input)) break
    input.advance()
    read++
  }
  if (read) input.acceptToken(content)
}

/// A hole, where one has been opened at the cursor: `${` holds an expression,
/// and `$name` is the short way to write the commonest expression there is.
/// Returns whether it read anything.
function readHole(input: InputStream) {
  if (input.next != Ch.Dollar) return false
  if (input.peek(1) == Ch.BraceL) {
    input.advance(2)
    input.acceptToken(InterpolationOpen)
    return true
  }
  if (isIdentifierStart(input.peek(1))) {
    // The name in a short hole may not hold a dollar, which is what keeps the
    // `$a` of `'$a${b}'` from swallowing the dollar that opens the hole after
    // it. Dart's own lexer draws the line in the same place.
    let length = 1
    while (isIdentifierChar(input.peek(length)) && input.peek(length) != Ch.Dollar) length++
    input.advance(length)
    input.acceptToken(TemplateVar)
    return true
  }
  return false
}

function startsHole(input: InputStream) {
  const after = input.peek(1)
  return after == Ch.BraceL || isIdentifierStart(after)
}

/// `\n`, `\$`, the `\xNN` and `\uNNNN` that name a code unit, and the
/// `\u{1F600}` that names anything above them.
function readEscape(input: InputStream) {
  input.advance()
  const kind = input.next
  if (kind == Ch.EOF) return
  input.advance()
  if (kind == Ch.LowerX) {
    for (let read = 0; read < 2 && isHex(input.next); read++) input.advance()
  } else if (kind == Ch.LowerU) {
    if (input.peek(0) == Ch.BraceL) {
      input.advance()
      while (isHex(input.peek(0))) input.advance()
      if (input.peek(0) == Ch.BraceR) input.advance()
    } else {
      for (let read = 0; read < 4 && isHex(input.next); read++) input.advance()
    }
  }
  input.acceptToken(Escape)
}
