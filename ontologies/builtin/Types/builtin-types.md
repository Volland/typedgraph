---
tgs: "0.8"
schemas:
  Section:
    description: A section of a lat.md file, from its heading to the next heading of the same or a higher level. tg makes one for every heading; a file's frontmatter types label every section below its title too.
    properties:
      section: {kind: text, required: true, description: "The section id, such as lat.md/auth#Tokens#Expiry."}
      file: {kind: text, required: true, description: "The project-relative path of the file it is in."}
      depth: {kind: number, required: true, description: "The heading level, 1 for the file's title."}
      startLine: {kind: number, required: true, description: "The line of its heading."}
      endLine: {kind: number, required: true, description: "Its last line."}
      summary: {kind: text, description: "Its leading paragraph, shown in search results."}
    visualization: {color: "#64748b", shape: round-rectangle}
  CodeFile:
    description: A source file that a doc links to or that holds a @lat or @tg annotation. tg makes one when the code layer is on.
    properties:
      lang: {kind: text, description: "The language tg read it as, such as typescript or python; empty when it does not know the file's extension."}
      lines: {kind: number, required: true, description: "How many lines it has."}
    visualization: {color: "#78716c", shape: rectangle}
  CodeSymbol:
    description: A declaration in a source file, such as a function, class or method, that a doc links to or that an annotation sits above. A member brings its class along.
    properties:
      name: {kind: text, required: true, description: "The symbol's own name."}
      kind: {kind: text, required: true, description: "What it is, such as function, class, method, const, type, interface, enum, struct, trait or module."}
      lang: {kind: text, required: true, description: "The language of its file."}
      path: {kind: text, required: true, description: "The project-relative path of its file."}
      symbol: {kind: text, required: true, description: "Its path inside the file, such as App#listen for a method."}
      lines: {kind: text, required: true, description: "Its line range, such as 12-40."}
      startLine: {kind: number, required: true, description: "Its first line."}
      endLine: {kind: number, required: true, description: "Its last line."}
      signature: {kind: text, description: "Its declaration line."}
    visualization: {color: "#a8a29e", shape: rectangle}
  Element:
    description: "An XML element in a section, such as <option id=\"redis\">, that has an id or that the ontology declares as a node. Its attributes become properties as well; the ones below are the ones tg sets itself."
    properties:
      tag: {kind: text, required: true, description: "The element's tag name."}
      element: {kind: text, required: true, description: "Its address, such as lat.md/decisions#^redis; elements without an id are numbered by tag."}
      file: {kind: text, required: true, description: "The project-relative path of the file it is in."}
      line: {kind: number, required: true, description: "The line of its opening tag."}
      endLine: {kind: number, required: true, description: "The line of its closing tag."}
      text: {kind: text, description: "Its text, cut short when long."}
      owner: {kind: text, required: true, description: "The id of the section, spec node or element it is in."}
      title: {kind: text, required: true, description: "Its title attribute, else its id, else its tag."}
      description: {kind: text, description: "The description its declaration gives."}
    visualization: {color: "#94a3b8", shape: ellipse}
edgeTypes:
  contains:
    description: "Holds the target directly: a section its child sections and elements, an element the elements nested in it, a code file its top-level symbols, a class its members, a spec requirement its scenarios. tg derives it from structure; nobody writes it."
  references:
    description: "A plain link that no typed edge names: a wiki link in a section or element, or a bare @lat or @tg annotation on a code file or symbol. tg derives it; write a typed edge instead when the relation has a name."
    from: [Section, Element, CodeFile, CodeSymbol]
---
The types and edge types tg gives the nodes it makes itself, written out as a schema so they can be read, exported and queried like any other. tg counts `Section`, `CodeFile`, `CodeSymbol` and `Element` as declared whether or not this file is in `Types/`, so a project needs it only to see their properties, to export them to SHACL or to check notes it types with them by hand.

The required properties are the ones tg always sets. `contains` leaves its ends open because spec requirements and scenarios, which other ontologies declare, contain things too; `references` starts at any of the four built-in types, since code annotations link too, and ends anywhere a link resolves. Your own types belong in your own schema note, not here.
