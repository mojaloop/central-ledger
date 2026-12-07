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

 --------------
 ******/

/**
 * The determining transfer of a payer-side conversion, end to end: the real prepare, fulfil and batch
 * position handlers, against a real database and Kafka.
 *
 * A transfer whose id is the determiningTransferId of a conversion is paid out of that conversion: its
 * prepare reserves the FXP's position for the conversion's target amount, and its commit credits the
 * payee with it. So only the payer that requested the conversion may prepare that transfer. Any other
 * payer's prepare gets an error, the transfer is saved as INVALID, and no position moves.
 */

import { after, before, describe, it } from 'node:test'
import assert from 'node:assert'

import Harness, { MojaloopKafkaMessage } from '../../testing/harness/harness'
import * as ApiHelpers from '../../testing/api-helpers'
import { Snapshot } from '../../testing/snapshot'
import { sleepSeconds } from '../../testing/util'

const harness = Harness.getInstance()
let TransferHandler: any
let TransferFacade: any
let FxTransferService: any

const TOPIC_NOTIFICATION = 'topic-notification-event'

// The payer that requests the conversion, the FXP that converts, and the payer's payee.
const PAYER = 'dfsp_dt_payer'
const FXP = 'fxp_dt'
const PAYEE = 'dfsp_dt_payee'
// A payer that did not request the conversion, and its own payee.
const OTHER_PAYER = 'dfsp_dt_other_payer'
const OTHER_PAYEE = 'dfsp_dt_other_payee'

// The position accounts the tests check, as `<participant> <currency>`.
const ACCOUNTS = [
  `${PAYER} BWP`, `${FXP} BWP`, `${FXP} USD`, `${PAYEE} USD`, `${OTHER_PAYER} USD`, `${OTHER_PAYEE} USD`
]

const getPositions = async (): Promise<Record<string, any>> => Object.fromEntries(
  await Promise.all(ACCOUNTS.map(async (account) => {
    const [name, currency] = account.split(' ')
    return [account, await ApiHelpers.getPositionAccount(name, currency)]
  }))
)

/** Checks how far each account's position moved since `start`. An account that is not listed did not move. */
const assertPositionsMoved = async (start: Record<string, any>, posted: Record<string, number>) => {
  const end = await getPositions()
  const moved = (account: string) => ({
    posted: Number(end[account].value) - Number(start[account].value),
    pending: Number(end[account].reservedValue) - Number(start[account].reservedValue)
  })
  assert.deepEqual(
    Object.fromEntries(ACCOUNTS.map(account => [account, moved(account)])),
    Object.fromEntries(ACCOUNTS.map(account => [account, { posted: posted[account] ?? 0, pending: 0 }]))
  )
}

const getTransferState = async (transferId: string) => (await TransferFacade.getById(transferId)).transferState
const getFxTransferState = async (commitRequestId: string) => (await FxTransferService.getByIdLight(commitRequestId)).fxTransferState

/** PAYER converts `amount` BWP into `amount` USD with FXP, for the transfer `determiningTransferId`. */
const buildConversion = (commitRequestId: string, determiningTransferId: string, amount: string) =>
  ApiHelpers.buildForex()
    .deps(harness, TransferHandler)
    .commitRequestId(commitRequestId)
    .determiningTransferId(determiningTransferId)
    .parties(PAYER, FXP)
    .amountSource(amount, 'BWP')
    .amountTarget(amount, 'USD')
    .build()

/** A transfer of `amount` USD from `payer` to `payee`, whose id is the determiningTransferId of the conversion. */
const buildConvertedPayment = (transferId: string, commitRequestId: string, payer: string, payee: string, amount: string) =>
  ApiHelpers.buildPayment()
    .deps(harness, TransferHandler)
    .parties(payer, payee)
    .transferId(transferId)
    .amount(amount, 'USD')
    .fx(commitRequestId)
    .build()

/** Runs `handle`, and returns the messages produced for `id`, after checking that nothing else followed. */
const sendAndCollect = async (handle: () => Promise<unknown>, id: string, expectedMessages: number): Promise<Array<MojaloopKafkaMessage>> => {
  const mark = harness.redpandaMark()
  await handle()
  const messages = await harness.drainMessages(expectedMessages, id)
  // Wait a moment, then check that nothing else was produced (a position message would be).
  await sleepSeconds(2)
  assert.equal(harness.redpandaMark(), mark + expectedMessages, 'no other message produced')
  return messages
}

describe('handlers/transfers: the determining transfer of a payer-side conversion', () => {
  before(async () => {
    await harness.up('BATCH')
    await harness.setupGlobals()

    // Import after bringing up the harness, so that global config is overriden.
    TransferHandler = require('./handler')
    TransferFacade = require('../../models/transfer/facade')
    FxTransferService = require('../../domain/fx/index')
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
    for (const name of [PAYER, FXP, PAYEE, OTHER_PAYER, OTHER_PAYEE]) {
      await ApiHelpers.createDfsp(harness, {
        name,
        currencies: ['BWP', 'USD'],
        isProxy: false,
        initialPostionsAndLimits: [
          { initialPosition: 0, value: 100000 },
          { initialPosition: 0, value: 100000 }
        ],
        deposits: [10000, 10000]
      })
    }
  })

  after(async () => {
    await harness.teardownGlobals()
    await harness.down()
  })

  it('the payer that requested a conversion pays its payee with it.', async () => {
    const [commitRequestId, transferId] = ['9100001', '9100002']
    const start = await getPositions()

    await buildConversion(commitRequestId, transferId, '100.00').prepareAndFulfil()
    await buildConvertedPayment(transferId, commitRequestId, PAYER, PAYEE, '100.00').prepareAndFulfil()

    assert.equal(await getTransferState(transferId), 'COMMITTED')
    assert.equal(await getFxTransferState(commitRequestId), 'COMMITTED')
    await assertPositionsMoved(start, {
      [`${PAYER} BWP`]: 100,
      [`${FXP} BWP`]: -100,
      [`${FXP} USD`]: 100,
      [`${PAYEE} USD`]: -100
    })
  })

  it('another payer pays its payee without a conversion.', async () => {
    const transferId = '9100011'
    const start = await getPositions()

    await ApiHelpers.buildPayment()
      .deps(harness, TransferHandler)
      .parties(OTHER_PAYER, OTHER_PAYEE)
      .transferId(transferId)
      .amount('40.00', 'USD')
      .build()
      .prepareAndFulfil()

    assert.equal(await getTransferState(transferId), 'COMMITTED')
    await assertPositionsMoved(start, {
      [`${OTHER_PAYER} USD`]: 40,
      [`${OTHER_PAYEE} USD`]: -40
    })
  })

  it('a payer that did not request the conversion cannot pay its own payee with it, and that payee cannot commit it.', async () => {
    const [commitRequestId, transferId] = ['9100021', '9100022']
    await buildConversion(commitRequestId, transferId, '60.00').prepareAndFulfil()
    assert.equal(await getFxTransferState(commitRequestId), 'RECEIVED_FULFIL_DEPENDENT')
    const start = await getPositions()
    const payment = buildConvertedPayment(transferId, commitRequestId, OTHER_PAYER, OTHER_PAYEE, '60.00')

    const [prepareError] = await sendAndCollect(() => TransferHandler.prepare(null, payment.buildMessagePrepare()), transferId, 1)

    assert.equal(prepareError.topic, TOPIC_NOTIFICATION, 'an error, not a position message')
    Snapshot.from(`{
      "errorInformation": {
        "errorCode": "3100",
        "errorDescription": "Generic validation error - Payer FSP should match the initiating FSP of the related FX Transfer",
        "extensionList": {
          "extension": [
            {
              "key": "cause",
              "value": :ignore
            }
          ]
        }
      }
    }`).checkUnwrap(prepareError.valueParsed.content.payload)
    assert.equal(await getTransferState(transferId), 'INVALID')
    assert.equal(await getFxTransferState(commitRequestId), 'RECEIVED_FULFIL_DEPENDENT', 'the conversion is unchanged')

    const [commitError] = await sendAndCollect(() => TransferHandler.fulfil(null, payment.buildMessageFulfil('COMMITTED')), transferId, 1)

    assert.equal(commitError.topic, TOPIC_NOTIFICATION, 'an error, not a position message')
    Snapshot.from(`{
      "errorInformation": {
        "errorCode": "3100",
        "errorDescription": "Generic validation error - non-RESERVED transfer state",
        "extensionList": {
          "extension": [
            {
              "key": "cause",
              "value": :ignore
            }
          ]
        }
      }
    }`).checkUnwrap(commitError.valueParsed.content.payload)
    assert.equal(await getTransferState(transferId), 'INVALID')
    assert.equal(await getFxTransferState(commitRequestId), 'RECEIVED_FULFIL_DEPENDENT', 'the conversion is unchanged')
    await assertPositionsMoved(start, {})
  })
})
