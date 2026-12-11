/*****
 License
 --------------
 Copyright © 2020-2026 Mojaloop Foundation
 The Mojaloop files are made available by the Mojaloop Foundation under the Apache License, Version 2.0 (the "License") and you may not use these files except in compliance with the License. You may obtain a copy of the License at

 http://www.apache.org/licenses/LICENSE-2.0

 Unless required by applicable law or agreed to in writing, the Mojaloop files are distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

 Contributors
 --------------
 This is the official list of the Mojaloop project contributors for this file.
 Names of the original copyright holders (individuals or organizations)
 should be listed with a '*' in the first column. People who have
 contributed from an organization can be listed under the organization
 that actually holds the copyright for their contributions (see the
 Mojaloop Foundation for an example). Those individuals should have
 their names indented and be marked with a '-'. Email address can be added
 optionally within square brackets <email>.

 * TigerBeetle
 - Lewis Daly <lewis@tigerbeetle.com>
 --------------

 ******/

// Unfortunately each Winston logger created by @mojaloop/central-services-logger registers it's own
// uncaughtException handler. There's no easy way to pass through a common logger around, so we set
// the maxListeners to ~13 to avoid the `MaxListenersExceededWarning`.
process.setMaxListeners(13)

// Disable the Event SDK logs globally.
const EventSdkConfig = require('@mojaloop/event-sdk/dist/lib/config')
EventSdkConfig.default.EVENT_LOGGER_LOG_FILTER = ''
const EventSdk = require('@mojaloop/event-sdk')
const span = EventSdk.Tracer.createSpan('thing')
span.audit('Hopefully we dont see this!')

import assert from 'assert'
import { randomUUID } from 'crypto'
import { execAsync } from '../exec-async'

import Cache from '../../lib/cache'
import { makeConfig } from '../../lib/config/resolver'
import { assertNestedFields, deepMerge } from '../../lib/config/util'
import Db from '../../lib/db'
import Enums from '../../lib/enumCached'
import { Enum } from '@mojaloop/central-services-shared'

const Metrics = require('@mojaloop/central-services-metrics')

// Note: we _must_ use `require()` here, otherwise the global Producer and Consumers are imported
// as empty objects.
const KafkaProducer = require('@mojaloop/central-services-stream').Util.Producer
const KafkaConsumer = require('@mojaloop/central-services-stream').Util.Consumer
const Utility = require('@mojaloop/central-services-shared').Util.Kafka

import AdminHandler from '../../handlers/admin/handler'
import PositionBatchHandler from '../../handlers/positions/handlerBatch'
const { getPositionTopic } = require('../../shared/positionTopic')
const SettlementModelCached = require('../../models/settlement/settlementModelCached')
const decodePayload = require('@mojaloop/central-services-shared').Util.StreamingProtocol.decodePayload

import ParticipantCached from '../../models/participant/participantCached'
import ParticipantCurrencyCached from '../../models/participant/participantCurrencyCached'
import ParticipantLimitCached from '../../models/participant/participantLimitCached'
import ProxyCache from '../../lib/proxyCache'
const BatchPositionModelCached = require('../../models/position/batchCached')
const ExternalParticipantCached = require('../../models/participant/externalParticipantCached')

import Logger from '@mojaloop/central-services-logger'
import { ApplicationConfig, overrideForTesting, RecursivePartial, resetOverride } from '../../lib/config'
import { Consumer } from '../kafka'
import PRNG from '../prng'
import MockClock, { Clock } from '../mock-clock'
import { Message } from 'node-rdkafka'
import { ConnectionOptionsRedpanda, Redpanda } from './redpanda'
import { ConnectionOptionsMySql, MySql } from './mysql'
import { ConnectionOptionsRedis, Redis } from './redis'

const logger = Logger.child({ scope: 'harness' })

export interface HarnessOptions {
  /**
   * A unique id used in naming and logs to disambiguate between multiple harness runs.
   */
  id: number
}

export interface DependencyOptions {
  harnessId: number,
}

/**
 * @class Harness
 * 
 * @description Testing harness used to manage the dependencies for running e2e and integration.
 * ```
 * import Harness from './harness
 * const harness = harness.getInstance()
 * ```
 * 
 * Then, in the before() and after() hooks:
 * ```
 * before(async () => {
 *   await harness.up()
 *   await harness.setupGlobals()
 * })
 * 
 * after(async () => {
 *   await harness.teardownGlobals()
 *   await harness.down()
 * })
 * ```
 *
 * Depends on:
 * 1. Docker host for `mysql`, `kafka`, `redis` containers.
 * 2. Filesystem access for `tigerbeetle` binary.
 * 
 * The goal is that the integration tests are responsible for setting up and tearing down their
 * own environment.
 */
type PositionHandlerMode = 'BATCH'

export default class Harness {
  private static instance: Harness | null = null;
  private static _prng: PRNG | null = null
  private static _clock: Clock | null = null
  private options: HarnessOptions
  private dependencyRedpanda: Redpanda
  private dependencyMySql: MySql
  private dependencyRedis: Redis
  private applicationConfig: ApplicationConfig | null = null;
  private omniConsumer: Consumer | null = null;
  private messageQueue: Array<MojaloopKafkaMessage> = []
  private messageQueuePerId: Record<string, Array<MojaloopKafkaMessage>> = {}
  private messageQueueErrors: Array<Error> = []
  private positionHandlerMode: PositionHandlerMode = 'BATCH'
  private positionMessagesToSkip: Record<string, number> = {}

  /**
   * 
   * There's 2 types of enums:
   * 1. Statically defined enums in types.
   * 2. Enums we need get from the database and pass around for some reason (I really don't know
   *    _why_).
   * 
   * We keep a reference to #2 here for convenience.
   */
  private _enums: any = null;

  private constructor(options: HarnessOptions) {
    this.options = options

    if (!Harness._clock) {
      logger.info('Harness.constructor() - lazy init clock.')
      Harness._clock = new Clock()
    }

    this.dependencyRedpanda = new Redpanda({
      harnessId: this.options.id
    })

    this.dependencyMySql = new MySql({
      harnessId: this.options.id,
      databaseName: 'central_ledger',
      migration: {
        type: 'sql',
        sqlFilePath: './src/testing/harness/harness.snapshot.sql',

        // Uncomment below to update the harness.snapshot.sql file. 
        // You'll want to do this after adding new migrations.
        // type: 'knex',
        // updateSqlFilePath: './src/testing/harness/harness.snapshot.sql'
      }
    })

    this.dependencyRedis = new Redis({
      harnessId: this.options.id
    })
  }

  public static getInstance(): Harness {
    if (!Harness.instance) {
      let run = Math.floor(Math.random() * (100000 - 10000) + 10000)
      if (process.env.RUN) {
        try {
          run = Number.parseInt(process.env.RUN)
        } catch (err: any) {
          throw new Error(`Invalid test run id. process.env.RUN should be an integer.`)
        }
      }

      Harness.instance = new Harness({
        id: run,
      })
    }
    return Harness.instance;
  }

  /**
   * Starts the dependencies and configures the application. Position messages are processed by the
   * batch position handler, the only position handler. A test can keep a message for itself with
   * skipNextPositionMessage().
   *
   * @param positionHandlerMode only 'BATCH'; kept so suites that pass it explicitly still compile.
   */
  public async up(positionHandlerMode: PositionHandlerMode = 'BATCH') {
    const start = performance.now()
    await this.checkEnvironment()

    const results = await Promise.allSettled([
      this.dependencyRedpanda.up(),
      this.dependencyMySql.up(),
      this.dependencyRedis.up(),
    ])

    let failed = false
    let failedCount = 0
    let errorMessage = ''
    results.forEach(result => {
      if (result.status === 'rejected') {
        failed = true
        failedCount += 1
        errorMessage += `${result.reason}\n`
      }
    })

    if (failed) {
      logger.error(`Harness.up() encountered: ${failedCount} failure${failed === 1 ? '' : 's'}`)
      logger.error(`Detailed errors: ${errorMessage}`)
      throw new Error(`Harness.up() encountered: ${failedCount} failures.`)
    }

    const defaultConfig = makeConfig()
    const kafkaBroker = `localhost:${this.dependencyRedpanda.connectionOptions.port}`

    // Shortcut to make below more bearable.
    const innerKafkaConfig = {
      config: {
        rdkafkaConf: {
          "metadata.broker.list": kafkaBroker
        }
      }
    }

    this.positionHandlerMode = positionHandlerMode

    // Override the config based on the harness variables.
    const override: RecursivePartial<ApplicationConfig> = {
      PROXY_CACHE_CONFIG: {
        enabled: true,
        type: 'redis',
        proxyConfig: {
          host: 'localhost',
          port: this.dependencyRedis.connectionOptions.port,
        }
      },
      DATABASE: {
        connection: {
          user: 'root',
          port: this.dependencyMySql.connectionOptions.port,
        }
      },
      KAFKA_CONFIG: {
        CONSUMER: {
          ADMIN: {
            TRANSFER: innerKafkaConfig,
          },
          TRANSFER: {
            PREPARE: innerKafkaConfig,
            FULFIL: innerKafkaConfig,
            // TODO: remove this when we finish fusing the handlers.
            POSITION: innerKafkaConfig,
            POSITION_BATCH: innerKafkaConfig,
          },
          NOTIFICATION: {
            EVENT: innerKafkaConfig
          },
          DEFERREDSETTLEMENT: {
            CLOSE: innerKafkaConfig
          }
        },
        PRODUCER: {
          ADMIN: {
            TRANSFER: innerKafkaConfig
          },
          BULK: {
            PROCESSING: innerKafkaConfig
          },
          TRANSFER: {
            PREPARE: innerKafkaConfig,
            FULFIL: innerKafkaConfig,
            // TODO: remove this when we finish fusing the handlers.
            POSITION: innerKafkaConfig,
          },
          NOTIFICATION: {
            EVENT: innerKafkaConfig
          }
        }
      }
    }
    this.applicationConfig = deepMerge(defaultConfig, override)

    this.omniConsumer = new Consumer('omniconsumer', kafkaBroker)
    await this.omniConsumer?.subscribe([
      'topic-transfer-prepare',
      'topic-transfer-fulfil',
      'topic-transfer-position',
      'topic-transfer-position-batch',
      'topic-notification-event',
      'topic-admin-transfer',
      'topic-bulk-processing',
    ], (message) => {
      if (message.topic === '__consumer_offsets') {
        return
      }

      try {
        this.appendMessageQueue(message)
      } catch (err: any) {
        this.messageQueueErrors.push(err)
      }
    })

    const end = performance.now()
    logger.warn(`Harness.up() took: ${(end - start).toFixed(0)} ms.`)
  }

  get connectionOptionsMySql(): ConnectionOptionsMySql {
    return this.dependencyMySql.connectionOptions
  }

  get connectionOptionsRedpanda(): ConnectionOptionsRedpanda {
    return this.dependencyRedpanda.connectionOptions
  }

  get connectionOptionsRedis(): ConnectionOptionsRedis {
    return this.dependencyRedis.connectionOptions
  }

  get config(): ApplicationConfig {
    assert(this.applicationConfig, 'No this.applicationConfig. Did you forget to call up()?')
    return this.applicationConfig
  }

  get enums(): any {
    assert(this._enums, 'Enums not initalized. Did you forget to call setupGlobals()?')
    return this._enums
  }

  get prng(): PRNG {
    assert(Harness._prng, 'no Harness._prng, did you call `Harness.injectPrngAndPatchDateGlobal`?')
    return Harness._prng
  }

  get clock(): Clock {
    assert(Harness._clock, 'no Harness._clock, did you call `Harness.injectPrngAndPatchDateGlobal`?')
    return Harness._clock
  }

  get topicTransferPrepare(): { topicName: string } {
    return Utility.createGeneralTopicConf(
      this.config.KAFKA_CONFIG.TOPIC_TEMPLATES.GENERAL_TOPIC_TEMPLATE.TEMPLATE,
      Enum.Events.Event.Type.TRANSFER,
      Enum.Events.Event.Type.PREPARE
    )
  }

  get topicTransferFulfil(): { topicName: string } {
    return Utility.createGeneralTopicConf(
      this.config.KAFKA_CONFIG.TOPIC_TEMPLATES.GENERAL_TOPIC_TEMPLATE.TEMPLATE,
      Enum.Events.Event.Type.TRANSFER,
      Enum.Events.Event.Type.FULFIL,
    )
  }

  private appendMessageQueue(message: Message): void {
    assert(message)
    assert(message.value)
    const messageValueStr = message.value.toString()
    const parsed = JSON.parse(messageValueStr)
    assert(parsed)

    const mojaloopKafkaMessage = {
      ...message,
      valueStr: messageValueStr,
      valueParsed: parsed
    } as MojaloopKafkaMessage

    // Still push to the general queue, we use this to check messages
    // in spoolLast().
    this.messageQueue.push(mojaloopKafkaMessage)

    // Pull out a correlation id from the message, based on the topic.
    // Could be a transferId (in multiple places, or some other id)
    let correlationId
    switch (mojaloopKafkaMessage.topic) {
      case 'topic-notification-event': {
        assertNestedFields(parsed, 'metadata.event.action')
        switch (parsed.metadata.event.action) {
          // The AdminAPI doesn't let us pass through any transfer id here, so we use the
          // `from` field to be able to match the message.
          case 'limit-adjustment': {
            assert(parsed.from)
            correlationId = parsed.from
            break;
          }
          case 'fx-prepare-duplicate':
          case 'forwarded':
          case 'fx-forwarded':
          case 'fx-fulfil':
          case 'fx-reserve':
          case 'abort':
          case 'abort-validation':
          case 'commit': {
            assertNestedFields(parsed, 'content.uriParams.id')
            correlationId = parsed.content.uriParams.id
            break;
          }
          case 'fx-prepare': {
            if (parsed.id) {
              correlationId = parsed.id
            } else {
              assertNestedFields(parsed, 'content.uriParams.id')
              correlationId = parsed.content.uriParams.id
            }
            break;
          }
          case 'prepare-duplicate':
          case 'fulfil-duplicate':
          case 'prepare': {
            // It can either be at parsed.id, or at parsed.content.uriParams.id.
            if (parsed.id) {
              correlationId = parsed.id
            } else if (parsed.content.payload.transferId) {
              correlationId = parsed.content.payload.transferId
            } else {
              assertNestedFields(parsed, 'content.uriParams.id')
              correlationId = parsed.content.uriParams.id
            }
            break;
          }
          default: {
            if (parsed.id) {
              correlationId = parsed.id
            }
          }
        }
        break
      }
      case 'topic-admin-transfer': {
        if (parsed.id) {
          correlationId = parsed.id
        }
        break;
      }
      case 'topic-transfer-position':
      case 'topic-transfer-position-batch': {
        assertNestedFields(parsed, 'metadata.event.action')
        switch (parsed.metadata.event.action) {
          case 'commit':
          case 'reserve':
          case 'fx-reserve':
          case 'fx-abort':
          case 'abort':
          case 'abort-validation':
          case 'timeout-reserved':
          case 'fx-abort-validation':
          case 'fx-timeout-reserved': {
            assertNestedFields(parsed, 'content.uriParams.id')
            correlationId = parsed.content.uriParams.id
            break;
          }
          case 'fx-prepare': {
            assertNestedFields(parsed, 'content.payload.commitRequestId')
            correlationId = parsed.content.payload.commitRequestId
            break;
          }
          default: {
            assertNestedFields(
              parsed, 
              'content.payload.transferId', 
              `for topic: ${mojaloopKafkaMessage.topic} + action: ${parsed.metadata.event.action}`
            )
            correlationId = parsed.content.payload.transferId
          }
        }
        break;
      }
      default: {
        throw new Error(`Unhandled topic: ${mojaloopKafkaMessage.topic}.`)
      }
    }

    if (correlationId) {
      let messages = this.messageQueuePerId[correlationId]
      if (!messages) {
        messages = []
      }
      messages.push(mojaloopKafkaMessage)
      this.messageQueuePerId[correlationId] = messages
      return
    }
    const msg = `No correlationId for topic: ${mojaloopKafkaMessage.topic} ` +
      `action: ${parsed.metadata.event.action}.`
    throw new Error(msg)
  }

  /**
   * Legacy central-ledger code uses a lot of globals everywhere. This is a convenience function
   * so we don't have to call this at the start of each test.
   */
  public async setupGlobals(): Promise<void> {
    logger.info('setupGlobals()')
    // Override the global config with our testing config.
    overrideForTesting(this.config)

    await Db.connect(this.config.DATABASE)
    await ParticipantCached.initialize()
    await ParticipantCurrencyCached.initialize()
    await BatchPositionModelCached.initialize()
    ExternalParticipantCached.initialize()

    await ParticipantLimitCached.initialize()
    await Cache.initCache()
    Metrics.setup(this.config.INSTRUMENTATION_METRICS_CONFIG)

    Enums.initialize()
    this._enums = await Enums.getEnums('all')

    // Register the batch position handler on the position topic. It passes over the messages a test
    // keeps for itself (skipNextPositionMessage), and processes all others as in a deployment.
    await SettlementModelCached.initialize()
    const positionConsumerConfig = Utility.getKafkaConfig(this.config.KAFKA_CONFIG, Enum.Kafka.Config.CONSUMER, 'TRANSFER', 'POSITION_BATCH')
    positionConsumerConfig.rdkafkaConf['client.id'] = `${positionConsumerConfig.rdkafkaConf['client.id']}-${randomUUID()}`
    await KafkaConsumer.createHandler(getPositionTopic(), positionConsumerConfig, (error: any, messages: any) => this.consumePositionMessages(error, messages))

    await AdminHandler.registerAllHandlers()
  }

  /**
   * Keeps the next position message for `id` (a transferId or commitRequestId) out of the batch position
   * handler's consumer, so the test can process it itself, e.g. with copies of it in one batch. Call it
   * before the handler that produces the message. Later messages for the same id, such as an FX chain's
   * follow-up messages, are processed as usual.
   */
  public skipNextPositionMessage(id: string): void {
    this.positionMessagesToSkip[id] = (this.positionMessagesToSkip[id] ?? 0) + 1
  }

  private async consumePositionMessages(error: any, messages: any): Promise<unknown> {
    const received = Array.isArray(messages) ? messages : [messages]
    const toProcess = received.filter(message => !this.takeSkippedPositionMessage(message))
    if (error || toProcess.length > 0) {
      return PositionBatchHandler.positions(error, toProcess)
    }
    return true
  }

  private takeSkippedPositionMessage(message: any): boolean {
    const content = message?.value?.content
    const payload = content?.payload ? decodePayload(content.payload) : undefined
    const id = content?.uriParams?.id ?? payload?.transferId ?? payload?.commitRequestId
    if (id && this.positionMessagesToSkip[id] > 0) {
      this.positionMessagesToSkip[id]--
      return true
    }
    return false
  }

  public async teardownGlobals(): Promise<void> {
    try {
      logger.info('teardownGlobals()')
      await ProxyCache.disconnect()
      await Cache.destroyCache()
      await Db.disconnect()
      await KafkaProducer.disconnect()
      await KafkaConsumer.disconnectAll()
      resetOverride()
    } catch (err: any) {
      logger.error(`teardownGlobals() failed with error: ${err.message}`)
      throw err
    }
  }

  private async checkEnvironment() {
    try {
      // Check that docker is installed.
      await execAsync(`docker --version`)
    } catch (err: any) {
      logger.error(`command: 'docker --version' failed. ` + 
        `Ensure docker is installed in this environment!\n ${err.message}`)
      throw new Error('checkEnvironment() failed.')
    }

    try {
      // Check that we have a docker daemon running.
      await execAsync(`docker ps`)
    } catch (err: any) {
      logger.error(`command: 'docker ps' failed. Is the docker daemon running?\n ${err.message}`)
      throw new Error('checkEnvironment() failed.')
    }
  }

  public async down() {
    let forceExit = false
    const start = performance.now()
    logger.warn(`harness.down()`)

    if (this.omniConsumer) {
      try {
        await this.omniConsumer.disconnect()
      } catch (err: any) {
        forceExit = true
      }
    }

    const results = await Promise.allSettled([
      this.dependencyRedpanda.down(),
      this.dependencyMySql.down(),
      this.dependencyRedis.down(),
    ])

    let failed = false
    let failedCount = 0
    let errorMessage = ''
    results.forEach(result => {
      if (result.status === 'rejected') {
        failed = true
        failedCount += 1
        errorMessage += `${result.reason}\n`
      }
    })

    if (failed) {
      logger.error(`Harness.down() encountered: ${failedCount} failure${failed === 1 ? '' : 's'}`)
      logger.error(`Detailed errors: ${errorMessage}`)
      throw new Error(`Harness.down() encountered: ${failedCount} failures.`)
    }

    const end = performance.now()
    logger.warn(`Harness.down() took: ${(end - start).toFixed(0)} ms.`)

    if (forceExit) {
      logger.warn('force exiting')
      setTimeout(() => process.kill(process.pid, 'SIGKILL'), 4000);
    }
  }

  public redpandaMark(): number {
    return this.messageQueue.length
  }

  /**
   * @description Wait for redpanda to produce and consume _n_ messages.
   * @deprecated use drainMessages() instead, since it is more accurate and is resilient to racing
   *   messages.
   */
  public async redpandaDrain(
    markLast: number, 
    numMessages: number, 
    attempts: number = 25
  ): Promise<void> {
    const start = performance.now()
    assert(markLast >= 0)
    assert(numMessages >= 0)

    let delayMs = 10
    let markNew = this.messageQueue.length
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        markNew = this.messageQueue.length
        if (markNew < markLast) {
          throw new Error(`It appears redpanda went backwards! markLast: ${markLast} --> ${markNew}`)
        }

        if (markNew > (markLast + numMessages)) {
          const errorMessage = `Redpanda expected to consume: ${numMessages}, but consumed: ${markNew - markLast}`
          logger.error(errorMessage)
          this.printLast(markNew - markLast)
          throw new Error(errorMessage)
        }

        if (markNew === (markLast + numMessages)) {
          const end = performance.now()
          logger.info(`Redpanda consumed ${numMessages} message${numMessages === 1 ? ' ' : 's'} after ${(end - start).toFixed(0).padStart(4)}ms.`)

          // Cool down for 20ms, check that there are no late messages.
          await new Promise(resolve => setTimeout(resolve, 20))
          const extraMessages = this.messageQueue.length - markNew
          assert(extraMessages >= 0)
          if (extraMessages !== 0) {
            const errorMessage = `After cooldown, Redpanda consumed ${extraMessages} extra message${extraMessages === 1 ? ' ' : 's'}.`
            logger.error(errorMessage)

            this.printLast(numMessages + extraMessages)
            throw new Error(errorMessage)
          }

          return
        }

        throw new Error('Not ready')
      } catch (err: any) {
        if (attempt === attempts) {
          const errorMessage = `redpandaDrain() failed to consume ${numMessages} messages after ${attempts} attempts.\
Found only ${markNew - markLast} new messages.`
          logger.error(errorMessage)
          this.printLast(markNew - markLast)

          throw new Error(errorMessage)
        }

        if (err.message !== 'Not ready') {
          logger.error(err.message)
          throw err
        }

        logger.info(`redpandaDrain() waiting for Redpanda: [attempt ${`${attempt}`.padStart(3)}/${attempts}, delayMs: ${delayMs}].`)
        // Slowly back off.
        delayMs = Math.floor((delayMs * 1.1) + 10)
        await new Promise(resolve => setTimeout(resolve, delayMs))
      }
    }
  }

  /**
   * @description Wait for a number of messages to be emitted, relating to a given id.
   */
  public async drainMessages(numMessages: number, id: string, attempts: number = 25):
    Promise<Array<MojaloopKafkaMessage>> {
    assert(numMessages > 0, 'Expected at least 1 message.')
    let delayMs = 10

    if (this.messageQueueErrors.length > 0) {
      const msg = `appendMessageQueue() failed with async errors: \n` +
        `\t${this.messageQueueErrors.map(err => err.message).join(`,\t`)}`
      throw new Error(msg)
    }

    // Lazy init.
    if (!this.messageQueuePerId[id]) {
      this.messageQueuePerId[id] = []
    }

    let markNew
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        markNew = this.messageQueuePerId[id].length
        if (markNew > numMessages) {
          const errorMessage = `Redpanda expected to consume: ${numMessages} for id: ${id}, but consumed: ${markNew}.`
          logger.error(errorMessage)
          this.print(this.messageQueuePerId[id])
          throw new Error(errorMessage)
        }

        if (markNew === numMessages) {
          // Cool down for 50ms, check that there are no late messages.
          await new Promise(resolve => setTimeout(resolve, 50))
          const checkAgain = this.messageQueuePerId[id].length
          const extraMessages = checkAgain - markNew
          assert(extraMessages >= 0)
          if (extraMessages > 0) {
            const errorMessage = `After cooldown, Redpanda consumed ${extraMessages} extra message${extraMessages === 1 ? ' ' : 's'}.`
            logger.error(errorMessage)

            this.printLast(numMessages + extraMessages)
            throw new Error(errorMessage)
          }

          const messages = structuredClone(this.messageQueuePerId[id])
          // Clear the queue.
          this.messageQueuePerId[id] = []
          return messages
        }

        throw new Error('Not ready')
      } catch (err: any) {
        if (attempt === attempts) {
          const error = new Error(`drainMessages() failed to consume ${numMessages} for id: ${id} after ${attempts} attempts.\
Found only ${markNew} new messages.`)
          logger.error(error.message)
          logger.error(error.stack)
          this.print(this.messageQueuePerId[id])
          throw error
        }

        if (err.message !== 'Not ready') {
          logger.error(err.message)
          throw err
        }

        // Slowly back off.
        delayMs = Math.floor((delayMs * 1.1) + 10)
        await new Promise(resolve => setTimeout(resolve, delayMs))
      }
    }

    return []
  }

  /**
   * Get the complete message of the last _n_ messages produced across all topics.
   */
  public spoolLast(numMessages: number): Array<MojaloopKafkaMessage> {
    assert(numMessages > 0)

    if (numMessages > this.messageQueue.length) {
      throw new Error(`spoolLast() requested: ${numMessages}, but messageQueue only has: ${this.messageQueue.length} messages.`)
    }

    const last = this.messageQueue.slice(numMessages * -1)
    assert(last.length === numMessages)
    return last
  }

  /**
   * @description Print the last messages in the messageQueue. If `numMessages` is undefined, prints
   * all messages.
   */
  public printLast(numMessages?: number): void {
    let messages = this.spoolLast(this.messageQueue.length)
    if (numMessages) {
      assert(numMessages >= 0)
      assert(numMessages <= messages.length)
      messages = messages.slice(numMessages * -1)
    }
    logger.warn('printLast() messages:')
    messages.forEach(msg => {
      logger.warn(`\n
      ts:   ${msg.timestamp}
      topic: ${msg.topic}
      uriParams: ${msg.valueParsed.content.uriParams ?
          JSON.stringify(msg.valueParsed.content.uriParams) : ''
        }
      valueParsed:
      ${JSON.stringify(msg.valueParsed.content.payload, null, 2)}
      `.replaceAll(/^\s{6}/gm, ''))
    })
  }

  public print(messages: Array<MojaloopKafkaMessage>): void {
    messages.forEach(msg => {
      logger.warn(`\n
      ts:   ${msg.timestamp}
      topic: ${msg.topic}
      uriParams: ${msg.valueParsed.content.uriParams ?
          JSON.stringify(msg.valueParsed.content.uriParams) : ''
        }
      fspiop-source:      ${msg.valueParsed.content.headers['fspiop-source']}
      fspiop-destination: ${msg.valueParsed.content.headers['fspiop-destination']}
      valueParsed:
      ${JSON.stringify(msg.valueParsed.content.payload, null, 2)}
      `.replaceAll(/^\s{6}/gm, ''))
    })
  }

  /**
   * Sometimes we just want to check the last topics that were published to.
   */
  public spoolLastTopic(numMessages: number): Array<string> {
    const last = this.spoolLast(numMessages)
    return last.map(message => message.topic)
  }

  /**
   * Get the payload of the last _n_ messages produced across all topics.
   */
  public spoolLastPayload(numMessages: number): Array<any> {
    const last = this.spoolLast(numMessages)
    return last.map(message => message.valueParsed.content.payload)
  }

  /**
   * Replaces the global `Date` with one that reads a MockClock, so the application only sees time pass
   * when a test ticks the clock. Call it at the top of the test file, before anything captures `Date`.
   */
  public static injectPrngAndPatchDateGlobal(prng: PRNG, now: Date = new Date('2026-02-01T00:00:00.000Z')): MockClock {
    Harness._prng = prng
    const clock = new MockClock(prng, now)

    const OriginalDate = global.Date

    global.Date = class extends OriginalDate {
      constructor(...args: any[]) {
        if (args.length === 0) {
          super(clock.now.getTime())
        } else {
          // @ts-ignore
          super(...args)
        }
      }

      static now() {
        return clock.now.getTime()
      }

      static parse(str: string) {
        return OriginalDate.parse(str)
      }

      static UTC(...args: any[]) {
        return (OriginalDate.UTC as any)(...args)
      }
    } as any

    Harness._clock = clock
    return clock
  }
}

export type MojaloopKafkaMessage = {
  topic: string,
  valueStr: string,
  timestamp: number,
  partition: number,
  offset: number,
  valueParsed: {
    from: string,
    to: string,
    content: {
      uriParams: any
      context: any,
      headers: any,
      payload: any,
    },
    metadata: {
      event: any,
      'protocol.createdAt': number,
      trace: any
    }
  }
}
