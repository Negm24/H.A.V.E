# AutoPharm decision intake

Use this file during business meetings to turn approved decisions into bounded implementation prompts for GPT-6.2 Sol. The meeting assistant owns the readiness judgment. Negm - Business Meetings records approved decisions and sends ready implementation prompts to Dalatony - Programmer on request or automatically. Select the model effort for the task. External Helper handles external-provider matters.

## Current intake

## How to maintain the intake

- Automatically update this file in the same meeting turn whenever the owner asks for a fix or modification, or agrees to a new feature or change. An explicit request counts as approval of the stated outcome. Keep unresolved proposals in the meeting chat and follow the owner's direction on implementation or handoff.

- Keep this file for approved changes only. Add a decision when the owner requests the change, confirms the rule or explicitly delegates the choice. Record the date, the affected users or system, and the agreed behavior in plain language.
- Group related decisions around one observable outcome. After each approval, check whether that outcome can be delivered independently. One complete rule can be enough. Several unrelated approvals can wait for separate increments.
- Mark a group **Ready** when Sol can identify the scope, implement the approved behavior, and demonstrate success without guessing a material business rule. Check relevant exceptions and dependencies against the current project. Leave ordinary implementation choices to Sol.
- If an unresolved choice would change the outcome, keep only the approved scope here and raise the question in the meeting. If it affects only later work, discuss it in the meeting and proceed with the ready scope.
- Send each ready increment once. Record the destination with the queued scope. After verification, remove only the completed decision text. Preserve pending items, new decisions, this file and its workflow instructions.

## Sol handoff format

Give the increment a descriptive title. State the intended outcome, approved rules, relevant project entry points, known dependencies, and boundaries. Include observable acceptance checks for the normal path and any material exceptions. Ask Sol to implement through the affected entry points, verify the checks, and report results and remaining gaps.
