import {parser} from "./parser.js"
import {
  LRLanguage,
  LanguageSupport,
  indentNodeProp,
  foldNodeProp,
  foldInside,
  delimitedIndent
} from "@codemirror/language"
import {styleTags, tags as t} from "@lezer/highlight"
import {dartCompletion} from "./complete"

const braced =
  "Block ClassBody EnumBody SwitchArms SetOrMapLiteral " +
  "NamedParameters NamedRecordFields MapPattern"

const bracketed =
  "ParameterList ArgumentList ParenthesizedExpression RecordExpression " +
  "RecordType RecordPattern ObjectPattern ParenthesizedPattern Representation"

const squared = "ListLiteral IndexAccess OptionalParameters ListPattern"

export const dartLanguage = LRLanguage.define({
  name: "dart",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        [braced]: delimitedIndent({closing: "}"}),
        [bracketed]: delimitedIndent({closing: ")"}),
        [squared]: delimitedIndent({closing: "]"}),
        "TypeArguments TypeParameters": delimitedIndent({closing: ">"}),
        // A case label sits one unit inside the block and its statements sit
        // two, and the line being typed is what says which of the two is
        // wanted. @codemirror/lang-java answers it the same way.
        SwitchBlock: context => {
          const after = context.textAfter
          const closed = /^\s*\}/.test(after)
          const label = /^\s*(case\b|default\b)/.test(after)
          return context.baseIndent + (closed ? 0 : label ? 1 : 2) * context.unit
        },
        BlockComment: () => null
      }),
      foldNodeProp.add({
        [braced]: foldInside,
        SwitchBlock: foldInside,
        [bracketed]: foldInside,
        [squared]: foldInside,
        "BlockComment DocComment": foldInside
      }),
      styleTags({
        "library import export part of show hide deferred": t.definitionKeyword,
        "class mixin enum extension typedef type": t.definitionKeyword,
        "var Var get set operator factory": t.definitionKeyword,
        "if else for while do switch case default break continue return":
          t.controlKeyword,
        "try catch finally throw rethrow yield await": t.controlKeyword,
        "in when": t.controlKeyword,
        "abstract static external covariant late required const final":
          t.modifier,
        "base sealed interface implements extends with on augment native":
          t.modifier,
        "async sync": t.modifier,
        "is as": t.operatorKeyword,
        "new assert": t.operatorKeyword,
        "this super": t.self,
        null: t.null,
        Boolean: t.bool,
        "VoidType DynamicType": t.standard(t.typeName),
        IntegerLiteral: t.integer,
        FloatLiteral: t.float,
        // A node's own tag does not reach the tokens under it, so the pieces
        // a string is cut into are named here beside the string itself.
        String: t.string,
        "SqStart SqContent SqEnd DqStart DqContent DqEnd": t.string,
        "SqqStart SqqContent SqqEnd DqqStart DqqContent DqqEnd": t.string,
        RawString: t.special(t.string),
        SymbolLiteral: t.atom,
        Escape: t.escape,
        TemplateVar: t.special(t.variableName),
        InterpolationOpen: t.special(t.brace),
        "Interpolation/}": t.special(t.brace),
        Shebang: t.processingInstruction,
        LineComment: t.lineComment,
        BlockComment: t.blockComment,
        DocComment: t.docComment,
        Metadata: t.meta,
        "AnnotationName!": t.special(t.propertyName),
        TypeName: t.typeName,
        FunctionKeyword: t.standard(t.typeName),
        Wildcard: t.separator,
        "ClassDeclaration/Definition MixinDeclaration/Definition": t.definition(
          t.className
        ),
        "EnumDeclaration/Definition ExtensionDeclaration/Definition":
          t.definition(t.className),
        "ExtensionTypeDeclaration/Definition TypedefDeclaration/Definition":
          t.definition(t.typeName),
        "TypeParameter/Definition": t.definition(t.typeName),
        "EnumConstant/Definition": t.definition(t.constant(t.variableName)),
        "FunctionDeclaration/Definition ConstructorName/Definition": t.definition(
          t.function(t.variableName)
        ),
        "NewConstructorName/Definition": t.definition(t.function(t.variableName)),
        "LocalFunction/Definition": t.definition(t.function(t.variableName)),
        "GetterDeclaration/Definition SetterDeclaration/Definition":
          t.definition(t.propertyName),
        "Parameter/Definition FieldFormal/Definition SuperFormal/Definition":
          t.definition(t.variableName),
        "CatchParameters/Definition": t.definition(t.variableName),
        Definition: t.definition(t.variableName),
        "Invocation/Identifier": t.function(t.variableName),
        "Invocation/MemberAccess/PropertyName": t.function(t.propertyName),
        "Invocation/ConditionalAccess/PropertyName": t.function(t.propertyName),
        "Invocation/CascadeAccess/PropertyName": t.function(t.propertyName),
        PropertyName: t.propertyName,
        "ArgumentName PatternFieldName": t.labelName,
        Label: t.labelName,
        Identifier: t.variableName,
        // Each of these wraps the characters it is made of, so it takes the
        // whole node and stops, rather than leaving the operator itself bare.
        "ArithOp!": t.arithmeticOperator,
        "LogicOp!": t.logicOperator,
        "CompareOp!": t.compareOperator,
        "BitOp!": t.bitwiseOperator,
        UpdateOp: t.updateOperator,
        AssignOp: t.definitionOperator,
        "=": t.definitionOperator,
        "=>": t.definitionOperator,
        "Star!": t.modifier,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
        "< >": t.angleBracket,
        ". ?. .. ?..": t.derefOperator,
        "... ...?": t.operator,
        "? ??": t.operator,
        "NullAssert/LogicOp! NullCheckPattern/LogicOp!": t.operator,
        "@": t.meta,
        ", ;": t.separator,
        ":": t.punctuation
      })
    ]
  }),
  languageData: {
    commentTokens: {line: "//", block: {open: "/*", close: "*/"}},
    closeBrackets: {brackets: ["(", "[", "{", "'", '"']},
    indentOnInput: /^\s*(?:case |default:|[}\])])$/
  }
})

/// Dart language support, with completion for keywords, snippets, the core
/// libraries and the names declared in the file.
export function dart() {
  return new LanguageSupport(dartLanguage, [
    dartLanguage.data.of({autocomplete: dartCompletion})
  ])
}

export {parser, dartCompletion}
export {localCompletions, snippets} from "./complete"
