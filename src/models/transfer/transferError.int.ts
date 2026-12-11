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
import assert from 'node:assert'
import Harness from '../../testing/harness/harness'
import { Snapshot } from "../../testing/snapshot"
import * as ApiHelpers from '../../testing/api-helpers'
import Db from '../../lib/db'

import TransferHandler from '../../handlers/transfers/handler'
const harness = Harness.getInstance()

describe('models/tranfer/transferError', () => {
  before(async () => {
    await harness.up()
    await harness.setupGlobals()

    await TransferHandler.registerPrepareHandler()
    await TransferHandler.registerFulfilHandler()

    // Create the hub accounts + settlement model.
    const createHubPayload: ApiHelpers.CreateHubPayload = {
      currencies: ['USD'],
      settlementModels: [{
        name: `DEFERRED_MULTILATERAL_NET_USD`,
        settlementGranularity: "NET",
        settlementInterchange: "MULTILATERAL",
        settlementDelay: "DEFERRED",
        currency: 'USD',
        requireLiquidityCheck: true,
        ledgerAccountType: "POSITION",
        settlementAccountType: "SETTLEMENT",
        autoPositionReset: true
      }]
    }
    await ApiHelpers.createHub(harness, createHubPayload)
    // Create 2 test dfsps to transfer between.
    await ApiHelpers.createDfsp(harness, {
      name: 'dfsp_a',
      currencies: ['USD'],
      isProxy: false,
      initialPostionsAndLimits: [
        {
          initialPosition: 0,
          value: 100000
        }
      ],
      deposits: [10000]
    })
    await ApiHelpers.createDfsp(harness, {
      name: 'dfsp_b',
      currencies: ['USD'],
      isProxy: false,
      initialPostionsAndLimits: [
        {
          initialPosition: 0,
          value: 100000
        }
      ],
      deposits: [10000]
    })
  })

  after(async () => {
    await harness.teardownGlobals()
    await harness.down()
  })

  // The batch position handler records a liquidity rejection on the transfer's state change only: unlike the
  // single-message position handler, it writes no transferError row (design decision R4; follow-up O13).
  it('a payment rejected for liquidity by the batch position handler has no transferError row.', async () => {
    // Create payment which will fail the liquidity check.
    await ApiHelpers.buildPayment()
      .deps(harness, TransferHandler)
      .parties('dfsp_a', 'dfsp_b')
      .transferId('1000001')
      .amount('10001.00')
      .build()
      .prepare()

    const latestState = await Db.getKnex()('transferStateChange')
      .where({ transferId: '1000001' })
      .orderBy('transferStateChangeId', 'desc')
      .first('transferStateId', 'reason')
    Snapshot.from(`{
      "transferStateId": "ABORTED_REJECTED",
      "reason": "Payer FSP insufficient liquidity"
    }`).checkUnwrap(latestState)

    const transferErrorRows = await Db.getKnex()('transferError').where({ transferId: '1000001' })
    assert.equal(transferErrorRows.length, 0, 'no transferError row')
  })
})
