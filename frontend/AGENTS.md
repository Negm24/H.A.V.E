# Frontend working instructions

- Read CODEX.md before frontend changes.
- For planned increments, read the applicable handoff in ../DECISION-INTAKE.md.
- Before kiosk changes, also read kiosk/kiosk-requirements.md. Update its kiosk decisions
  whenever behavior/design changes; refresh its full project snapshot whenever 01-requirements.md changes.
- Before Hub changes, also read hub/hub-requirements.md. Maintain its Hub decisions
  and full requirements snapshot using the same rules as the kiosk document.
- Implement only the requested increment.
- Keep app-to-shared dependencies one-way. Never import another app.
- Preserve backend contracts; inspect backend/AUTH_GUIDE.md and the current OpenAPI schema.
- Keep device credentials and other secrets out of browser code and VITE_* variables.
- Do not delete or modify the old root kiosk/ folder as part of the foundation.
- Run typecheck, unit tests, independent builds, and browser smoke tests for affected apps.
- Update README.md and the affected app requirements when commands or decisions change.
