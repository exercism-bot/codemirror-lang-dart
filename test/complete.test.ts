// These check which options completion offers at a given place in a file.
// A `|` in the code marks the cursor.

import {test} from "node:test"
import assert from "node:assert"
import {dart} from "../dist/index.js"
import {EditorState} from "@codemirror/state"
import {ensureSyntaxTree} from "@codemirror/language"
import {CompletionContext} from "@codemirror/autocomplete"
import type {CompletionResult, CompletionSource} from "@codemirror/autocomplete"

function complete(code: string, explicit = true): string[] {
  const pos = code.indexOf("|")
  const doc = code.slice(0, pos) + code.slice(pos + 1)
  const state = EditorState.create({doc, extensions: [dart()]})
  // EditorState.create only parses for a short time. Finish the parse, so a
  // busy machine never hands the source a half-built tree.
  ensureSyntaxTree(state, state.doc.length, 1e9)
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos)
  const labels: string[] = []
  for (const source of sources) {
    const result = source(new CompletionContext(state, pos, explicit)) as CompletionResult | null
    if (result) labels.push(...result.options.map(o => o.label))
  }
  return labels
}

function offers(code: string, ...labels: string[]) {
  const got = complete(code)
  for (const label of labels) assert.ok(got.includes(label), `${label} offered in ${JSON.stringify(code)}`)
}

function omits(code: string, ...labels: string[]) {
  const got = complete(code)
  for (const label of labels) assert.ok(!got.includes(label), `${label} not offered in ${JSON.stringify(code)}`)
}

test("keywords, core types, functions and snippets", () => {
  offers("void main() { | }", "return", "final", "String", "List", "print", "for", "if", "try")
  offers("|", "class", "main", "import", "enum")
})

test("top-level declarations are offered everywhere in the file", () => {
  const code = "int total = 0;\nclass Counter {}\nenum Suit { hearts }\nvoid main() { | }\nString greet(String n) => n;"
  offers(code, "total", "Counter", "Suit", "main", "greet")
})

test("parameters are offered only inside their function", () => {
  offers("int twice(int value) { return | }", "value", "twice")
  omits("int twice(int value) => value;\nvoid other() { | }", "value")
  offers("int twice(int value) => |;", "value")
})

test("a local variable is offered after its declaration and not before", () => {
  offers("void f() { var count = 1; | }", "count")
  omits("void f() { | var count = 1; }", "count")
  omits("void f() { { var inner = 1; } | }", "inner")
})

test("class members are offered inside the class", () => {
  const code = "class Robot {\n  final String name;\n  Robot(this.name);\n  int get size => 1;\n  void reset() { | }\n}"
  offers(code, "name", "size", "reset", "Robot")
  omits("class Robot { int size = 1; }\nvoid f() { | }", "size")
})

test("a class is offered as a class, not as its constructor", () => {
  const code = "class Robot { Robot(); void f() { | } }"
  const state = complete(code)
  assert.equal(state.filter(l => l == "Robot").length, 1)
})

test("enum values are offered inside the enum", () => {
  offers("enum Color { red, green; bool get warm => this == | ; }", "red", "green")
})

test("type parameters are offered inside their declaration", () => {
  offers("class Box<T> { T? value; | }", "T")
  offers("T first<T>(List<T> xs) { | }", "T", "xs")
  omits("T first<T>(List<T> xs) => xs[0];\nvoid f() { | }", "xs")
})

test("loop, catch and pattern variables stay in their own scope", () => {
  offers("void f(List<int> xs) { for (final x in xs) { | } }", "x", "xs")
  offers("void f() { for (var i = 0; i < 3; i++) { | } }", "i")
  omits("void f(List<int> xs) { for (final x in xs) {} | }", "x")
  offers("void f() { try {} catch (e, st) { | } }", "e", "st")
  offers("void f(Object o) { if (o case int n) { | } }", "n")
  offers("int f(Object o) => switch (o) { int n => |, _ => 0 };", "n")
  offers("void f(Object o) { switch (o) { case int n: | } }", "n")
  offers("void f() { var (a, b) = (1, 2); | }", "a", "b")
})

test("lambda parameters are offered inside the lambda only", () => {
  offers("void f(List<int> xs) { xs.map((item) => |); }", "item", "xs")
  omits("void f(List<int> xs) { xs.map((item) => item); | }", "item")
})

test("import prefixes are offered", () => {
  offers("import 'dart:math' as math;\nvoid f() { | }", "math")
})

test("a dot offers members and no local names or keywords", () => {
  const got = complete("void f(List<int> xs) { xs.| }")
  assert.ok(got.includes("map"))
  assert.ok(got.includes("length"))
  assert.ok(!got.includes("xs"))
  assert.ok(!got.includes("return"))
  offers("void f(String? s) { s?.| }", "length")
  offers("void f(List<int> xs) { xs..| }", "add")
})

test("a spread is not a member access", () => {
  offers("void f(List<int> xs) { var ys = [...|]; }", "xs")
})

test("nothing is offered inside strings or comments", () => {
  assert.deepEqual(complete("void f() { print('hel|'); }"), [])
  assert.deepEqual(complete("void f() { // a com|\n}"), [])
  assert.deepEqual(complete("/* bl|ock */"), [])
  assert.deepEqual(complete("/// do|c\nvoid f() {}"), [])
})

test("names are offered inside an interpolation", () => {
  offers("void f(String name) { print('hi ${na|}'); }", "name")
})

test("nothing is offered for the name being declared", () => {
  assert.deepEqual(complete("void f() { var cou| = 1; }"), [])
})

test("nothing pops up unasked with no word typed", () => {
  assert.deepEqual(complete("void f() { | }", false), [])
  assert.ok(complete("void f() { re| }", false).includes("return"))
})

test("names taken apart by a pattern declaration are offered", () => {
  offers("void f(p) { final Point(:x, y: yy) = p; | }", "x", "yy")
  offers("void f(pairs) { for (var (a, b) in pairs) { | } }", "a", "b")
})
