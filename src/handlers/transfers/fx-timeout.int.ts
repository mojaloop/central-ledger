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

import { after, before, describe, it } from "node:test"
import Harness from '../../testing/harness/harness'
import { Snapshot } from "../../testing/snapshot"
import * as ApiHelpers from '../../testing/api-helpers'
import assert from "node:assert"
import { assertPositionDiff, sleepSeconds } from "../../testing/util"
import TimeoutHandler from '../timeouts/handler'
import Db from '../../lib/db'

const harness = Harness.getInstance()
let PrepareHandler: any
let TransferHandler: any
let PositionBatchHandler: any
let ExternalParticipantCached: any
let TransferFacade: any
let FxTransferService: any
let proxyCache: any

describe('handlers/fx-timeout', () => {
  before(async () => {
    await harness.up('BATCH')
    await harness.setupGlobals()

    // Import after bringing up the harness, so that global config is overriden.
    TransferHandler = require('./handler')
    PrepareHandler = require('./prepare')
    PositionBatchHandler = require('../positions/handlerBatch')
    TransferFacade = require('../../models/transfer/facade')
    FxTransferService = require('../../domain/fx/index')
    ExternalParticipantCached = require('../../models/participant/externalParticipantCached')
    proxyCache = require('../../lib/proxyCache')
    await proxyCache.connect()
    await TransferHandler.registerPrepareHandler()
    await TransferHandler.registerFulfilHandler()

    // Create the hub accounts + settlement model.
    const createHubPayload: ApiHelpers.CreateHubPayload = {
      currencies: ['BWP', 'USD'],
      settlementModels: [
        {
          name: `DEFERRED_MULTILATERAL_NET_BWP`,
          settlementGranularity: "NET",
          settlementInterchange: "MULTILATERAL",
          settlementDelay: "DEFERRED",
          currency: 'BWP',
          requireLiquidityCheck: true,
          ledgerAccountType: "POSITION",
          settlementAccountType: "SETTLEMENT",
          autoPositionReset: true
        },
        {
          name: `DEFERRED_MULTILATERAL_NET_USD`,
          settlementGranularity: "NET",
          settlementInterchange: "MULTILATERAL",
          settlementDelay: "DEFERRED",
          currency: 'USD',
          requireLiquidityCheck: true,
          ledgerAccountType: "POSITION",
          settlementAccountType: "SETTLEMENT",
          autoPositionReset: true
        }
      ]
    }
    await ApiHelpers.createHub(harness, createHubPayload)
    // Create 2 test dfsps to transfer between.
    await ApiHelpers.createDfsp(harness, {
      name: 'dfsp_a',
      currencies: ['BWP'],
      isProxy: false,
      initialPostionsAndLimits: [{ initialPosition: 0, value: 100000 }],
      deposits: [10000]
    })
    await ApiHelpers.createDfsp(harness, {
      name: 'dfsp_b',
      currencies: ['BWP', 'USD'],
      isProxy: false,
      initialPostionsAndLimits: [
        { initialPosition: 0, value: 100000 },
        { initialPosition: 0, value: 100000 }
      ],
      deposits: [10000, 10000]
    })
    await ApiHelpers.createDfsp(harness, {
      name: 'dfsp_a_proxy',
      currencies: ['BWP', 'USD'],
      isProxy: true,
      initialPostionsAndLimits: [
        { initialPosition: 0, value: 100000 },
        { initialPosition: 0, value: 100000 }
      ],
      deposits: [10000, 10000]
    })
    await ApiHelpers.createDfsp(harness, {
      name: 'dfsp_b_proxy',
      currencies: ['BWP', 'USD'],
      isProxy: true,
      initialPostionsAndLimits: [
        { initialPosition: 0, value: 100000 },
        { initialPosition: 0, value: 100000 }
      ],
      deposits: [10000, 10000]
    })
    await ApiHelpers.createDfsp(harness, {
      name: 'fxp_a',
      currencies: ['BWP', 'USD'],
      isProxy: false,
      initialPostionsAndLimits: [
        { initialPosition: 0, value: 100000 },
        { initialPosition: 0, value: 100000 }
      ],
      deposits: [10000, 10000]
    })

    // Set up the proxy1 currencies.
    await proxyCache.getCache().addDfspIdToProxyMapping('external_dfsp_a', 'dfsp_a_proxy')
    await proxyCache.getCache().addDfspIdToProxyMapping('external_dfsp_b', 'dfsp_b_proxy')

    // Create payment of $100.00 USD from dfsp_a to dfsp_b with id 1000001.
    await ApiHelpers.buildPayment()
      .deps(harness, TransferHandler)
      .parties('dfsp_a', 'dfsp_b')
      .transferId('1000001')
      .amount('1.00', 'BWP')
      .build()
      .prepareAndFulfil()
  })

  after(async () => {
    await proxyCache.disconnect()
    await harness.teardownGlobals()
    await harness.down()
  })

  it('FX Transfer expires without dependent transfer, then resets the position', async () => {
    const positionPayerPre = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    const forex = ApiHelpers.buildForex()
      .deps(harness, TransferHandler)
      .commitRequestId('8000001')
      .determiningTransferId('9000001')
      .parties('dfsp_a', 'fxp_a')
      .amountSource('100.00', 'BWP')
      .amountTarget('10.00', 'USD')
      .expiry(1)
      .build()

    await forex.prepare()

    const positionPayerPostPrepare = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    assertPositionDiff('payer', positionPayerPre, positionPayerPostPrepare, { posted: 100 })

    let fxTransfer = await FxTransferService.getByIdLight('8000001')
    assert.equal(fxTransfer.fxTransferState, 'RESERVED')

    await sleepSeconds(10)
    const resultTimeout = await TimeoutHandler.timeout()
    assert(resultTimeout)
    // Annoyingly the timeout handler still includes aborted transfers in timeouts.
    const fxTransfers = resultTimeout.fxTransferTimeoutList
      .filter((transfer: any) => transfer.transferStateId === 'RESERVED_TIMEOUT')
    Snapshot.from(`[
      {
        "fxTransferTimeoutId": 1,
        "commitRequestId": "8000001",
        "expirationDate": :ignore
        "createdDate": :ignore
        "transferStateId": "RESERVED_TIMEOUT",
        "initiatingParticipantCurrencyId": null,
        "initiatingFsp": "dfsp_a",
        "counterPartyFsp": "fxp_a",
        "counterPartyParticipantCurrencyId": :ignore
        "effectedParticipantCurrencyId": :ignore
        "externalInitiatingFspName": null,
        "externalCounterPartyFspName": null
      }
    ]`).checkUnwrap(fxTransfers)
    assert(fxTransfers.length === 1)
    await harness.drainMessages(2, '8000001')

    fxTransfer = await FxTransferService.getByIdLight('8000001')
    assert.equal(fxTransfer.fxTransferState, 'EXPIRED_RESERVED')
    const positionPayerPostTimeout = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    assertPositionDiff('payer', positionPayerPre, positionPayerPostTimeout, { posted: 0 })
  })

  it('FX + dependent transfer timeout resets both payer and FXP target currency positions.', async () => {
    const positionPayerPre = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    const positionFxpBwpPre = await ApiHelpers.getPositionAccount('fxp_a', 'BWP')
    const positionFxpUsdPre = await ApiHelpers.getPositionAccount('fxp_a', 'USD')

    const forex = ApiHelpers.buildForex()
      .deps(harness, TransferHandler)
      .commitRequestId('8000002')
      .determiningTransferId('9000002')
      .parties('dfsp_a', 'fxp_a')
      .amountSource('100.00', 'BWP')
      .amountTarget('10.00', 'USD')
      .expiry(30)
      .build()

    await forex.prepare()

    const positionPayerPostFxPrepare = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    assertPositionDiff('payer', positionPayerPre, positionPayerPostFxPrepare, { posted: 100 })

    await forex.fulfil()

    let fxTransfer = await FxTransferService.getByIdLight('8000002')
    assert.equal(fxTransfer.fxTransferState, 'RECEIVED_FULFIL_DEPENDENT')

    const payment = ApiHelpers.buildPayment()
      .deps(harness, TransferHandler)
      .parties('dfsp_a', 'dfsp_b')
      .transferId('9000002')
      .amount('10.00', 'USD')
      .expiry(1)
      .fx('8000002')
      .build()

    await payment.prepare()

    // Now time out the payment.
    await sleepSeconds(10)
    const resultTimeout = await TimeoutHandler.timeout()
    assert(resultTimeout)
    // Annoyingly the timeout handler still includes aborted transfers in timeouts.
    const transfers = resultTimeout.transferTimeoutList
      .filter((transfer: any) => transfer.transferStateId === 'RESERVED_TIMEOUT')
    Snapshot.from(`[
      {
        "transferTimeoutId": :ignore
        "transferId": "9000002",
        "expirationDate": :ignore
        "createdDate": :ignore
        "transferStateId": "RESERVED_TIMEOUT",
        "payerParticipantCurrencyId": null,
        "payerFsp": "dfsp_a",
        "payeeFsp": "dfsp_b",
        "payeeParticipantCurrencyId": :ignore
        "bulkTransferId": null,
        "effectedParticipantCurrencyId": :ignore
        "externalPayerName": null,
        "externalPayeeName": null
      }
    ]`).checkUnwrap(transfers)
    assert(transfers.length === 1)
    await harness.drainMessages(2,'8000002')
    await harness.drainMessages(2,'9000002')

    const transfer = await TransferFacade.getById('9000002')
    assert.equal(transfer.transferState, 'EXPIRED_RESERVED')

    const positionPayerPostTimeout = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    assertPositionDiff('payer', positionPayerPre, positionPayerPostTimeout, { posted: 0 })

    const positionFxpUsdPostTimeout = await ApiHelpers.getPositionAccount('fxp_a', 'USD')
    assertPositionDiff('payer', positionFxpUsdPre, positionFxpUsdPostTimeout, { posted: 0 })
  })

  it('does not expire a conversion whose transfer was fulfilled in time, and the held commit completes both.', async () => {
    const [commitRequestId, transferId] = ['8000003', '9000003']
    const payerBwpPre = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    const fxpBwpPre = await ApiHelpers.getPositionAccount('fxp_a', 'BWP')
    const fxpUsdPre = await ApiHelpers.getPositionAccount('fxp_a', 'USD')
    const payeeUsdPre = await ApiHelpers.getPositionAccount('dfsp_b', 'USD')

    // Conversion expires soon (E1); the transfer much later (E2 > E1), as the SDK does.
    const forex = ApiHelpers.buildForex()
      .deps(harness, TransferHandler)
      .commitRequestId(commitRequestId)
      .determiningTransferId(transferId)
      .parties('dfsp_a', 'fxp_a')
      .amountSource('100.00', 'BWP')
      .amountTarget('10.00', 'USD')
      .expiry(1)
      .build()
    await forex.prepare()
    // A sweep runs while the conversion is RESERVED, so the conversion is registered for its own expiry.
    await TimeoutHandler.timeout()
    await forex.fulfil()
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'RECEIVED_FULFIL_DEPENDENT')

    const payment = ApiHelpers.buildPayment()
      .deps(harness, TransferHandler)
      .parties('dfsp_a', 'dfsp_b')
      .transferId(transferId)
      .amount('10.00', 'USD')
      .expiry(60)
      .fx(commitRequestId)
      .build()
    await payment.prepare()

    // The payee fulfils on time; its commit position message is held, as by a lagging position handler.
    harness.skipNextPositionMessage(transferId)
    let mark = harness.redpandaMark()
    await TransferHandler.fulfil(null, payment.buildMessageFulfil('COMMITTED'))
    await harness.redpandaDrain(mark, 1)
    const [commitMessage] = harness.spoolLast(1)
    assert.equal(commitMessage.valueParsed.metadata.event.action, 'commit')
    assert.equal((await TransferFacade.getById(transferId)).transferState, 'RECEIVED_FULFIL')

    // The conversion's expiry passes: the sweep leaves it alone, as its transfer is fulfilled.
    await sleepSeconds(10)
    mark = harness.redpandaMark()
    await TimeoutHandler.timeout()
    await sleepSeconds(2)
    assert.equal(harness.redpandaMark(), mark, 'the sweep sent nothing')
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'RECEIVED_FULFIL_DEPENDENT', 'the conversion is not expired')
    assertPositionDiff('payer', payerBwpPre, await ApiHelpers.getPositionAccount('dfsp_a', 'BWP'), { posted: 100 })

    // The position handler catches up with the held commit.
    mark = harness.redpandaMark()
    await PositionBatchHandler.positions(null, [{ ...commitMessage, value: structuredClone(commitMessage.valueParsed) }])
    // The chain's follow-up position message, the conversion's commit notification, and the transfer's.
    await harness.redpandaDrain(mark, 3)
    const messages = harness.spoolLast(3)

    assert.equal((await TransferFacade.getById(transferId)).transferState, 'COMMITTED')
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'COMMITTED')
    const fxNotification = messages.find(m => m.valueParsed.content.uriParams?.id === commitRequestId)
    assert(fxNotification, 'the FXP is notified')
    assert.equal(fxNotification.valueParsed.to, 'fxp_a')
    assert.equal(fxNotification.valueParsed.content.payload.conversionState, 'COMMITTED')
    assertPositionDiff('payer', payerBwpPre, await ApiHelpers.getPositionAccount('dfsp_a', 'BWP'), { posted: 100 })
    assertPositionDiff('payee', fxpBwpPre, await ApiHelpers.getPositionAccount('fxp_a', 'BWP'), { posted: -100 })
    assertPositionDiff('payer', fxpUsdPre, await ApiHelpers.getPositionAccount('fxp_a', 'USD'), { posted: 10 })
    assertPositionDiff('payee', payeeUsdPre, await ApiHelpers.getPositionAccount('dfsp_b', 'USD'), { posted: -10 })
  })

  const countRegistered = async (commitRequestIds: Array<string>) =>
    Number((await Db.getKnex()('fxTransferTimeout').whereIn('commitRequestId', commitRequestIds).count({ count: '*' }))[0].count)
  const registeredExpiry = async (commitRequestId: string) =>
    (await Db.getKnex()('fxTransferTimeout').where({ commitRequestId }).first('expirationDate')).expirationDate.getTime()
  const conversionExpiry = async (commitRequestId: string) =>
    (await Db.getKnex()('fxTransfer').where({ commitRequestId }).first('expirationDate')).expirationDate.getTime()

  const buildConversion = (commitRequestId: string, determiningTransferId: string, expirySeconds: number) => ApiHelpers.buildForex()
    .deps(harness, TransferHandler)
    .commitRequestId(commitRequestId)
    .determiningTransferId(determiningTransferId)
    .parties('dfsp_a', 'fxp_a')
    .amountSource('100.00', 'BWP')
    .amountTarget('10.00', 'USD')
    .expiry(expirySeconds)
    .build()

  it('registers a second conversion of a transfer whose first conversion is already registered.', async () => {
    await buildConversion('8000006', '9000006', 60).prepare()
    await TimeoutHandler.timeout()
    assert.equal(await countRegistered(['8000006']), 1)
    const firstRegistration = await registeredExpiry('8000006')

    await buildConversion('8000007', '9000006', 120).prepare()
    await assert.doesNotReject(TimeoutHandler.timeout(), 'the sweep does not fail')
    assert.equal(await countRegistered(['8000006', '8000007']), 2, 'each conversion registered once')
    assert.equal(await registeredExpiry('8000006'), firstRegistration, 'the existing registration is kept')
    assert.equal(await registeredExpiry('8000007'), await conversionExpiry('8000007'), 'the new conversion has its own expiry')
  })

  it('registers two conversions of one transfer that are reserved between two sweeps.', async () => {
    await TimeoutHandler.timeout()
    await buildConversion('8000004', '9000004', 120).prepare()
    await buildConversion('8000005', '9000004', 60).prepare()

    await assert.doesNotReject(TimeoutHandler.timeout(), 'the sweep does not fail')
    assert.equal(await countRegistered(['8000004', '8000005']), 2, 'each conversion registered once')
    const earlier = await conversionExpiry('8000005')
    assert.equal(await registeredExpiry('8000004'), earlier, 'the earlier expiry')
    assert.equal(await registeredExpiry('8000005'), earlier, 'the earlier expiry, for both')
  })

  const buildTransferFor = (transferId: string, commitRequestId: string, expirySeconds: number) => ApiHelpers.buildPayment()
    .deps(harness, TransferHandler)
    .parties('dfsp_a', 'dfsp_b')
    .transferId(transferId)
    .amount('10.00', 'USD')
    .expiry(expirySeconds)
    .fx(commitRequestId)
    .build()

  const assertExpiryNotified = (messages: Array<any>, to: string) => {
    const notification = messages.find(m => m.topic === 'topic-notification-event')
    assert(notification, 'a notification is sent')
    assert.equal(notification.valueParsed.to, to)
    assert.equal(notification.valueParsed.content.payload.errorInformation.errorCode, '3303', 'transfer expired')
  }

  it('expires a fulfilled conversion whose transfer never arrives, when no sweep ran while it was reserved.', async () => {
    const commitRequestId = '8000008'
    const payerBwpPre = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    const forex = buildConversion(commitRequestId, '9000008', 1)
    await forex.prepare()
    await forex.fulfil()
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'RECEIVED_FULFIL_DEPENDENT')

    await sleepSeconds(10)
    await TimeoutHandler.timeout()
    assertExpiryNotified(await harness.drainMessages(2, commitRequestId), 'dfsp_a')
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'EXPIRED_RESERVED')
    assertPositionDiff('payer', payerBwpPre, await ApiHelpers.getPositionAccount('dfsp_a', 'BWP'), { posted: 0 })
  })

  it('expires an accepted conversion with no transfer at its own expiry, when a sweep ran before the acceptance.', async () => {
    const commitRequestId = '8000011'
    const payerBwpPre = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
    const forex = buildConversion(commitRequestId, '9000011', 1)
    await forex.prepare()
    await TimeoutHandler.timeout()
    await forex.fulfil()

    await sleepSeconds(10)
    await TimeoutHandler.timeout()
    assertExpiryNotified(await harness.drainMessages(2, commitRequestId), 'dfsp_a')
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'EXPIRED_RESERVED')
    assertPositionDiff('payer', payerBwpPre, await ApiHelpers.getPositionAccount('dfsp_a', 'BWP'), { posted: 0 })
  })

  for (const sweepBeforeAcceptance of [true, false]) {
    it(`expires an accepted conversion and its reserved transfer at the conversion's expiry, ${sweepBeforeAcceptance ? 'when a sweep ran' : 'when no sweep ran'} before the acceptance.`, async () => {
      const [commitRequestId, transferId] = sweepBeforeAcceptance ? ['8000012', '9000012'] : ['8000013', '9000013']
      const payerBwpPre = await ApiHelpers.getPositionAccount('dfsp_a', 'BWP')
      const fxpUsdPre = await ApiHelpers.getPositionAccount('fxp_a', 'USD')
      const forex = buildConversion(commitRequestId, transferId, 1)
      await forex.prepare()
      if (sweepBeforeAcceptance) await TimeoutHandler.timeout()
      await forex.fulfil()
      await buildTransferFor(transferId, commitRequestId, 60).prepare()

      await sleepSeconds(10)
      await TimeoutHandler.timeout()
      assert.notEqual((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'RECEIVED_FULFIL_DEPENDENT', 'the conversion is expired at its own expiry')
      assertExpiryNotified(await harness.drainMessages(2, commitRequestId), 'dfsp_a')
      assertExpiryNotified(await harness.drainMessages(2, transferId), 'dfsp_a')
      assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'EXPIRED_RESERVED')
      assert.equal((await TransferFacade.getById(transferId)).transferState, 'EXPIRED_RESERVED')
      assertPositionDiff('payer', payerBwpPre, await ApiHelpers.getPositionAccount('dfsp_a', 'BWP'), { posted: 0 })
      assertPositionDiff('payer', fxpUsdPre, await ApiHelpers.getPositionAccount('fxp_a', 'USD'), { posted: 0 })
    })
  }

  it('does not expire an accepted conversion whose transfer was fulfilled in time, when no sweep ran before the acceptance.', async () => {
    const [commitRequestId, transferId] = ['8000014', '9000014']
    const forex = buildConversion(commitRequestId, transferId, 1)
    await forex.prepare()
    await forex.fulfil()
    const payment = buildTransferFor(transferId, commitRequestId, 60)
    await payment.prepare()

    harness.skipNextPositionMessage(transferId)
    let mark = harness.redpandaMark()
    await TransferHandler.fulfil(null, payment.buildMessageFulfil('COMMITTED'))
    await harness.redpandaDrain(mark, 1)
    const [commitMessage] = harness.spoolLast(1)

    await sleepSeconds(10)
    await TimeoutHandler.timeout()
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'RECEIVED_FULFIL_DEPENDENT', 'the conversion is not expired')

    mark = harness.redpandaMark()
    await PositionBatchHandler.positions(null, [{ ...commitMessage, value: structuredClone(commitMessage.valueParsed) }])
    await harness.redpandaDrain(mark, 3)
    assert.equal((await TransferFacade.getById(transferId)).transferState, 'COMMITTED')
    assert.equal((await FxTransferService.getByIdLight(commitRequestId)).fxTransferState, 'COMMITTED')
  })
})
