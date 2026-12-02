---
tgs: "0.8"
schemas:
  Person:
    properties:
      name: text
    edges:
      worksAt: [Company, Organisation]
      knows:
    elements:
      role:
        type: Duty
        description: A role the person holds.
  Company:
    properties:
      name: text
edgeTypes:
  knows:
    from: Person
    to: [Person, Persn]
  employs:
    from: Company
    to: Person
---
`Organisation`, `Persn` and `Duty` are not declared. Each is reported as `unknown-type` and kept, so `worksAt` still accepts a Company.
