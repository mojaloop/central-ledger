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

 * Mojaloop Foundation
 - Shashikant Hirugade <shirugade@mojaloop.io>

 --------------
 ******/

/**
 * Bulk transfers in the batch position handler.
 *
 * A bulk transfer's individual transfers reach the position handler as bulk-prepare, bulk-commit and
 * bulk-abort position messages (bulk-timeout-reserved is tested in handlers/timeouts/timeout.int.ts).
 * The batch position handler moves their funds like regular transfers, and sends each result to the
 * bulk processing handler (topic-bulk-processing), which sends the bulk callback once every individual
 * transfer has a result.
 *
 * The bulk prepare and bulk fulfil handlers need the bulk API adapter's object store, which this harness
 * doesn't run, so the tests send what they produce, one message per individual transfer, to the real
 * prepare and fulfil handlers.
 */

import { after, before, describe, it } from 'node:test'
import assert from 'node:assert'

import Harness, { MojaloopKafkaMessage } from '../../testing/harness/harness'
import * as ApiHelpers from '../../testing/api-helpers'
import { assertPositionDiff } from '../../testing/util'
import Config, { overrideForTesting } from '../../lib/config'
import Db from '../../lib/db'
import Metrics from '@mojaloop/central-services-metrics'
import { Enum, Util } from '@mojaloop/central-services-shared'
import { Util as StreamUtil } from '@mojaloop/central-services-stream'

import TransferFacade from '../../models/transfer/facade'
import handlerAll from '../transfers/handler'
import handlerPrepare from '../transfers/prepare'
import PositionBatchHandler from './handlerBatch'

const harness = Harness.getInstance()

const TOPIC_POSITION_BATCH = 'topic-transfer-position-batch'
// No position consumer is registered on this topic when the harness runs in BATCH mode.
const TOPIC_POSITION_UNCONSUMED = 'topic-transfer-position'
const TOPIC_BULK_PROCESSING = 'topic-bulk-processing'
const TOPIC_NOTIFICATION = 'topic-notification-event'

const BULK_TOPIC_MAP_KEYS = ['BULK_PREPARE', 'BULK_COMMIT', 'BULK_ABORT', 'BULK_TIMEOUT_RESERVED']

const PAYER = 'dfsp_bulk_payer'
const PAYEE = 'dfsp_bulk_payee'
// Net debit cap 150, plenty of liquidity: room for one transfer of 100.
const PAYER_NDC = 'dfsp_bulk_ndc'
// Liquidity cover 150, high net debit cap: room for one transfer of 100.
const PAYER_LIQ = 'dfsp_bulk_liq'

/** Points the given position actions at a topic, so their messages go there. */
const routePositionActions = (topicMapKeys: Array<string>, topic: string) => overrideForTesting({
  KAFKA_CONFIG: { EVENT_TYPE_ACTION_TOPIC_MAP: { POSITION: Object.fromEntries(topicMapKeys.map(key => [key, topic])) } }
} as any)

/** Points the given position actions at a topic with no consumer, runs fn, then points them back at the batch topic. */
const withPositionTopicUnconsumed = async <T>(topicMapKeys: Array<string>, fn: () => Promise<T>): Promise<T> => {
  routePositionActions(topicMapKeys, TOPIC_POSITION_UNCONSUMED)
  try {
    return await fn()
  } finally {
    routePositionActions(topicMapKeys, TOPIC_POSITION_BATCH)
  }
}

/**
 * Turns a transfer handler message into what the bulk prepare or bulk fulfil handler sends for an individual
 * transfer: the bulk action, and the bulk request's message id.
 */
const asBulkMessage = (message: any, action: string, bulkMessageId: string) => {
  const bulkMessage = structuredClone(message)
  bulkMessage.value.id = bulkMessageId
  bulkMessage.value.metadata.event.action = action
  return bulkMessage
}

/**
 * Sends the individual transfers of a bulk prepare to the real prepare handler, and returns the bulk-prepare
 * position messages it produced, without letting the registered batch consumer pick them up.
 */
const bulkPrepareWithoutPositionProcessing = (payments: Array<ApiHelpers.Payment>, bulkMessageId: string): Promise<Array<MojaloopKafkaMessage>> =>
  withPositionTopicUnconsumed(['BULK_PREPARE'], async () => {
    const positionMessages: Array<MojaloopKafkaMessage> = []
    for (const payment of payments) {
      const mark = harness.redpandaMark()
      await handlerPrepare.prepare(null, [asBulkMessage(payment.buildMessagePrepare(), 'bulk-prepare', bulkMessageId)])
      await harness.redpandaDrain(mark, 1)
      const [positionMessage] = harness.spoolLast(1)
      assert.equal(positionMessage.topic, TOPIC_POSITION_UNCONSUMED, 'routed by EVENT_TYPE_ACTION_TOPIC_MAP.POSITION.BULK_PREPARE')
      assert.equal(positionMessage.valueParsed.metadata.event.action, 'bulk-prepare')
      positionMessages.push(positionMessage)
    }
    return positionMessages
  })

/**
 * Sends the individual transfers of a bulk fulfil to the real fulfil handler, and returns the bulk-commit or
 * bulk-abort position messages it produced, without letting the registered batch consumer pick them up.
 */
const bulkFulfilWithoutPositionProcessing = (
  fulfilMessages: Array<any>,
  { topicMapKey, action }: { topicMapKey: 'BULK_COMMIT' | 'BULK_ABORT', action: 'bulk-commit' | 'bulk-abort' }
): Promise<Array<MojaloopKafkaMessage>> =>
  withPositionTopicUnconsumed([topicMapKey], async () => {
    const positionMessages: Array<MojaloopKafkaMessage> = []
    for (const fulfilMessage of fulfilMessages) {
      const mark = harness.redpandaMark()
      await handlerAll.fulfil(null, [fulfilMessage])
      await harness.redpandaDrain(mark, 1)
      const [positionMessage] = harness.spoolLast(1)
      assert.equal(positionMessage.topic, TOPIC_POSITION_UNCONSUMED, `routed by EVENT_TYPE_ACTION_TOPIC_MAP.POSITION.${topicMapKey}`)
      assert.equal(positionMessage.valueParsed.metadata.event.action, action)
      positionMessages.push(positionMessage)
    }
    return positionMessages
  })

/** The bulk fulfil handler's message for an individual transfer it commits: the payload has no transferId. */
const bulkCommitMessage = (payment: ApiHelpers.Payment, bulkMessageId: string) => {
  const message = asBulkMessage(payment.buildMessageFulfil('COMMITTED'), 'bulk-commit', bulkMessageId)
  delete message.value.content.payload.transferId
  return message
}

const bulkAbortMessage = (payment: ApiHelpers.Payment, bulkMessageId: string) =>
  asBulkMessage(payment.buildMessageAbort(), 'bulk-abort', bulkMessageId)

/** Builds a batch as the batch consumer would deliver it. Each delivery gets its own copy of the value, as from Kafka. */
const toBatch = (positionMessages: Array<MojaloopKafkaMessage>) => positionMessages.map(message => ({
  ...message,
  topic: TOPIC_POSITION_BATCH,
  value: structuredClone(message.valueParsed)
}))

/** Processes the position messages as a single batch, and returns the messages it produced. */
const processAsOneBatch = async (positionMessages: Array<MojaloopKafkaMessage>, expectedResults: number): Promise<Array<MojaloopKafkaMessage>> => {
  const mark = harness.redpandaMark()
  await PositionBatchHandler.positions(null, toBatch(positionMessages))
  await harness.redpandaDrain(mark, expectedResults)
  return expectedResults > 0 ? harness.spoolLast(expectedResults) : []
}

/** The transfer a result is for: the prepare payload's transferId, or the URI's id. */
const resultTransferId = (result: MojaloopKafkaMessage): string =>
  result.valueParsed.content.payload?.transferId ?? result.valueParsed.content.uriParams?.id

const resultFor = (results: Array<MojaloopKafkaMessage>, transferId: string): MojaloopKafkaMessage => {
  const found = results.filter(result => resultTransferId(result) === transferId)
  assert.equal(found.length, 1, `one result for ${transferId}`)
  return found[0]
}

/** The message's id. The bulk processing handler stores the bulk result under it. */
const messageIdOf = (message: MojaloopKafkaMessage): string | undefined => (message.valueParsed as { id?: string }).id

/** Checks that a result went to the bulk processing handler, as the given bulk action, under the bulk request's message id. */
const assertBulkResult = (result: MojaloopKafkaMessage, { action, status, bulkMessageId }: { action: string, status: 'success' | 'error', bulkMessageId: string }) => {
  assert.equal(result.topic, TOPIC_BULK_PROCESSING, 'sent to the bulk processing handler')
  assert.equal(result.valueParsed.metadata.event.type, 'bulk-processing')
  assert.equal(result.valueParsed.metadata.event.action, action)
  assert.equal(result.valueParsed.metadata.event.state.status, status)
  assert.equal(messageIdOf(result), bulkMessageId, 'under the bulk request\'s message id')
}

const getStateHistory = async (transferId: string): Promise<Array<string>> => {
  const rows = await Db.getKnex()('transferStateChange').where({ transferId }).orderBy('transferStateChangeId', 'asc').select('transferStateId')
  return rows.map((row: { transferStateId: string }) => row.transferStateId)
}

const countPositionChanges = async (transferId: string): Promise<number> => {
  const [row] = await Db.getKnex()('participantPositionChange AS ppc')
    .join('transferStateChange AS tsc', 'tsc.transferStateChangeId', 'ppc.transferStateChangeId')
    .where('tsc.transferId', transferId)
    .count({ count: '*' })
  return Number(row.count)
}

/** The number of batches the batch position handler has failed and rolled back. */
const countFailedBatches = async (): Promise<number> => {
  const histogram = Metrics.getHistogram(
    'transfer_position_batch',
    'Consume a batch of prepare transfer messages from the kafka topic and process them',
    ['success']
  )
  const { values } = await histogram.get()
  const failed = values.find((v: any) => v.metricName.endsWith('_count') && String(v.labels.success) === 'false')
  return failed?.value ?? 0
}

const assertReservedOnce = async (transferId: string) => {
  assert.deepEqual(await getStateHistory(transferId), ['RECEIVED_PREPARE', 'RESERVED'], `${transferId}: one RESERVED state change`)
  assert.equal(await countPositionChanges(transferId), 1, `${transferId}: one position change`)
}

const assertCommittedOnce = async (transferId: string) => {
  assert.deepEqual(await getStateHistory(transferId), ['RECEIVED_PREPARE', 'RESERVED', 'RECEIVED_FULFIL', 'COMMITTED'], `${transferId}: one COMMITTED state change`)
  assert.equal(await countPositionChanges(transferId), 2, `${transferId}: a reservation and one commit`)
}

const assertAbortedOnce = async (transferId: string) => {
  assert.deepEqual(await getStateHistory(transferId), ['RECEIVED_PREPARE', 'RESERVED', 'RECEIVED_ERROR', 'ABORTED_ERROR'], `${transferId}: one ABORTED_ERROR state change`)
  assert.equal(await countPositionChanges(transferId), 2, `${transferId}: a reservation and one release`)
}

const buildPayments = (payerFsp: string, transferIds: Array<string>, amount: string) =>
  transferIds.map(transferId => ApiHelpers.buildPayment()
    .deps(harness, handlerAll)
    .parties(payerFsp, PAYEE)
    .transferId(transferId)
    .amount(amount)
    .build())

/** Reserves the individual transfers of a bulk, with their bulk-prepare position messages in one batch. */
const bulkPrepareAndReserve = async (payments: Array<ApiHelpers.Payment>, bulkMessageId: string) => {
  const positionMessages = await bulkPrepareWithoutPositionProcessing(payments, bulkMessageId)
  await processAsOneBatch(positionMessages, payments.length)
}

describe('handlers/positions/handlerBatch: bulk transfers', () => {
  before(async () => {
    await harness.up('BATCH')
    await harness.setupGlobals()

    // The prepare and fulfil handlers commit their kafka offsets, so their consumers must be connected.
    await handlerAll.registerPrepareHandler()
    await handlerAll.registerFulfilHandler()

    // Route bulk position messages to the batch position handler, as a deployment does to use it for bulk.
    routePositionActions(BULK_TOPIC_MAP_KEYS, TOPIC_POSITION_BATCH)

    // Connect the bulk processing producer before the first batch. A producer is otherwise created on its
    // topic's first message, and a batch sends its results at the same time: each would connect its own
    // producer, only one is kept, and the others are never disconnected, so this process wouldn't exit.
    await StreamUtil.Producer.connectAll([{
      topicConfig: { topicName: TOPIC_BULK_PROCESSING },
      kafkaConfig: Util.Kafka.getKafkaConfig(Config.KAFKA_CONFIG, Enum.Kafka.Config.PRODUCER, 'BULK', 'PROCESSING')
    }])

    await ApiHelpers.createHub(harness, {
      currencies: ['USD'],
      settlementModels: [{
        name: 'DEFERRED_MULTILATERAL_NET_USD',
        settlementGranularity: 'NET',
        settlementInterchange: 'MULTILATERAL',
        settlementDelay: 'DEFERRED',
        currency: 'USD',
        requireLiquidityCheck: true,
        ledgerAccountType: 'POSITION',
        settlementAccountType: 'SETTLEMENT',
        autoPositionReset: true
      }]
    })
    for (const name of [PAYER, PAYEE]) {
      await ApiHelpers.createDfsp(harness, {
        name,
        currencies: ['USD'],
        isProxy: false,
        initialPostionsAndLimits: [{ initialPosition: 0, value: 100000 }],
        deposits: [10000]
      })
    }
    await ApiHelpers.createDfsp(harness, {
      name: PAYER_NDC,
      currencies: ['USD'],
      isProxy: false,
      initialPostionsAndLimits: [{ initialPosition: 0, value: 150 }],
      deposits: [10000]
    })
    await ApiHelpers.createDfsp(harness, {
      name: PAYER_LIQ,
      currencies: ['USD'],
      isProxy: false,
      initialPostionsAndLimits: [{ initialPosition: 0, value: 100000 }],
      deposits: [150]
    })
  })

  after(async () => {
    await harness.teardownGlobals()
    await harness.down()
  })

  describe('bulk-prepare', () => {
    it('reserves each individual transfer once, and sends each result to the bulk processing handler.', async () => {
      const [transferId, otherTransferId] = ['8000001', '8000002']
      const bulkMessageId = 'bulk-prepare-8000001'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      const positionMessages = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER, [transferId, otherTransferId], '100.00'), bulkMessageId)

      const results = await processAsOneBatch(positionMessages, 2)

      for (const id of [transferId, otherTransferId]) {
        const result = resultFor(results, id)
        assertBulkResult(result, { action: 'bulk-prepare', status: 'success', bulkMessageId })
        assert.equal(result.valueParsed.content.payload.amount.amount, '100.00', `${id}: the prepare`)
        await assertReservedOnce(id)
      }
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 200 })
    })

    it('applies the net debit cap to the individual transfers in one batch together.', async () => {
      const transferIds = ['8000011', '8000012', '8000013']
      const bulkMessageId = 'bulk-prepare-8000011'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER_NDC, 'USD')
      const positionMessages = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER_NDC, transferIds, '100.00'), bulkMessageId)

      const results = await processAsOneBatch(positionMessages, 3)

      const states = await Promise.all(transferIds.map(async id => (await TransferFacade.getById(id)).transferState))
      assert.deepEqual(states, ['RESERVED', 'ABORTED_REJECTED', 'ABORTED_REJECTED'], 'only the first individual transfer fits the net debit cap')
      assertBulkResult(resultFor(results, '8000011'), { action: 'bulk-prepare', status: 'success', bulkMessageId })
      for (const id of ['8000012', '8000013']) {
        const result = resultFor(results, id)
        assertBulkResult(result, { action: 'bulk-prepare', status: 'error', bulkMessageId })
        assert.equal(result.valueParsed.content.payload.errorInformation.errorCode, '4200', `${id}: payer limit error`)
      }
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER_NDC, 'USD'), { posted: 100 })
    })

    it('applies the liquidity cover to the individual transfers in one batch together.', async () => {
      const transferIds = ['8000021', '8000022']
      const bulkMessageId = 'bulk-prepare-8000021'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER_LIQ, 'USD')
      const positionMessages = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER_LIQ, transferIds, '100.00'), bulkMessageId)

      const results = await processAsOneBatch(positionMessages, 2)

      const states = await Promise.all(transferIds.map(async id => (await TransferFacade.getById(id)).transferState))
      assert.deepEqual(states, ['RESERVED', 'ABORTED_REJECTED'], 'only the first individual transfer fits the liquidity cover')
      const rejected = resultFor(results, '8000022')
      assertBulkResult(rejected, { action: 'bulk-prepare', status: 'error', bulkMessageId })
      assert.equal(rejected.valueParsed.content.payload.errorInformation.errorCode, '4001', 'insufficient liquidity')
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER_LIQ, 'USD'), { posted: 100 })
    })

    it('reserves once, with one result, when two copies are in one batch.', async () => {
      const transferId = '8000031'
      const bulkMessageId = 'bulk-prepare-8000031'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      const [positionMessage] = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER, [transferId], '100.00'), bulkMessageId)

      const results = await processAsOneBatch([positionMessage, positionMessage], 1)

      assertBulkResult(resultFor(results, transferId), { action: 'bulk-prepare', status: 'success', bulkMessageId })
      await assertReservedOnce(transferId)
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 100 })
    })

    it('does nothing, and sends no second result, when a copy is replayed after the first was committed.', async () => {
      const transferId = '8000041'
      const bulkMessageId = 'bulk-prepare-8000041'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      const [positionMessage] = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER, [transferId], '100.00'), bulkMessageId)
      await processAsOneBatch([positionMessage], 1)

      // The replay comes with another transfer's prepare, to know when the batch's results have all been produced.
      const [otherPositionMessage] = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER, ['8000042'], '100.00'), bulkMessageId)
      const results = await processAsOneBatch([positionMessage, otherPositionMessage], 1)

      assert.equal(resultTransferId(results[0]), '8000042', 'only the other transfer has a result')
      await assertReservedOnce(transferId)
      await assertReservedOnce('8000042')
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 200 })
    })

    it('reserves once, with one result, when two batches with the same message run at the same time.', async () => {
      const transferId = '8000051'
      const bulkMessageId = 'bulk-prepare-8000051'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      const [positionMessage] = await bulkPrepareWithoutPositionProcessing(buildPayments(PAYER, [transferId], '100.00'), bulkMessageId)

      const failedBatchesStart = await countFailedBatches()
      const mark = harness.redpandaMark()
      await Promise.all([
        PositionBatchHandler.positions(null, toBatch([positionMessage])),
        PositionBatchHandler.positions(null, toBatch([positionMessage]))
      ])
      await harness.redpandaDrain(mark, 1)

      assert.equal(await countFailedBatches(), failedBatchesStart, 'neither batch failed')
      assertBulkResult(harness.spoolLast(1)[0], { action: 'bulk-prepare', status: 'success', bulkMessageId })
      await assertReservedOnce(transferId)
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 100 })
    })
  })

  describe('bulk-commit', () => {
    it('credits the payee once, with one result, when two copies are in one batch.', async () => {
      const [transferId, otherTransferId] = ['8000101', '8000102']
      const payments = buildPayments(PAYER, [transferId, otherTransferId], '100.00')
      await bulkPrepareAndReserve(payments, 'bulk-prepare-8000101')
      const bulkMessageId = 'bulk-fulfil-8000101'
      const payeeStart = await ApiHelpers.getPositionAccount(PAYEE, 'USD')
      const [commitMessage, otherCommitMessage] = await bulkFulfilWithoutPositionProcessing(
        payments.map(payment => bulkCommitMessage(payment, bulkMessageId)),
        { topicMapKey: 'BULK_COMMIT', action: 'bulk-commit' }
      )

      const results = await processAsOneBatch([commitMessage, commitMessage, otherCommitMessage], 2)

      for (const id of [transferId, otherTransferId]) {
        assertBulkResult(resultFor(results, id), { action: 'bulk-commit', status: 'success', bulkMessageId })
        await assertCommittedOnce(id)
      }
      assertPositionDiff('payee', payeeStart, await ApiHelpers.getPositionAccount(PAYEE, 'USD'), { posted: -200 })
    })
  })

  describe('bulk-abort', () => {
    it('releases the payer once, with one result carrying the payee\'s error, when two copies are in one batch.', async () => {
      const transferId = '8000201'
      const payments = buildPayments(PAYER, [transferId], '100.00')
      const payerStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      await bulkPrepareAndReserve(payments, 'bulk-prepare-8000201')
      const bulkMessageId = 'bulk-fulfil-8000201'
      const [abortMessage] = await bulkFulfilWithoutPositionProcessing(
        [bulkAbortMessage(payments[0], bulkMessageId)],
        { topicMapKey: 'BULK_ABORT', action: 'bulk-abort' }
      )
      assert.ok(abortMessage.valueParsed.content.context?.cyrilResult?.positionChanges?.length, 'the bulk-abort carries a cyrilResult')

      const failedBatchesStart = await countFailedBatches()
      const results = await processAsOneBatch([abortMessage, abortMessage], 1)

      assert.equal(await countFailedBatches(), failedBatchesStart, 'the batch did not fail')
      const result = resultFor(results, transferId)
      assertBulkResult(result, { action: 'bulk-abort', status: 'error', bulkMessageId })
      assert.equal(result.valueParsed.content.payload.errorInformation.errorCode, '5100', 'the payee\'s error')
      await assertAbortedOnce(transferId)
      assertPositionDiff('payer', payerStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 0 })
    })
  })

  describe('mixed batches', () => {
    it('processes regular and bulk messages for one payer in one batch, each result to its own handler.', async () => {
      const [bulkTransferId, regularTransferId] = ['8000301', '8000302']
      const bulkMessageId = 'bulk-prepare-8000301'
      const positionStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      const [bulkPayment, regularPayment] = buildPayments(PAYER, [bulkTransferId, regularTransferId], '100.00')
      const [bulkPositionMessage] = await bulkPrepareWithoutPositionProcessing([bulkPayment], bulkMessageId)
      const regularPositionMessage = await withPositionTopicUnconsumed(['PREPARE'], async () => {
        const mark = harness.redpandaMark()
        await handlerPrepare.prepare(null, [regularPayment.buildMessagePrepare()])
        await harness.redpandaDrain(mark, 1)
        return harness.spoolLast(1)[0]
      })

      const results = await processAsOneBatch([bulkPositionMessage, regularPositionMessage], 2)

      assertBulkResult(resultFor(results, bulkTransferId), { action: 'bulk-prepare', status: 'success', bulkMessageId })
      const regularResult = resultFor(results, regularTransferId)
      assert.equal(regularResult.topic, TOPIC_NOTIFICATION, 'the regular result goes to the notification topic')
      assert.equal(regularResult.valueParsed.metadata.event.action, 'prepare')
      await assertReservedOnce(bulkTransferId)
      await assertReservedOnce(regularTransferId)
      assertPositionDiff('payer', positionStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 200 })
    })
  })

  describe('through the batch position consumer', () => {
    it('reserves and commits an individual transfer, and releases another, routed by the bulk topic map keys.', async () => {
      const [committedId, abortedId] = ['8000401', '8000402']
      const [toCommit, toAbort] = buildPayments(PAYER, [committedId, abortedId], '100.00')
      const payerStart = await ApiHelpers.getPositionAccount(PAYER, 'USD')
      const payeeStart = await ApiHelpers.getPositionAccount(PAYEE, 'USD')

      // Each handler call produces a position message to the batch topic, which the registered batch consumer
      // processes, producing one result.
      const sendAndWaitForResult = async (send: () => Promise<unknown>, transferId: string, action: string): Promise<MojaloopKafkaMessage> => {
        const mark = harness.redpandaMark()
        await send()
        await harness.redpandaDrain(mark, 2)
        const produced = harness.spoolLast(2)
        const positionMessage = produced.find(message => message.topic === TOPIC_POSITION_BATCH)
        assert.ok(positionMessage, `${transferId}: the ${action} position message went to the batch topic`)
        assert.equal(positionMessage.valueParsed.metadata.event.action, action)
        const result = produced.find(message => message.topic === TOPIC_BULK_PROCESSING)
        assert.ok(result, `${transferId}: the ${action} result went to the bulk processing handler`)
        return result
      }

      for (const [payment, id] of [[toCommit, committedId], [toAbort, abortedId]] as const) {
        const result = await sendAndWaitForResult(
          () => handlerPrepare.prepare(null, [asBulkMessage(payment.buildMessagePrepare(), 'bulk-prepare', 'bulk-prepare-8000401')]),
          id,
          'bulk-prepare'
        )
        assertBulkResult(result, { action: 'bulk-prepare', status: 'success', bulkMessageId: 'bulk-prepare-8000401' })
      }

      const commitResult = await sendAndWaitForResult(() => handlerAll.fulfil(null, [bulkCommitMessage(toCommit, 'bulk-fulfil-8000401')]), committedId, 'bulk-commit')
      assertBulkResult(commitResult, { action: 'bulk-commit', status: 'success', bulkMessageId: 'bulk-fulfil-8000401' })
      const abortResult = await sendAndWaitForResult(() => handlerAll.fulfil(null, [bulkAbortMessage(toAbort, 'bulk-fulfil-8000401')]), abortedId, 'bulk-abort')
      assertBulkResult(abortResult, { action: 'bulk-abort', status: 'error', bulkMessageId: 'bulk-fulfil-8000401' })

      await assertCommittedOnce(committedId)
      await assertAbortedOnce(abortedId)
      assertPositionDiff('payer', payerStart, await ApiHelpers.getPositionAccount(PAYER, 'USD'), { posted: 100 })
      assertPositionDiff('payee', payeeStart, await ApiHelpers.getPositionAccount(PAYEE, 'USD'), { posted: -100 })
    })
  })
})
