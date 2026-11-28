import {syntaxTree} from "@codemirror/language"
import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  completeFromList,
  snippetCompletion as snip
} from "@codemirror/autocomplete"
import {SyntaxNode} from "@lezer/common"

const keywords = (
  "abstract as assert async await base break case catch class const continue " +
  "covariant default deferred do dynamic else enum export extends extension " +
  "external factory false final finally for get hide if implements import in " +
  "interface is late library mixin new null on operator part required rethrow " +
  "return sealed set show static super switch sync this throw true try typedef " +
  "var void when while with yield"
)
  .split(" ")
  .map(label => ({label, type: "keyword"}))

// The corner of the core libraries somebody reaches for without looking it up,
// which is the half worth proposing.
const types = [
  "Object", "Never", "Null", "bool", "int", "double", "num", "String",
  "Runes", "Symbol", "List", "Set", "Map", "MapEntry", "Iterable", "Iterator",
  "Record", "Function", "Future", "Stream", "FutureOr", "Completer", "Timer",
  "Duration", "DateTime", "StringBuffer", "RegExp", "Match", "Uri", "Comparable",
  "Comparator", "Exception", "Error", "StateError", "ArgumentError",
  "RangeError", "FormatException", "UnimplementedError",
  "UnsupportedError", "StackTrace", "Type", "Expando", "Enum", "BigInt"
].map(label => ({label, type: "type"}))

const functions = ["print", "identical", "identityHashCode"].map(label => ({
  label,
  type: "function"
}))

// Members of the core types. These are offered after a dot, where the type of
// the value on the left is unknown, so the list stays to the common ones.
const members = [
  "toString", "hashCode", "runtimeType",
  "noSuchMethod", "length", "isEmpty", "isNotEmpty", "first", "last", "single",
  "map", "where", "expand", "fold", "reduce", "forEach", "any", "every",
  "contains", "elementAt", "take", "takeWhile", "skip", "skipWhile", "toList",
  "toSet", "join", "cast", "whereType", "followedBy", "firstWhere",
  "lastWhere", "singleWhere", "indexOf", "sublist", "add", "addAll", "insert",
  "remove", "removeAt", "removeWhere", "clear", "sort", "shuffle", "reversed",
  "keys", "values", "entries", "containsKey", "containsValue", "putIfAbsent",
  "update", "then", "catchError", "whenComplete", "wait", "delayed", "value",
  "listen", "asyncMap", "substring", "split", "replaceAll", "replaceFirst",
  "trim", "toLowerCase", "toUpperCase", "startsWith", "endsWith", "padLeft",
  "padRight", "codeUnitAt", "codeUnits", "runes", "parse", "tryParse", "abs",
  "round", "floor", "ceil", "clamp", "toInt", "toDouble", "toStringAsFixed",
  "isEven", "isOdd", "sign", "compareTo", "generate", "filled", "from", "of",
  "fromCharCode", "fromCharCodes", "indexWhere", "lastIndexOf", "fillRange",
  "getRange", "setRange", "removeLast", "asMap", "retainWhere", "toRadixString",
  "remainder", "pow", "max", "min", "sqrt", "pi"
].map(label => ({label, type: "method"}))

/// Snippets for the constructs a Dart file is made of.
export const snippets: readonly Completion[] = [
  snip("void main() {\n\t${}\n}", {label: "main", detail: "function", type: "keyword"}),
  snip("${void} ${name}(${}) {\n\t${}\n}", {label: "fun", detail: "definition", type: "keyword"}),
  snip("${int} ${name}(${}) => ${};", {label: "fun", detail: "arrow function", type: "keyword"}),
  snip("class ${Name} {\n\t${}\n}", {label: "class", detail: "definition", type: "keyword"}),
  snip("class ${Name} extends ${Base} {\n\t${}\n}", {label: "class", detail: "extends", type: "keyword"}),
  snip("abstract class ${Name} {\n\t${}\n}", {label: "abstract", detail: "class", type: "keyword"}),
  snip("sealed class ${Name} {}", {label: "sealed", detail: "class", type: "keyword"}),
  snip("mixin ${Name} {\n\t${}\n}", {label: "mixin", detail: "definition", type: "keyword"}),
  snip("enum ${Name} { ${a}, ${b} }", {label: "enum", detail: "definition", type: "keyword"}),
  snip("extension ${Name} on ${Type} {\n\t${}\n}", {label: "extension", detail: "definition", type: "keyword"}),
  snip("typedef ${Name} = ${};", {label: "typedef", detail: "definition", type: "keyword"}),
  snip("${Type} get ${name} => ${};", {label: "get", detail: "getter", type: "keyword"}),
  snip("if (${}) {\n\t${}\n}", {label: "if", detail: "block", type: "keyword"}),
  snip("if (${}) {\n\t${}\n} else {\n\t${}\n}", {label: "if", detail: "/ else block", type: "keyword"}),
  snip("if (${value} case ${pattern}) {\n\t${}\n}", {label: "if", detail: "case", type: "keyword"}),
  snip("for (var ${i} = 0; ${i} < ${end}; ${i}++) {\n\t${}\n}", {label: "for", detail: "loop", type: "keyword"}),
  snip("for (final ${item} in ${items}) {\n\t${}\n}", {label: "for", detail: "in loop", type: "keyword"}),
  snip("while (${}) {\n\t${}\n}", {label: "while", detail: "loop", type: "keyword"}),
  snip("do {\n\t${}\n} while (${});", {label: "do", detail: "loop", type: "keyword"}),
  snip("switch (${}) {\n\tcase ${}:\n\t\t${}\n}", {label: "switch", detail: "statement", type: "keyword"}),
  snip("switch (${}) {\n\t${} => ${},\n}", {label: "switch", detail: "expression", type: "keyword"}),
  snip("try {\n\t${}\n} catch (${e}) {\n\t${}\n}", {label: "try", detail: "/ catch block", type: "keyword"}),
  snip("try {\n\t${}\n} on ${Exception} catch (${e}) {\n\t${}\n}", {label: "try", detail: "/ on block", type: "keyword"}),
  snip("throw ArgumentError(${});", {label: "throw", detail: "ArgumentError", type: "keyword"}),
  snip("import '${}';", {label: "import", detail: "directive", type: "keyword"})
]

// Nodes that open a scope of their own. Walking an outer scope, the walker
// takes the name such a node declares and leaves its insides alone, so the
// parameters of one function are never offered in another.
const scopeNodes = new Set([
  "ClassDeclaration", "MixinDeclaration", "EnumDeclaration", "ExtensionDeclaration",
  "ExtensionTypeDeclaration", "TypedefDeclaration", "FunctionDeclaration",
  "LocalFunction", "GetterDeclaration", "SetterDeclaration", "OperatorDeclaration",
  "FunctionExpression", "Block", "ClassBody", "EnumBody", "ArrowBody",
  "ForStatement", "ForElement", "CatchClause", "OnCatch", "SwitchBlock",
  "SwitchArms", "SwitchCase", "SwitchArm", "IfStatement", "IfElement"
])

// The scopes that declare a name of their own in the scope around them.
const declarations = new Set([
  "ClassDeclaration", "MixinDeclaration", "EnumDeclaration", "ExtensionDeclaration",
  "ExtensionTypeDeclaration", "TypedefDeclaration", "FunctionDeclaration",
  "LocalFunction", "GetterDeclaration", "SetterDeclaration"
])

// In these, a name declared further down is not yet in scope.
const ordered = new Set(["Block", "SwitchCase"])

function kindOf(def: SyntaxNode): string {
  switch (def.parent?.name) {
    case "ClassDeclaration": case "MixinDeclaration": case "ExtensionDeclaration":
    case "ExtensionTypeDeclaration":
      return "class"
    case "EnumDeclaration": return "enum"
    case "TypedefDeclaration": case "TypeParameter": return "type"
    case "FunctionDeclaration": case "LocalFunction": return "function"
    case "GetterDeclaration": case "SetterDeclaration": return "property"
    case "EnumConstant": return "constant"
    case "ImportDirective": return "namespace"
    default: return "variable"
  }
}

type Found = Map<string, Completion>

function add(def: SyntaxNode, doc: string, found: Found) {
  const label = doc.slice(def.from, def.to)
  const type = kindOf(def)
  const known = found.get(label)
  // A constructor has its class's name, and the class is the better answer.
  if (known && !(type == "class" && known.type == "function")) return
  found.set(label, {label, type})
}

// Takes the names a node declares into the scope around it.
//
// After `var` or `final`, the grammar reads the bare names in a pattern as
// constants, so `var (a, b) = pair;` holds two ConstantRefs. In that position
// (`binding`) a ConstantRef that is a single name declares that name.
function gather(
  node: SyntaxNode, doc: string, pos: number, limit: number, found: Found, binding = false
) {
  for (let ch = node.firstChild; ch; ch = ch.nextSibling) {
    if (ch.from >= limit) break
    const name = binding && ch.name == "ConstantRef" && ch.firstChild
    if (name && name.name == "Identifier" && !name.nextSibling) {
      if (name.to < pos || name.from > pos) add(name, doc, found)
    } else if (ch.name == "Definition") {
      if (ch.to < pos || ch.from > pos) add(ch, doc, found)
    } else if (scopeNodes.has(ch.name)) {
      const own = declarations.has(ch.name) ? ch.getChild("Definition") : null
      if (own && (own.to < pos || own.from > pos)) add(own, doc, found)
    } else if (ch.name == "ConstructorName" || ch.name == "NewConstructorName") {
      // A named constructor's name is reached through its class.
    } else if (
      ch.name == "ParameterList" &&
      /^(Parameter|FieldFormal|SuperFormal)$/.test(node.name)
    ) {
      // The parameters of a parameter that is itself a function.
    } else if (ch.firstChild) {
      gather(ch, doc, pos, limit, found, binding || ch.name == "PatternDeclaration")
    }
  }
}

/// Completes the names declared in the file that are in scope at the cursor:
/// classes, functions, fields, variables, parameters, type parameters, enum
/// values, import prefixes and the variables a pattern binds.
export function localCompletions(context: CompletionContext, node: SyntaxNode): Completion[] {
  const doc = context.state.doc.toString()
  const pos = context.pos
  const found: Found = new Map()
  for (let scope: SyntaxNode | null = node; scope; scope = scope.parent) {
    if (scope.name != "SourceFile" && !scopeNodes.has(scope.name)) continue
    if (scope.name == "SwitchBlock") {
      // The tree ends a case at its last statement, but its variables stay in
      // scope up to the next case. So whitespace after `case int n:` still
      // sees `n`.
      const cases = scope.getChildren("SwitchCase").filter(c => c.to <= pos)
      const last = cases[cases.length - 1]
      const next = last?.nextSibling
      if (last && (!next || next.from >= pos)) gather(last, doc, pos, pos, found)
    }
    const binding = /^For(Statement|Element)$/.test(scope.name)
    gather(scope, doc, pos, ordered.has(scope.name) ? pos : scope.to, found, binding)
  }
  return [...found.values()]
}

const dontComplete = new Set([
  "String", "RawString", "LineComment", "BlockComment", "DocComment",
  "Definition", "ArgumentName", "PatternFieldName", "Label", "AnnotationName",
  "SymbolLiteral", "IntegerLiteral", "FloatLiteral"
])

const globals = completeFromList([...keywords, ...types, ...functions, ...snippets])
const memberSource = completeFromList(members)

/// Completion for Dart. After a dot it offers the common members of the core
/// types. Elsewhere it offers keywords, snippets, the core types and the
/// names in scope. Inside strings and comments it offers nothing, though it
/// does work inside a `${}` interpolation.
export const dartCompletion: CompletionSource = context => {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1)
  for (let n: SyntaxNode | null = inner; n; n = n.parent) {
    if (n.name == "Interpolation") break
    if (dontComplete.has(n.name)) return null
  }
  const word = context.matchBefore(/[\w$]*/)!
  // A spread (`...xs`) is not a member access, though it ends in a dot.
  const dots = /(\.+)\s*$/.exec(context.state.sliceDoc(Math.max(0, word.from - 20), word.from))
  if (dots && dots[1].length < 3) return memberSource(context) as CompletionResult | null
  if (word.from == word.to && !context.explicit) return null
  const result = globals(context) as CompletionResult | null
  const locals = localCompletions(context, inner)
  return {
    from: word.from,
    options: [...locals, ...(result ? result.options : [])],
    validFor: /^[\w$]*$/
  }
}
