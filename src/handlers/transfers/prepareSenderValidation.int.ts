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
 * Prepare validation when the payer (initiating FSP) or the payee (FXP) is in another scheme, end to
 * end: the real prepare handler and the batch position handler, against a real database, Kafka and
 * proxy cache.
 *
 * A payer in this scheme sends its own prepare: FSPIOP-Source is the payer. A payer in another scheme
 * sends it through its proxy, which sets FSPIOP-Proxy to its own id (ml-api-adapter checks it against the
 * authenticated caller): FSPIOP-Proxy is the payer's proxy and FSPIOP-Source is the payer. The parties
 * (or their proxies) must be active. Any other prepare gets an error sent back to its sender, the transfer
 * is saved as INVALID, and no position changes.
 */

import { after, before, describe, it } from 'node:test'
import assert from 'node:assert'

import Harness, { MojaloopKafkaMessage } from '../../testing/harness/harness'
import * as ApiHelpers from '../../testing/api-helpers'
import { assertPositionDiff, sleepSeconds } from '../../testing/util'

const harness = Harness.getInstance()
let TransferHandler: any
let TransferFacade: any
let FxTransferService: any
let Participant: any
let proxyCache: any

const TOPIC_NOTIFICATION = 'topic-notification-event'

const DFSP_A = 'dfsp_sv_a'
const DFSP_B = 'dfsp_sv_b'
const FXP = 'fxp_sv'
const INACTIVE_DFSP = 'dfsp_sv_inactive'
const PROXY = 'dfsp_sv_proxy'
const INACTIVE_PROXY = 'dfsp_sv_inactive_proxy'
// DFSPs in another scheme, reached through PROXY (or INACTIVE_PROXY).
const EXTERNAL_PAYER = 'external_sv_payer'
const EXTERNAL_PAYEE = 'external_sv_payee'
const EXTERNAL_FXP = 'external_sv_fxp'
const EXTERNAL_PAYER_INACTIVE_PROXY = 'external_sv_payer_inactive_proxy'

const PROXY_ERROR = 'Generic validation error - FSPIOP-Proxy header should match the payer proxy'
const PROXY_NOT_ALLOWED_ERROR = 'Generic validation error - FSPIOP-Proxy is not allowed for a payer in this scheme'
const SOURCE_ERROR = 'Generic validation error - FSPIOP-Source header should match Payer'
const inactiveError = (name: string) => `Generic validation error - Participant ${name} is inactive`

type Headers = { source: string, proxy?: string }

/** Sets the prepare's sender headers, as ml-api-adapter would deliver them. */
const withSender = (message: any, { source, proxy }: Headers) => {
  const headers = message.value.content.headers
  headers['fspiop-source'] = source
  if (proxy) {
    headers['fspiop-proxy'] = proxy
  } else {
    delete headers['fspiop-proxy']
  }
  message.value.from = source
  return message
}

/** Sends the prepare to the prepare handler and returns the messages it produced. */
const sendPrepare = async (message: any, expectedMessages: number): Promise<Array<MojaloopKafkaMessage>> => {
  const mark = harness.redpandaMark()
  await TransferHandler.prepare(null, message)
  await harness.redpandaDrain(mark, expectedMessages)
  // Wait a moment, then check that nothing else was produced (an accepted prepare sends a position message).
  await sleepSeconds(2)
  assert.equal(harness.redpandaMark(), mark + expectedMessages, 'no other message produced')
  return harness.spoolLast(expectedMessages)
}

/** The single message is the validation error, sent back to its sender only. */
const assertErrorToSenderOnly = (messages: Array<MojaloopKafkaMessage>, sender: string, errorDescription: string) => {
  assert.equal(messages.length, 1, 'one message: the error')
  const [error] = messages
  assert.equal(error.topic, TOPIC_NOTIFICATION, 'a notification, not a position message')
  assert.equal(error.valueParsed.to, sender, 'sent back to the sender')
  assert.equal(error.valueParsed.content.payload.errorInformation.errorCode, '3100')
  assert.equal(error.valueParsed.content.payload.errorInformation.errorDescription, errorDescription)
}

const getTransferState = async (transferId: string) => (await TransferFacade.getById(transferId)).transferState
const getFxTransferState = async (commitRequestId: string) => (await FxTransferService.getByIdLight(commitRequestId)).fxTransferState

const buildPayment = (transferId: string, payer: string, payee: string) =>
  ApiHelpers.buildPayment()
    .deps(harness, TransferHandler)
    .parties(payer, payee)
    .transferId(transferId)
    .amount('10.00', 'BWP')

const buildForex = (commitRequestId: string, initiatingFsp: string, counterPartyFsp: string) =>
  ApiHelpers.buildForex()
    .deps(harness, TransferHandler)
    .commitRequestId(commitRequestId)
    .determiningTransferId(`${commitRequestId}-t`)
    .parties(initiatingFsp, counterPartyFsp)
    .amountSource('100.00', 'BWP')
    .amountTarget('10.00', 'USD')

describe('handlers/transfers: prepare validation when a party is in another scheme', () => {
  before(async () => {
    await harness.up('BATCH')
    await harness.setupGlobals()

    // Import after bringing up the harness, so that the global config is overridden.
    TransferHandler = require('./handler')
    TransferFacade = require('../../models/transfer/facade')
    FxTransferService = require('../../domain/fx/index')
    Participant = require('../../domain/participant')
    proxyCache = require('../../lib/proxyCache')
    await proxyCache.connect()
    await TransferHandler.registerPrepareHandler()
    await TransferHandler.registerFulfilHandler()

    await ApiHelpers.createHub(harness, {
      currencies: ['BWP', 'USD'],
      settlementModels: ['BWP', 'USD'].map(currency => ({
        name: `DEFERRED_MULTILATERAL_NET_${currency}`,
        settlementGranularity: 'NET',
        settlementInterchange: 'MULTILATERAL',
        settlementDelay: 'DEFERRED',
        currency,
        requireLiquidityCheck: true,
        ledgerAccountType: 'POSITION',
        settlementAccountType: 'SETTLEMENT',
        autoPositionReset: true
      }))
    })
    const dfsps = [
      [DFSP_A, false], [DFSP_B, false], [FXP, false], [INACTIVE_DFSP, false], [PROXY, true], [INACTIVE_PROXY, true]
    ] as const
    for (const [name, isProxy] of dfsps) {
      await ApiHelpers.createDfsp(harness, {
        name,
        currencies: ['BWP', 'USD'],
        isProxy,
        initialPostionsAndLimits: [{ initialPosition: 0, value: 100000 }, { initialPosition: 0, value: 100000 }],
        deposits: [10000, 10000]
      })
    }
    await Participant.update(INACTIVE_DFSP, { isActive: false })
    await Participant.update(INACTIVE_PROXY, { isActive: false })

    for (const external of [EXTERNAL_PAYER, EXTERNAL_PAYEE, EXTERNAL_FXP]) {
      await proxyCache.getCache().addDfspIdToProxyMapping(external, PROXY)
    }
    await proxyCache.getCache().addDfspIdToProxyMapping(EXTERNAL_PAYER_INACTIVE_PROXY, INACTIVE_PROXY)
  })

  after(async () => {
    await proxyCache.disconnect()
    await harness.teardownGlobals()
    await harness.down()
  })

  describe('a payer in another scheme', () => {
    it('a participant cannot send the prepare without FSPIOP-Proxy, and the proxy is not reserved.', async () => {
      const transferId = '8300001'
      const proxyStart = await ApiHelpers.getPositionAccount(PROXY, 'BWP')
      const message = withSender(buildPayment(transferId, EXTERNAL_PAYER, DFSP_A).build().buildMessagePrepare(), { source: DFSP_A })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, DFSP_A, PROXY_ERROR)
      assert.equal(await getTransferState(transferId), 'INVALID')
      assertPositionDiff('payer', proxyStart, await ApiHelpers.getPositionAccount(PROXY, 'BWP'), {})
    })

    it('a participant cannot send the prepare with FSPIOP-Proxy set to itself.', async () => {
      const transferId = '8300002'
      const proxyStart = await ApiHelpers.getPositionAccount(PROXY, 'BWP')
      const message = withSender(buildPayment(transferId, EXTERNAL_PAYER, DFSP_A).build().buildMessagePrepare(), { source: EXTERNAL_PAYER, proxy: DFSP_A })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, EXTERNAL_PAYER, PROXY_ERROR)
      assert.equal(await getTransferState(transferId), 'INVALID')
      assertPositionDiff('payer', proxyStart, await ApiHelpers.getPositionAccount(PROXY, 'BWP'), {})
    })

    it('another proxy cannot send the prepare.', async () => {
      const transferId = '8300003'
      const message = withSender(buildPayment(transferId, EXTERNAL_PAYER, DFSP_A).build().buildMessagePrepare(), { source: EXTERNAL_PAYER, proxy: INACTIVE_PROXY })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, EXTERNAL_PAYER, PROXY_ERROR)
      assert.equal(await getTransferState(transferId), 'INVALID')
    })

    it('its proxy sends the prepare, the proxy is reserved, and the payee commits it.', async () => {
      const transferId = '8300004'
      const proxyStart = await ApiHelpers.getPositionAccount(PROXY, 'BWP')
      const payment = await buildPayment(transferId, EXTERNAL_PAYER, DFSP_A).payerProxy(PROXY).build().prepare()

      assert.equal(await getTransferState(transferId), 'RESERVED')
      assertPositionDiff('payer', proxyStart, await ApiHelpers.getPositionAccount(PROXY, 'BWP'), { posted: 10 })

      await payment.fulfil()
      assert.equal(await getTransferState(transferId), 'COMMITTED')
    })

    it('the prepare is refused when the payer\'s proxy is inactive.', async () => {
      const transferId = '8300005'
      const message = withSender(
        buildPayment(transferId, EXTERNAL_PAYER_INACTIVE_PROXY, DFSP_A).build().buildMessagePrepare(),
        { source: EXTERNAL_PAYER_INACTIVE_PROXY, proxy: INACTIVE_PROXY }
      )

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, EXTERNAL_PAYER_INACTIVE_PROXY, inactiveError(INACTIVE_PROXY))
      assert.equal(await getTransferState(transferId), 'INVALID')
    })

    it('the prepare is refused when the payee in this scheme is inactive.', async () => {
      const transferId = '8300006'
      const message = withSender(buildPayment(transferId, EXTERNAL_PAYER, INACTIVE_DFSP).build().buildMessagePrepare(), { source: EXTERNAL_PAYER, proxy: PROXY })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, EXTERNAL_PAYER, inactiveError(INACTIVE_DFSP))
      assert.equal(await getTransferState(transferId), 'INVALID')
    })
  })

  describe('a payer in this scheme and a payee in another scheme', () => {
    it('another participant cannot send the prepare for the payer, and the payer is not reserved.', async () => {
      const transferId = '8300011'
      const payerStart = await ApiHelpers.getPositionAccount(DFSP_B, 'BWP')
      const message = withSender(buildPayment(transferId, DFSP_B, EXTERNAL_PAYEE).build().buildMessagePrepare(), { source: DFSP_A })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, DFSP_A, SOURCE_ERROR)
      assert.equal(await getTransferState(transferId), 'INVALID')
      assertPositionDiff('payer', payerStart, await ApiHelpers.getPositionAccount(DFSP_B, 'BWP'), {})
    })

    it('a proxy cannot send the prepare for the payer, even with the payer as FSPIOP-Source, and the payer is not reserved.', async () => {
      const transferId = '8300014'
      const payerStart = await ApiHelpers.getPositionAccount(DFSP_B, 'BWP')
      const message = withSender(buildPayment(transferId, DFSP_B, EXTERNAL_PAYEE).build().buildMessagePrepare(), { source: DFSP_B, proxy: PROXY })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, DFSP_B, PROXY_NOT_ALLOWED_ERROR)
      assert.equal(await getTransferState(transferId), 'INVALID')
      assertPositionDiff('payer', payerStart, await ApiHelpers.getPositionAccount(DFSP_B, 'BWP'), {})
    })

    it('the payer sends its own prepare, and is reserved.', async () => {
      const transferId = '8300012'
      const payerStart = await ApiHelpers.getPositionAccount(DFSP_B, 'BWP')
      await buildPayment(transferId, DFSP_B, EXTERNAL_PAYEE).payeeProxy(PROXY).build().prepare()

      assert.equal(await getTransferState(transferId), 'RESERVED')
      assertPositionDiff('payer', payerStart, await ApiHelpers.getPositionAccount(DFSP_B, 'BWP'), { posted: 10 })
    })

    it('the prepare is refused when the payer is inactive.', async () => {
      const transferId = '8300013'
      const message = withSender(buildPayment(transferId, INACTIVE_DFSP, EXTERNAL_PAYEE).build().buildMessagePrepare(), { source: INACTIVE_DFSP })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, INACTIVE_DFSP, inactiveError(INACTIVE_DFSP))
      assert.equal(await getTransferState(transferId), 'INVALID')
    })
  })

  describe('a conversion with a party in another scheme', () => {
    // Runs first: the harness rejects the fx error notifications of the cases below (they carry no
    // uriParams.id), which would fail the next drainMessages() call.
    it('the proxy of an initiating FSP in another scheme sends the fx prepare, and the proxy is reserved.', async () => {
      const commitRequestId = '8300023'
      const proxyStart = await ApiHelpers.getPositionAccount(PROXY, 'BWP')
      await buildForex(commitRequestId, EXTERNAL_PAYER, FXP).initiatingProxy(PROXY).build().prepare()

      assert.equal(await getFxTransferState(commitRequestId), 'RESERVED')
      assertPositionDiff('payer', proxyStart, await ApiHelpers.getPositionAccount(PROXY, 'BWP'), { posted: 100 })
    })

    it('a participant cannot send the fx prepare for an initiating FSP in another scheme, and the proxy is not reserved.', async () => {
      const commitRequestId = '8300021'
      const proxyStart = await ApiHelpers.getPositionAccount(PROXY, 'BWP')
      const message = withSender(buildForex(commitRequestId, EXTERNAL_PAYER, FXP).build().buildMessagePrepare(), { source: DFSP_A })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, DFSP_A, PROXY_ERROR)
      assert.equal(await getFxTransferState(commitRequestId), 'INVALID')
      assertPositionDiff('payer', proxyStart, await ApiHelpers.getPositionAccount(PROXY, 'BWP'), {})
    })

    it('another participant cannot send the fx prepare for an initiating FSP in this scheme, and it is not reserved.', async () => {
      const commitRequestId = '8300022'
      const initiatingStart = await ApiHelpers.getPositionAccount(DFSP_B, 'BWP')
      const message = withSender(buildForex(commitRequestId, DFSP_B, EXTERNAL_FXP).build().buildMessagePrepare(), { source: DFSP_A })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, DFSP_A, SOURCE_ERROR)
      assert.equal(await getFxTransferState(commitRequestId), 'INVALID')
      assertPositionDiff('payer', initiatingStart, await ApiHelpers.getPositionAccount(DFSP_B, 'BWP'), {})
    })

    it('a proxy cannot send the fx prepare for an initiating FSP in this scheme, and it is not reserved.', async () => {
      const commitRequestId = '8300024'
      const initiatingStart = await ApiHelpers.getPositionAccount(DFSP_B, 'BWP')
      const message = withSender(buildForex(commitRequestId, DFSP_B, EXTERNAL_FXP).build().buildMessagePrepare(), { source: DFSP_B, proxy: PROXY })

      const messages = await sendPrepare(message, 1)

      assertErrorToSenderOnly(messages, DFSP_B, PROXY_NOT_ALLOWED_ERROR)
      assert.equal(await getFxTransferState(commitRequestId), 'INVALID')
      assertPositionDiff('payer', initiatingStart, await ApiHelpers.getPositionAccount(DFSP_B, 'BWP'), {})
    })
  })
})
