# AutoPharm host agent

Node 24, Docker Desktop and the existing Compose project are required. No npm
dependencies, inbound port, Docker socket mount or database credential is used.
The browser never receives this agent's token or Docker access.

Create ignored `development/host-agent.local.json`:

```json
{
  "backendUrl": "http://127.0.0.1:8000",
  "token": "GENERATE_A_PRIVATE_RANDOM_VALUE_AT_LEAST_32_CHARACTERS",
  "projectRoot": "D:\\Projects\\AutoPharm",
  "projectName": "autopharm",
  "journalPath": "D:\\Projects\\AutoPharm\\development\\host-agent-state.json"
}
```

Set the same private token in backend `HOST_AGENT_TOKEN`. Keep configuration and
journal readable/writable only by the local operating-system account. Launch with
`node infrastructure/host-agent/agent.mjs development/host-agent.local.json` or the
hidden-window PowerShell helper. To enable automatic startup for the current
Windows account, run `infrastructure/host-agent/register-host-agent.ps1`. It
registers and starts **AutoPharm Host Monitoring** at sign-in and retries an idle
task every minute while the account is signed in. Task Scheduler ignores the
trigger while an instance is running, and the agent lock protects against
duplicate launches. Connection changes
are logged to ignored `development/host-agent.local.log` with one rotated copy.
Registration builds the windowless launcher with the Windows .NET Framework
compiler. The task waits for the monitor and returns its exit status to
Task Scheduler.

Start/Stop/Restart target existing labelled AutoPharm app containers only. No
build, delete, prune, volume, shell, database, Redis, backend or Admin operation is
accepted. Mutations address exactly one freshly discovered container ID after
checking project/service labels. Project-labelled Docker inventory is used for read-only discovery,
so starting an app never starts protected dependencies. Stop and Restart request cooperative indefinite Docker termination;
the agent stops waiting after its bounded CLI timeout without force-killing a
container. Unconfirmed operations are UNKNOWN, not retried automatically.

One authenticated loopback WebSocket carries snapshots, job claims, and
results. The backend signals saved jobs after commit. Reconnection reads the
durable queue and reconciles the journal. Idle sampling does not poll for
claims. Overview and Technical Health open a viewer lease and request a fresh
reading. The agent samples every 2.5 seconds with a live viewer and every 30
seconds otherwise. Close the view or hide the tab to release its lease.
Admin displays the latest sample time to the second, separately from historical
averages. A viewer lease never outlives the Owner session, and renewing a lease
does not extend that session.

The journal stores job IDs, service/action, before-start container identity/time,
and outcome. An interrupted intent is reported UNKNOWN after reconnect. Stop/Start
may resolve from their observed end state. Restart requires a later StartedAt on
the same container. Uncertainty blocks another service command and Kiosk access.
A lost claim with no durable intent is safely failed without executing it.
A repeated job ID never executes twice. A damaged or unwritable journal disables
actions. Do not erase it to retry a Restart.
Inspect current service state and submit a new explicitly confirmed action.

Journal continuity is persisted with the entries. A missing journal starts
untrusted: first boot may establish a baseline only if the backend has no
unresolved commands. With outstanding work, missing history produces UNKNOWN,
never a claim of non-execution; new control claims remain disabled. A corrupt
journal is preserved for investigation while host monitoring continues.

Windows host CPU is normalised across host cores. Docker CPU uses Docker's
per-core percentage and may exceed 100%. Memory limits reported by Docker are
container/VM limits and are not the physical Windows RAM total.
Overview and Technical Health list all discovered AutoPharm Compose containers,
including stopped containers. If Docker inventory becomes unavailable, the agent
continues reporting host measurements and marks the last known containers unknown.

Tests: `node --test infrastructure/host-agent/agent.test.mjs`. Tests use a fake
Docker runner; they never stop or restart the user's services.
