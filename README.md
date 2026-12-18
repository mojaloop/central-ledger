# central-ledger

[![Git Commit](https://img.shields.io/github/last-commit/mojaloop/central-ledger.svg?style=flat)](https://github.com/mojaloop/central-ledger/commits/main)
[![Git Releases](https://img.shields.io/github/release/mojaloop/central-ledger.svg?style=flat)](https://github.com/mojaloop/central-ledger/releases)
[![Docker pulls](https://img.shields.io/docker/pulls/mojaloop/central-ledger.svg?style=flat)](https://hub.docker.com/r/mojaloop/central-ledger)
[![CircleCI](https://circleci.com/gh/mojaloop/central-ledger.svg?style=svg)](https://app.circleci.com/pipelines/github/mojaloop/central-ledger)

The central ledger is a series of services that facilitate clearing and settlement of transfers between DFSPs, including the following functions:

- Brokering real-time messaging for funds clearing
- Maintaining net positions for a deferred net settlement
- Propagating scheme-level and off-transfer fees

The following documentation represents the services, APIs and endpoints responsible for various ledger functions.

## Contents

- [central-ledger](#central-ledger)
  - [Contents](#contents)
  - [Running Locally](#running-locally)
  - [Configuration](#configuration)
    - [Environment variables](#environment-variables)
  - [API](#api)
  - [Logging](#logging)
  - [Tests](#tests)
  - [Development environment](#development-environment)
  - [Auditing Dependencies](#auditing-dependencies)
  - [Container Scans](#container-scans)
  - [Releases](#releases)
    - [What is published](#what-is-published)
    - [Running the settlement service from the image](#running-the-settlement-service-from-the-image)
    - [Coming from mojaloop/central-settlement v17](#coming-from-mojaloopcentral-settlement-v17)
    - [Publishing a snapshot](#publishing-a-snapshot)
    - [Verifying an image](#verifying-an-image)
    - [Potential problems](#potential-problems)

## Docker Image

### Official Packaged Release

This package is available as a pre-built docker image on Docker Hub: [https://hub.docker.com/r/mojaloop/central-ledger](https://hub.docker.com/r/mojaloop/central-ledger)

The settlement service runs from this image too. `mojaloop/central-settlement` is no longer published.
See [Releases](#releases).

### Build from Source

You can also build it directly from source: [https://github.com/mojaloop/central-ledger](https://github.com/mojaloop/central-ledger)

However, take note of the default argument in the [Dockerfile](./Dockerfile) for `NODE_VERSION`:

```dockerfile
ARG NODE_VERSION=lts-alpine
```

It is recommend that you set the `NODE_VERSION` argument against the version set in the local [.nvmrc](./.nvmrc).

This can be done using the following command: `npm run docker:build`

Or via docker build directly:

```bash
docker build \
  --build-arg NODE_VERSION="$(cat .nvmrc)-alpine3.19" \
  -t mojaloop/ml-api-adapter:local \
  .
```

## Running Locally

Please follow the instruction in [Onboarding Document](Onboarding.md) to setup and run the service locally.

## Configuration

### Environment variables

The Central Ledger has many options that can be configured through environment variables.

| Environment variable | Description | Example values |
| -------------------- | ----------- | ------ |
| CLEDG\_DATABASE_URI   | The connection string for the database the central ledger will use. Postgres is currently the only supported database. | postgres://\<username>:\<password>@localhost:5432/central_ledger |
| CLEDG\_PORT | The port the API server will run on. | 3000 |
| CLEDG\_ADMIN_PORT | The port the Admin server will run on. | 3001 |
| CLEDG\_HOSTNAME | The URI that will be used to create and validate links to resources on the central ledger.  | <http://central-ledger> |
| CLEDG\_ENABLE\_BASIC_AUTH | Flag to enable basic auth protection on endpoints that require authorization. Username and password would be the account name and password. | false |
| CLEDG\_ENABLE\_TOKEN_AUTH | Flag to enable token protection on endpoints that require authorization. To create a token, reference the [API documentation](API.md). | false |
| CLEDG\_LEDGER\_ACCOUNT_NAME | Name of the account setup to receive fees owed to the central ledger. If the account doesn't exist, it will be created on start up. | LedgerName |
| CLEDG\_LEDGER\_ACCOUNT_PASSWORD | Password of the account setup to receive fees owed to the central ledger.  | LedgerPassword |
| CLEDG\_ADMIN_KEY | Key used for admin access to endpoints that require validation. | AdminKey |
| CLEDG\_ADMIN_SECRET | Secret used for admin access to endpoints that require validation. Secret also used to sign JWTs used for Admin API. | AdminSecret |
| CLEDG\_TOKEN_EXPIRATION | Time in milliseconds for Admin API tokens to expire. | 3600000 |
| CLEDG\_EXPIRES_TIMEOUT | Time in milliseconds to determine how often transfer expiration process runs. | 5000 |
| CLEDG\_AMOUNT__PRECISION | Numeric value used to determine precision recorded for transfer amounts on this ledger. | 10 |
| CLEDG\_AMOUNT__SCALE | Numeric value used to determine scale recorded for transfer amounts on this ledger. | 2 |

### ERROR_HANDLING_AJV_JOI_PARITY

**Set `ERROR_HANDLING_AJV_JOI_PARITY=true` for this service.**

The Settlement API (`src/settlement`) was migrated from `hapi-openapi` (joi request validation) to `openapi-backend` (ajv), and `@mojaloop/central-services-error-handling` was updated from 13.1.7 to 13.2.0. 13.2.0 makes the ajv mapping that matches joi's opt-in behind this environment variable ([central-services-error-handling#216](https://github.com/mojaloop/central-services-error-handling/issues/216)), so leaving it unset changes the FSPIOP error code this service returns for requests that used to fail joi validation:

| ajv keyword (openapi-backend) | unset / `false` | `ERROR_HANDLING_AJV_JOI_PARITY=true` | joi (before the migration) |
| ----------------------------- | --------------- | ------------------------------------ | -------------------------- |
| `enum`, `const`, `format`, `pattern` | 3100 Generic validation error | **3101 Malformed syntax** | 3101 Malformed syntax |
| `type` | 3101 Malformed syntax | 3101 Malformed syntax | 3101 Malformed syntax |
| `required` | 3102 Missing mandatory element | 3102 Missing mandatory element | 3102 Missing mandatory element |
| `additionalProperties` | 3103 Too many elements | 3103 Too many elements | 3103 Too many elements |

Why it matters here: `src/settlement/interface/swagger.json` constrains the settlement window and settlement `state` query parameters with `enum` (`OPEN`, `CLOSED`, `PENDING_SETTLEMENT`, ...), the settlement update payload `state` with `enum` (`ABORTED`, `INVALID`), and `fromDateTime`/`toDateTime` with `format: date-time`. Those requests returned 3101 before the migration (Golden Path 'Check Settlements Error #956'); with the flag unset they return 3100.

With the flag set, both `errorInformation.errorCode` and the `errorDescription` prefix (`Malformed syntax - ...`) match the pre-migration responses. The detail after the dash is generated by ajv and is worded differently to joi's.

The Admin API (`src/api`) still validates with joi on the hapi routes, so its error codes are unaffected either way.

The variable is read from `process.env` on every call and has no `config/default.json` equivalent, so set it in the service's runtime environment - the container `env` in the deployment values, or the `environment:` block of `docker-compose.yml`:

```bash
ERROR_HANDLING_AJV_JOI_PARITY=true
```

### Position Messages and the Batch Position Handler

All position messages (prepare, commit, reserve, abort, timeout, their FX and bulk variants) are processed by the
batch position handler. They go to one topic, named from the general topic template like other topics:
`topic-transfer-position-batch` with the default template. There is no per-action topic configuration; the former
`KAFKA.EVENT_TYPE_ACTION_TOPIC_MAP` setting is no longer read and can be removed from configuration files.

The batch position handler must be running. It is started with the other handlers when they run inside the API
process, or on its own with:
```
node src/handlers/index.js handler --positionbatch
```

The batch handler can be tuned with:

- **Batch size:** `KAFKA.CONSUMER.TRANSFER.POSITION_BATCH.config.options.batchSize`, the number of messages fetched in each batch.
- **Consume timeout:** `KAFKA.CONSUMER.TRANSFER.POSITION_BATCH.config.options.consumeTimeout`, the number of milliseconds to wait for a batch of messages to be fetched if the specified batch size of messages is not immediately available.

## API

For endpoint documentation, see the [API documentation](API.md).

For help preparing and executing transfers, see the [Transfer Guide](TransferGuide.md)

## Logging

Logs are sent to standard output by default.

## Tests

Tests include unit, functional, and integration.

Running the tests:

```bash
    npm run test:all
```

Tests include code coverage via istanbul. See the test/ folder for testing scripts.

### Integration Tests

Integration tests end with `.int.ts`. Each test has a [harness](./src/testing//harness.ts) which
brings up a file in an isolated testing environment.

#### Running using `run.ts`:

```bash
npm run test:integration
```

#### Run a single test

To run a single integration test file, you can simply pass in the file to `node --test` like so:

```bash
node --test --require ts-node/register <path to file>
```

For example, to run `src/domain/participant/index.int.ts`:
```bash
node --test --require ts-node/register src/domain/participant/index.int.ts
```

#### Settlement scenario

[`src/settlement/models/settlement/facade.int.ts`](./src/settlement/models/settlement/facade.int.ts)
runs one deferred net settlement from end to end against the harness database and Kafka. The unit tests
of the settlement models stub knex, so this is the test that executes their SQL.

It calls the same services the Settlement API handlers and the `deferredSettlement` handler call, in the
order a hub operator would trigger them. It does not go through HTTP or through the
`topic-deferredsettlement-close` consumer: the harness starts neither.

```mermaid
sequenceDiagram
    autonumber
    participant T as Test
    participant H as Transfer handlers<br/>(prepare, position, fulfil)
    participant W as Settlement window<br/>service
    participant S as Settlement<br/>service
    participant DB as MariaDB
    participant K as topic-notification-event

    Note over T,DB: Setup: hub accounts and a DEFERRED / NET / MULTILATERAL model for USD and for EUR, dfsp_a, and dfsp_b whose USD net debit cap was raised once

    T->>H: pay dfsp_a to dfsp_b 100 USD, pay dfsp_b to dfsp_a 30 USD
    H->>DB: both transfers fulfilled in window 1 (OPEN)
    T->>W: process(window 1)
    W->>DB: window 1 PROCESSING, window 2 OPEN
    T->>H: pay dfsp_b to dfsp_a 20 USD
    H->>DB: transfer fulfilled in window 2

    T->>DB: zero one position change of window 1
    T->>W: close(window 1)
    W--xT: refused, debits and credits do not balance
    T->>DB: assert window 1 still PROCESSING and nothing aggregated, then restore the row

    T->>W: close(window 1)
    W->>DB: aggregate window 1 into settlementContentAggregation
    W->>DB: window 1 CLOSED
    T->>DB: assert a closedDate, and one row per account and role, summing to zero

    T->>S: settlementEventTrigger(window 1)
    S->>DB: settlement PENDING_SETTLEMENT, dfsp_a owes 70, dfsp_b is owed 70

    T->>S: putById(accounts, PS_TRANSFERS_RECORDED)
    S->>DB: account states and settlement transfers
    T->>DB: assert settlement state, and positions unchanged

    T->>DB: in a second transaction, lock the position of dfsp_b
    T->>S: putById(accounts, PS_TRANSFERS_RESERVED)
    S->>DB: lock the settlement, then wait for the position of dfsp_b
    T->>DB: in the second transaction, ask for the settlement
    DB--xS: deadlock, transaction rolled back
    T->>DB: roll back the second transaction
    S->>DB: retry: account states, settlement transfers, position of dfsp_b
    S-->>K: position change notification for dfsp_b
    T->>DB: assert one deadlock and one retry, settlement state and positions, and that the net debit cap of dfsp_b is untouched

    loop PS_TRANSFERS_COMMITTED, SETTLED
        T->>S: putById(accounts, state)
        S->>DB: account states, settlement transfers, positions
        S-->>K: position change notification (COMMITTED only)
        T->>DB: assert settlement state and positions
    end

    T->>DB: assert settlement, window 1 and its content SETTLED

    T->>H: pay dfsp_a to dfsp_b 50 EUR
    H->>DB: transfer fulfilled in window 2
    T->>W: process(window 2)
    W->>DB: window 2 PROCESSING, window 3 OPEN
    T->>DB: add 10 to a USD position change of window 2, take 10 from an EUR one
    T->>W: close(window 2)
    W--xT: refused, neither currency balances although their total does
    T->>DB: assert window 2 still PROCESSING and nothing aggregated, then restore the rows
    T->>W: close(window 2)
    W->>DB: window 2 CLOSED, aggregated per currency
```

Run it on its own with:

```bash
node --test --require ts-node/register src/settlement/models/settlement/facade.int.ts
```

In CI it runs with every other `.int.ts` file in CircleCI's `Integration tests` job, through
`npm run test:integration`.

What it cannot show:

- Behaviour specific to MySQL, because the harness runs MariaDB as `root`. In particular, closing a
  window creates a temporary table, for which the service's database user needs the
  `CREATE TEMPORARY TABLES` privilege.
- The wait of `WINDOW_AGGREGATION.CLOSE_DELAY_MS` before a window is closed. That happens in the
  `deferredSettlement` handler, which the test does not go through; the handler's unit test covers it.
- A deadlock anywhere but on the position of the net recipient in the reserve step, where the test
  stages one, and a deadlock that outlasts `DEADLOCK.RETRIES`. The unit tests of the settlement facade
  cover those, with transactions that fail with the deadlock error of the database driver.

#### FX: the currency of a determining transfer

[`src/handlers/transfers/fx-determining-transfer-currency.int.ts`](./src/handlers/transfers/fx-determining-transfer-currency.int.ts)
checks that the determining transfer of a payer-side conversion is in the conversion's target currency. The transfer
is paid out of the conversion: its prepare reserves the FXP's position in that currency, and its commit credits the
payee in it. A transfer in another currency is refused at prepare, and nothing moves.

It runs the real prepare, fulfil and batch position handlers against the harness database and Kafka.

```mermaid
sequenceDiagram
    autonumber
    participant T as Test
    participant H as Transfer handlers<br/>(prepare, position, fulfil)
    participant DB as MariaDB
    participant K as topic-notification-event

    Note over T,DB: Setup: hub accounts and a DEFERRED / NET / MULTILATERAL model for BWP and for USD, and a payer, an FXP and a payee, each with BWP and USD accounts

    T->>H: the payer converts 100 BWP into 100 USD with the FXP, which fulfils the conversion
    T->>H: the payer prepares the determining transfer, 100 USD to the payee
    T->>H: the payee commits it
    H->>DB: transfer and conversion COMMITTED
    T->>DB: assert positions: payer +100 BWP, FXP -100 BWP and +100 USD, payee -100 USD

    T->>H: the payer converts 60 BWP into 60 USD with the FXP, which fulfils the conversion
    T->>H: the payer prepares the determining transfer, 60 BWP to the payee
    H-->>K: error 3100, the transfer currency is not the conversion's target currency
    H->>DB: transfer INVALID
    T->>DB: assert that this was the only message, the conversion is still RECEIVED_FULFIL_DEPENDENT, and no position moved
    T->>H: the payee commits the transfer
    H-->>K: error 3100, non-RESERVED transfer state
    T->>DB: assert the transfer is still INVALID and no position moved
```

Run it on its own with:

```bash
node --test --require ts-node/register src/handlers/transfers/fx-determining-transfer-currency.int.ts
```

In CI it runs with every other `.int.ts` file in CircleCI's `Integration tests` job, through
`npm run test:integration`.

### Running Functional Tests

If you want to run functional tests locally utilizing the [ml-core-test-harness](https://github.com/mojaloop/ml-core-test-harness), you can run the following commands:

```bash
export NODE_VERSION="$(cat .nvmrc)-alpine"
docker build \
  --build-arg NODE_VERSION=$NODE_VERSION \
  -t mojaloop/central-ledger:local \
  .
```

```bash
npm run test:functional
```

By default this will clone the [ml-core-test-harness](https://github.com/mojaloop/ml-core-test-harness) into `$ML_CORE_TEST_HARNESS_DIR`.

See default values as specified in the [test-functional.sh](./test/scripts/test-functional.sh) script.

Check test container logs for test results into `$ML_CORE_TEST_HARNESS_DIR` directory.

If you want to not have the [ml-core-test-harness](https://github.com/mojaloop/ml-core-test-harness) shutdown automatically by the script, make sure you set the following env var `export ML_CORE_TEST_SKIP_SHUTDOWN=true`.

By doing so, you are then able access TTK UI using the following URI: <http://localhost:9660>.

Or alternatively, you can monitor the `ttk-func-ttk-tests-1` (See `ML_CORE_TEST_HARNESS_TEST_FUNC_CONT_NAME` in the [test-functional.sh](./test/scripts/test-functional.sh) script) container for test results with the following command:

```bash
docker logs -f ttk-func-ttk-tests-1
```

TTK Test files:

- **Test Collection**: `$ML_CORE_TEST_HARNESS_DIR/docker/ml-testing-toolkit/test-cases/collections/tests/p2p.json`
- **Env Config**: `$ML_CORE_TEST_HARNESS_DIR//docker/ml-testing-toolkit/test-cases/environments/default-env.json`

Configuration modifiers:

- **central-ledger**: [./docker/config-modifier/configs/central-ledger.js](./docker/config-modifier/configs/central-ledger.js)

## Development environment

  Start Docker dependant Services

  ```bash
  docker compose -f ./docker-compose.yml -f docker-compose.dev.yml up -d
  ```

  Start local Central-Ledger Service

  ```bash
  npm start
  ```

  Populate Test Data

  ```bash
  sh ./test/util/scripts/populateTestData.sh
  ```

  View Logs for Mockserver (i.e. Payee Receiver) and ML-API-Adapter:

  ```bash
  docker logs -f mockserver
  docker logs -f cl_ml-api-adapter
  ```

  Postman Test Collection: [./test/util/postman/CL-Local Docker Test.postman_collection.json](./test/util/postman/CL-Local%20Docker%20Test.postman_collection.json)

## Auditing Dependencies

We use `audit-ci` along with `npm audit` to check dependencies for node vulnerabilities, and keep track of resolved dependencies with an `audit-ci.jsonc` file.

To start a new resolution process, run:

```bash
npm run audit:fix
```

You can then check to see if the CI will pass based on the current dependencies with:

```bash
npm run audit:check
```

The [audit-ci.jsonc](./audit-ci.jsonc) contains any audit-exceptions that cannot be fixed to ensure that CircleCI will build correctly.

## Container Scans

As part of our CI/CD process, we use grype a vulnerability scanner for container images and filesystems upon release.

If you find your release builds are failing, please review Mojaloop orb with grype image scan at [container scanning](https://github.com/mojaloop/ci-config-orb-build?tab=readme-ov-file#vulnerability-image-scan-configuration) and review [grype_image_scan.yml](https://github.com/mojaloop/ci-config-orb-build/blob/main/src/jobs/grype_image_scan.yml) job.

For more information on grype, refer to:

- [Grype](https://github.com/anchore/grype)

## Releases

CircleCI cuts the releases through the [mojaloop/build](https://github.com/mojaloop/ci-config-orb-build)
orb. Nobody tags a release by hand.

A release publishes one Docker image, `mojaloop/central-ledger`, and that image carries two services:
the ledger and the settlement service. They are released together, as one version of one image, and
never one without the other.

The settlement service was released from the
[central-settlement](https://github.com/mojaloop/central-settlement) repository, as
`mojaloop/central-settlement`, up to v17.5.4. Its code now lives in [src/settlement](./src/settlement)
and runs from this image, and `mojaloop/central-settlement` is no longer published.

### What is published

| Trigger | Docker tags of `mojaloop/central-ledger` | Also published |
|---|---|---|
| Merge to `main` | `vX.Y.Z` and `latest` | a GitHub release |
| A `vX.Y.Z-snapshot.N` tag pushed by hand (`hotfix`, `perf` and `tigerbeetle` work the same way) | `vX.Y.Z-snapshot.N` and `snapshot` | a GitHub prerelease |
| A push to a `major/<name>`, `minor/<name>` or `patch/<name>` branch | `vX.Y.Z-<name>.N` and `<kind>-<name>` | nothing |

Nothing is published to npm. [package.json](./package.json) sets `"private": true`, and the orb's
`NPM release`, `NPM snapshot` and `NPM prerelease` jobs stop when they find it, before they publish.
They still run and show green in a pipeline. On a `major/`, `minor/` or `patch/` branch the
`NPM prerelease` job is also the one that bumps the version and pushes the tag, which it does before
it looks for the flag.

`@mojaloop/central-ledger` had one consumer among the Mojaloop repositories: central-settlement, which
imported the ledger as a package. With the settlement code in this repository, nothing needs a new
version. The versions already published stay on npm.

```mermaid
flowchart TD
    merge([Merge to main]) --> gates1[Gates on main]
    gates1 --> release["Release job: version bump, CHANGELOG, tag vX.Y.Z"]
    release --> ghrel[GitHub release]
    release -- "pushes the tag" --> gates2
    snap(["Snapshot tag pushed by hand"]) --> gates2
    gates2["Gates on the tagged commit<br/>Build saves one image to the workspace"]
    gates2 --> image["Docker release<br/>mojaloop/central-ledger: ledger and settlement"]
```

On a merge to `main` the `Release` job runs `npm run release`:
[standard-version](https://github.com/conventional-changelog/standard-version) picks the next version
from the Conventional Commit types and updates `CHANGELOG.md`, and the `mojaloopci` account pushes the
commit and the tag. The tag starts a second pipeline. It runs the same gates on the tagged commit and
then publishes the image those gates ran against.

### Running the settlement service from the image

| Process | Command |
|---|---|
| API: Admin routes, and Settlement routes under `/v2` | `npm run start:api` |
| Deferred settlement handler | `npm run start:handlers -- h --deferredSettlement` |
| Gross settlement handler | `npm run start:handlers -- h --grossSettlement` |
| Rules handler | `npm run start:handlers -- h --rules` |

- All processes read [config/default.json](./config/default.json) and the `CLEDG_` environment
  variables described under [Configuration](#configuration).
- The API process also runs the database migrations and registers every handler, unless
  `CLEDG_MIGRATIONS__DISABLED=true` and `CLEDG_HANDLERS__DISABLED=true` are set.
- Set [`ERROR_HANDLING_AJV_JOI_PARITY=true`](#error_handling_ajv_joi_parity) for the API process.
- The image holds no settlement rule scripts. Mount them at `HANDLERS.SETTINGS.RULES.SCRIPTS_FOLDER`,
  which is `./scripts/transferSettlementTemp` by default. The value is always taken relative to the
  working directory, `/opt/app`, even when it starts with a slash: `/rules` means `/opt/app/rules`. A
  folder that cannot be read is only logged as an error, and the rules handler then runs no scripts.
- Every process listens on `PORT`, 3001 by default: the API process for its routes, a handler process
  for its health and metrics endpoints. Processes that share a network namespace need a port each
  (`CLEDG_PORT`); otherwise the second to start fails on the port before it registers its handlers.
  `CLEDG_HANDLERS__API__DISABLED=true` starts a handler process without that server, and so without a
  health endpoint.

**Run the gross settlement handler and the rules handler as two processes, each with its own consumer
group.** Both read `topic-notification-event` with the one setting `KAFKA.CONSUMER.NOTIFICATION.EVENT`.
On the same configuration they join the same consumer group, `TESTONLY` by default. Kafka then gives
each partition of the topic to one of them, and every event reaches only one of the two handlers.
That is the case for the API process when it registers every handler, for one handler process started
with both `--grossSettlement` and `--rules`, and for two processes that read the same config file. So:

- Start the two handlers with their own commands from the table above, and set
  `CLEDG_HANDLERS__DISABLED=true` for the API process, so that it does not register them as well.
  That setting stops every handler in the API process: the ledger's own, the deferred settlement
  handler and, where MongoDB is enabled, the bulk handlers. A deployment that relied on the API
  process for those has to start them in handler processes first, for example
  `npm run start:handlers -- h --prepare --positionbatch --fulfil --get --timeout --admin`, plus
  `--deferredSettlement` from the table above. Where `MONGODB.DISABLED` is `false`, add
  `--bulkprepare --bulkfulfil --bulkprocessing --bulkget`; a bulk handler refuses to start without
  MongoDB. `npm run start:handlers -- h --help` lists every flag.
- Give each of the two a complete config file of its own, with a different `group.id` under
  `KAFKA.CONSUMER.NOTIFICATION.EVENT.config.rdkafkaConf`. Set `PATH_TO_CONFIG_FILE` to the file's
  absolute path, or mount the file over `/opt/app/config/default.json`. The key contains a dot, which
  a shell cannot export in a variable name, so a `CLEDG_` variable is not a practical way to set it.

Giving each handler a setting of its own is tracked in
[mojaloop/project#4635](https://github.com/mojaloop/project/issues/4635).

**Known issue: the Settlement API cannot move to this image yet.** Every Settlement API route except
`/v2/health` answers 500 in every release from v20.0.0 on, because the API server does not register the
`enums` server method those routes call
([mojaloop/project#4634](https://github.com/mojaloop/project/issues/4634)). It can move once a release
carries the fix. The three settlement handlers do not use the API server and can move now. Remove this
note with the fix.

### Coming from mojaloop/central-settlement v17

A deployment that runs `mojaloop/central-settlement` switches to `mojaloop/central-ledger`, at the
version it runs the ledger with. `mojaloop/central-settlement` stops at v17.5.4, and its `latest` tag
stays there.

The Settlement API is the exception for now: it cannot switch until the
[known issue](#running-the-settlement-service-from-the-image) above is fixed. The settlement handlers
can.

| | `mojaloop/central-settlement` up to v17.5.4 | `mojaloop/central-ledger` from v20 |
|---|---|---|
| Built from | the central-settlement repository | this repository; the image the ledger runs from |
| Commands | `node src/api/index.js`, `node src/handlers/index.js h --<handler>` | the commands in the table above |
| Configuration | its own `config/default.json`, `CSET_` variables | this repository's `config/default.json`, `CLEDG_` variables |
| Default port | 3007 | 3001 |
| Health check | `/v2/health` | `/health`; the API process also answers `/v2/health` |
| Rule scripts | `scripts/transferSettlementTemp` in the image | not in the image |
| User | `app-user` | `ml-user` |
| Default consumer group on `topic-notification-event` | `cs-group-notification-event` | `TESTONLY` |

Keep the Kafka consumer groups the settlement handlers already use. The gross settlement and rules
handlers read `topic-notification-event` with the settings under `KAFKA.CONSUMER.NOTIFICATION.EVENT`,
and the default `group.id` in its `config.rdkafkaConf` differs between the two images. The Helm chart
for central-settlement sets a group of its own for each handler, `cs-group-<name>-notification-event`.
Before starting a handler from this image, set `group.id` to the group that handler consumed with, in
that handler's own config file: the two handlers need different groups, as described
[above](#running-the-settlement-service-from-the-image). A handler that starts under a group with no
committed offsets reads the topic from the oldest retained event, because `auto.offset.reset` is
`earliest`, and processes those events again. The deferred settlement handler's group,
`cs-group-deferredsettlement-close`, is the same in both images.

### Publishing a snapshot

A snapshot publishes a branch without releasing it:

```bash
npm run snapshot                          # commits the version bump and creates the tag vX.Y.Z-snapshot.N
git push origin vX.Y.Z-snapshot.N
```

The tag pipeline runs every gate and then publishes what the table above lists for a snapshot tag. The
`snapshot` Docker tag moves to this build.

### Verifying an image

The image is signed with [cosign](https://github.com/sigstore/cosign), keyless, by the CircleCI
pipeline of this repository. Images are signed from v20.3.0 on; v20.0.0 to v20.2.0 carry no signature.
Verify an image by digest against that pipeline's identity:

```bash
cosign verify \
  --certificate-oidc-issuer "https://oidc.circleci.com/org/be4cb6f2-13d8-4695-a870-f39cdec0a408" \
  --certificate-identity "https://circleci.com/api/v2/projects/43a3172f-a31b-41f3-b8fa-4b25953aa2cc/pipeline-definitions/6c849937-f930-5ccb-ba80-8cbafcbfc5c8" \
  mojaloop/central-ledger@sha256:<digest>
```

The issuer is the Mojaloop organisation on CircleCI. The identity names this repository's CircleCI
project and its pipeline definition, so a signature made by another project's pipeline is rejected.

### Potential problems

- There is a case where the merge to main workflow will resolve successfully, triggering
  a release. Then that tagged release workflow subsequently failing due to the image scan,
  audit check, vulnerability check or other "live" checks.

  This will leave main without an associated published build. Fixes that require
  a new merge will essentially cause a skip in version number or require a clean up
  of the main branch to the commit before the CHANGELOG and bump.

  This may be resolved by relying solely on the previous checks of the
  merge to main workflow to assume that our tagged release is of sound quality.
  We are still mulling over this solution since catching bugs/vulnerabilities/etc earlier
  is a boon.

- It is unknown if a race condition might occur with multiple merges with main in
  quick succession, but this is a suspected edge case.
