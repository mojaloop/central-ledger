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

import { describe, it, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert'
import { randomUUID } from 'node:crypto'
import { Enum, Util } from '@mojaloop/central-services-shared'
import { Models } from '@mojaloop/object-store-lib'
import BulkTransferService from '../../../domain/bulkTransfer'
import BulkProcessingHandler from './handler'

const Kafka: any = Util.Kafka
const BulkTransferModels: any = Models.BulkTransfer
const Service: any = BulkTransferService

const { Action, Type } = Enum.Events.Event
const PAYER = 'dfsp1'
const PAYEE = 'dfsp2'

const buildMessage = (action: string): any => ({
  topic: 'topic-bulk-processing',
  value: {
    id: randomUUID(),
    from: PAYEE,
    to: PAYER,
    content: {
      headers: {
        'content-type': 'application/vnd.interoperability.transfers+json;version=1.1',
        'fspiop-source': PAYEE,
        'fspiop-destination': PAYER,
        date: new Date().toISOString()
      },
      payload: { transferId: randomUUID(), transferState: 'COMMITTED' }
    },
    metadata: {
      event: {
        id: randomUUID(),
        type: Type.BULK_PROCESSING,
        action,
        createdAt: new Date().toISOString(),
        state: { status: 'success', code: 0 }
      }
    }
  }
})

describe('bulk processing handler', () => {
  let proceed: any
  const bulkTransferId = randomUUID()
  const bulkResult = { bulkTransferId, bulkTransferState: 'COMPLETED', completedTimestamp: new Date().toISOString(), individualTransferResults: [] }

  beforeEach(() => {
    proceed = mock.method(Kafka, 'proceed', async () => true)
    mock.method(Service, 'getBulkTransferState', async () => ({ bulkTransferId, bulkTransferStateId: Enum.Transfers.BulkTransferState.PROCESSING }))
    mock.method(Service, 'bulkTransferAssociationUpdate', async () => {})
    mock.method(Service, 'bulkTransferAssociationExists', async () => false)
    mock.method(Service, 'createBulkTransferState', async () => {})
    mock.method(Service, 'getBulkTransferById', async () => ({ payerBulkTransfer: { ...bulkResult }, payeeBulkTransfer: { ...bulkResult } }))
    mock.method(Service, 'getParticipantsById', async () => ({ payerFsp: PAYER, payeeFsp: PAYEE }))
    mock.method(BulkTransferModels, 'getBulkTransferResultModel', () => class { async save () {} })
  })

  afterEach(() => {
    mock.restoreAll()
  })

  for (const action of [Action.BULK_COMMIT, Action.BULK_ABORT]) {
    it(`sends the ${action} bulk result to the payer and the payee when the last transfer is done`, async () => {
      const message = buildMessage(action)
      const original = structuredClone(message.value)

      assert.equal(await BulkProcessingHandler.bulkProcessing(null, [message]), true)

      assert.equal(proceed.mock.callCount(), 2, 'one message each to the payer and the payee')
      const [payerParams, payeeParams] = proceed.mock.calls.map((call: any) => call.arguments[1])
      assert.equal(payerParams.message.value.to, PAYER)
      assert.equal(payeeParams.message.value.to, PAYEE)
      assert.notEqual(payerParams.message, payeeParams.message, 'each party gets its own message')
      assert.equal(payerParams.consumer, payeeParams.consumer, 'the Kafka consumer is passed on, not copied')
      assert.equal(payerParams.producer, payeeParams.producer, 'the Kafka producer is passed on, not copied')
      assert.deepEqual(message.value, original, 'the consumed message is not changed')
    })
  }
})
