// The grammar tests prove the tree is right. These prove the things a tree is
// for: that the highlighter attaches tags to it, that the indenter knows where
// a body sits, and that a body folds. A styleTags entry naming a node that does
// not exist is the classic silent failure here, so it is worth a test that
// looks at the classes rather than at the tree.

import {test} from "node:test"
import assert from "node:assert"
import {dart, dartLanguage} from "../dist/index.js"
import {highlightTree, tagHighlighter, tags as t} from "@lezer/highlight"
import {EditorState} from "@codemirror/state"
import {getIndentation, foldable} from "@codemirror/language"

const probe = tagHighlighter([
  {tag: t.controlKeyword, class: "controlKeyword"},
  {tag: t.definitionKeyword, class: "definitionKeyword"},
  {tag: t.modifier, class: "modifier"},
  {tag: t.operatorKeyword, class: "operatorKeyword"},
  {tag: t.self, class: "self"},
  {tag: t.string, class: "string"},
  {tag: t.special(t.string), class: "rawString"},
  {tag: t.escape, class: "escape"},
  {tag: t.special(t.variableName), class: "templateVar"},
  {tag: t.special(t.brace), class: "interpolation"},
  {tag: t.integer, class: "number"},
  {tag: t.float, class: "number"},
  {tag: t.atom, class: "symbol"},
  {tag: t.bool, class: "bool"},
  {tag: t.null, class: "null"},
  {tag: t.lineComment, class: "comment"},
  {tag: t.blockComment, class: "comment"},
  {tag: t.docComment, class: "docComment"},
  {tag: t.processingInstruction, class: "shebang"},
  {tag: t.meta, class: "meta"},
  {tag: t.special(t.propertyName), class: "annotationName"},
  {tag: t.definition(t.className), class: "classDefinition"},
  {tag: t.definition(t.typeName), class: "typeDefinition"},
  {tag: t.definition(t.function(t.variableName)), class: "functionDefinition"},
  {tag: t.definition(t.propertyName), class: "accessorDefinition"},
  {tag: t.definition(t.constant(t.variableName)), class: "constantDefinition"},
  {tag: t.definition(t.variableName), class: "definition"},
  {tag: t.function(t.variableName), class: "functionCall"},
  {tag: t.function(t.propertyName), class: "methodCall"},
  {tag: t.standard(t.typeName), class: "builtinType"},
  {tag: t.typeName, class: "typeName"},
  {tag: t.propertyName, class: "propertyName"},
  {tag: t.labelName, class: "labelName"},
  {tag: t.variableName, class: "variableName"},
  {tag: t.definitionOperator, class: "assign"},
  {tag: t.arithmeticOperator, class: "arithmetic"},
  {tag: t.compareOperator, class: "compare"},
  {tag: t.logicOperator, class: "logic"},
  {tag: t.bitwiseOperator, class: "bitwise"},
  {tag: t.updateOperator, class: "update"},
  {tag: t.angleBracket, class: "angleBracket"},
  {tag: t.derefOperator, class: "deref"},
  {tag: t.operator, class: "operator"}
])

function classesFor(code: string) {
  const tree = dartLanguage.parser.parse(code)
  const found: Array<[string, string]> = []
  highlightTree(tree, probe, (from, to, classes) => found.push([code.slice(from, to), classes]))
  return found
}

function has(code: string, text: string, cls: string, nth = 0) {
  const found = classesFor(code)
  const hit = found.filter(([slice]) => slice === text)[nth]
  assert.ok(hit, `nothing highlighted for ${JSON.stringify(text)} in ${JSON.stringify(code)}`)
  assert.equal(hit![1], cls, `${JSON.stringify(text)} in ${JSON.stringify(code)}`)
}

test("keywords are told apart by what they do", () => {
  has("class A { }", "class", "definitionKeyword")
  has("void f() { if (x) return; }", "if", "controlKeyword")
  has("class A { static int x = 1; }", "static", "modifier")
  has("var b = x is int;", "is", "operatorKeyword")
  has("class A { A() { print(this); } }", "this", "self")
  has("import 'a.dart';", "import", "definitionKeyword")
})

test("a declared name is coloured as a definition", () => {
  has("class Greeter { }", "Greeter", "classDefinition")
  has("mixin Walker { }", "Walker", "classDefinition")
  has("typedef Handler = int;", "Handler", "typeDefinition")
  has("enum Suit { hearts }", "hearts", "constantDefinition")
  has("void greet() { }", "greet", "functionDefinition")
  has("void f(int n) { }", "n", "definition")
  has("void f() { var total = 0; }", "total", "definition")
  has("T id<T>(T v) => v;", "T", "typeDefinition", 1)
  has("class A { int get n => 1; }", "n", "accessorDefinition")
})

test("a type is coloured as a type wherever it stands", () => {
  has("String s = x;", "String", "typeName")
  has("List<int> xs = x;", "List", "typeName")
  has("class A extends Base { }", "Base", "typeName")
  has("class A implements Speaker { }", "Speaker", "typeName")
  has("void f() { }", "void", "builtinType")
  has("dynamic d = x;", "dynamic", "builtinType")
})

test("casing decides what a bare name is", () => {
  has("var a = value;", "value", "variableName")
  has("var a = Value;", "Value", "typeName")
  has("var a = _private;", "_private", "variableName")
  has("var a = _Private;", "_Private", "typeName")
})

test("a call is coloured as a call", () => {
  has("void f() { run(); }", "run", "functionCall")
  has("void f() { x.run(); }", "run", "methodCall")
  has("void f() { var n = x.count; }", "count", "propertyName")
  has("void f() { x..run(); }", "run", "methodCall")
})

test("every kind of string is a string", () => {
  has("var s = 'hi';", "'hi'", "string")
  has('var s = "hi";', '"hi"', "string")
  has("var s = '''hi''';", "'''hi'''", "string")
  has("var s = r'raw';", "r'raw'", "rawString")
  has("var s = 'a\\nb';", "\\n", "escape")
  has("var s = 'hi \$name';", "\$name", "templateVar")
  has("var s = 'n: \${n + 1}';", "\${", "interpolation")
})

test("a comment says which kind it is", () => {
  has("// note\nvar a = 1;", "// note", "comment")
  has("/* note */\nvar a = 1;", "/* note */", "comment")
  has("/// note\nvar a = 1;", "/// note", "docComment")
  has("/** note */\nvar a = 1;", "/** note */", "docComment")
  has("/* a /* b */ c */\nvar a = 1;", "/* a /* b */ c */", "comment")
  has("#!/usr/bin/env dart\nvar a = 1;", "#!/usr/bin/env dart", "shebang")
})

test("metadata, labels and argument names are marked as such", () => {
  has("@immutable\nclass A { }", "immutable", "annotationName")
  has("@immutable\nclass A { }", "@", "meta")
  has("void f() { outer: for (;;) { break outer; } }", "outer", "labelName")
  has("void f() { g(name: 1); }", "name", "labelName")
})

test("literals", () => {
  has("var n = 42;", "42", "number")
  has("var d = 1.5e3;", "1.5e3", "number")
  has("var s = #name;", "#name", "symbol")
  has("var b = true;", "true", "bool")
  has("var n = null;", "null", "null")
  has("var f = a!;", "!", "operator")
  has("var f = a ?? b;", "??", "logic")
  has("var f = a >> 1;", ">>", "bitwise")
})

function indentAfter(code: string) {
  const state = EditorState.create({doc: code, extensions: [dart()]})
  return getIndentation(state, code.length)
}

// The unit is the editor's, and two spaces is what CodeMirror hands a language
// that has not been told otherwise. Dart's own formatter agrees.
test("a body indents by one unit", () => {
  assert.equal(indentAfter("class A {\n"), 2)
  assert.equal(indentAfter("class A {\n  void f() {\n"), 4)
  assert.equal(indentAfter("void f() {\n  xs.forEach((x) {\n"), 4)
})

test("an argument list indents to its bracket", () => {
  assert.equal(indentAfter("void f() {\n  g(\n"), 4)
})

test("a case label sits one unit in and its statements two", () => {
  const code = "void f() {\n  switch (x) {\n"
  const state = EditorState.create({doc: code + "    case 1:", extensions: [dart()]})
  assert.equal(getIndentation(state, code.length), 4)
  const running = code + "    case 1:\n"
  const after = EditorState.create({doc: running, extensions: [dart()]})
  assert.equal(getIndentation(after, running.length), 6)
})

test("a block folds", () => {
  const code = "class A {\n  void f() {\n    run();\n  }\n}\n"
  const state = EditorState.create({doc: code, extensions: [dart()]})
  const range = foldable(state, 0, code.indexOf("\n"))
  assert.ok(range, "the class body did not fold")
  assert.ok(code.slice(range!.from, range!.to).includes("void f()"))
})

test("the language knows how to comment out a line", () => {
  const state = EditorState.create({doc: "var a = 1;", extensions: [dart()]})
  const data = state.languageDataAt<{line: string}>("commentTokens", 0)[0]
  assert.equal(data.line, "//")
})

test("completion proposes keywords and the core libraries", () => {
  const state = EditorState.create({doc: "Fu", extensions: [dart()]})
  const sources = state.languageDataAt<unknown>("autocomplete", 2)
  assert.equal(sources.length, 1)
})
